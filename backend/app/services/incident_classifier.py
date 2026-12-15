"""Incident classification module for Accidents, Fire & Smoke, and Flooding.

Supports optional custom-trained YOLO weights placed in `ai_models/custom/`.
Never fabricates detections when custom models are not installed.
"""

from __future__ import annotations

import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np


@dataclass
class ClassifiedIncident:
    incident_type: str
    category: str  # "accident" | "fire" | "flood"
    detection_status: str
    confidence: float
    bbox: tuple[int, int, int, int]
    model_name: str
    reason: str
    class_id: int
    raw_label: str = ""
    sub_category: str = ""


_NEGATIVE_LABELS = {
    "normal",
    "background",
    "none",
    "no_fire",
    "nofire",
    "no_smoke",
    "nosmoke",
    "non_fire",
    "non_accident",
    "negative",
    "safe",
}


class CustomYOLOSlot:
    """Manages an optional custom-trained Ultralytics YOLO model slot."""

    def __init__(
        self,
        *,
        slot_id: str,
        display_name: str,
        category: str,
        model_path: str | Path,
        dataset_guidance: str,
        confidence: float = 0.40,
        alt_filenames: tuple[str, ...] = (),
        confidence_by_class: dict[str, float] | None = None,
    ) -> None:
        self.slot_id = slot_id
        self.display_name = display_name
        self.category = category
        self.primary_model_path = Path(model_path)
        self.alt_filenames = alt_filenames
        self.model_path = self.primary_model_path
        self.dataset_guidance = dataset_guidance
        self.confidence = confidence
        self.confidence_by_class = {
            self._normalize_label(label): threshold
            for label, threshold in (confidence_by_class or {}).items()
        }
        self._model: Any = None
        self._lock = threading.Lock()
        self._load_error: str | None = None
        self._last_inference_error: str | None = None
        self._model_classes: list[str] = []
        self._model_class_ids: dict[int, str] = {}
        self._model_task: str | None = None
        self.try_load()

    def _resolve_existing_weight_path(self) -> Path | None:
        if self.primary_model_path.exists() and self.primary_model_path.is_file():
            return self.primary_model_path
        parent = self.primary_model_path.parent
        for alt in self.alt_filenames:
            candidate = parent / alt
            if candidate.exists() and candidate.is_file():
                return candidate
        return None

    def try_load(self) -> bool:
        with self._lock:
            resolved = self._resolve_existing_weight_path()
            if resolved is None:
                self.model_path = self.primary_model_path
                self._model = None
                self._load_error = None
                self._model_classes = []
                self._model_class_ids = {}
                self._model_task = None
                return False
            self.model_path = resolved
            try:
                from ultralytics import YOLO

                model = YOLO(str(self.model_path))
                names = getattr(model, "names", {}) or {}
                if isinstance(names, dict):
                    self._model_class_ids = {int(k): str(v) for k, v in names.items()}
                    self._model_classes = [str(names[k]) for k in sorted(names.keys())]
                elif isinstance(names, (list, tuple)):
                    self._model_class_ids = {i: str(v) for i, v in enumerate(names)}
                    self._model_classes = [str(v) for v in names]
                else:
                    self._model_class_ids = {}
                    self._model_classes = []
                self._model_task = str(getattr(model, "task", "detect") or "detect")
                self._model = model
                self._load_error = None
                self._last_inference_error = None
                return True
            except Exception as exc:
                self._model = None
                self._load_error = str(exc)
                self._model_classes = []
                self._model_class_ids = {}
                self._model_task = None
                return False

    @property
    def is_available(self) -> bool:
        return self._model is not None

    def get_status(self) -> dict[str, Any]:
        if self.is_available:
            tier = "Custom Model Loaded"
            status_text = "Active"
        elif self.model_path.exists() and self._load_error:
            tier = "Model Load Error"
            status_text = "Error"
        else:
            tier = "Requires Custom-Trained Model"
            status_text = "Model Unavailable"

        return {
            "id": self.slot_id,
            "name": self.display_name,
            "category": self.category,
            "tier": tier,
            "status": status_text,
            "expected_path": str(self.primary_model_path),
            "active_path": str(self.model_path) if self.is_available else None,
            "file_exists": self.model_path.exists(),
            "loaded": self.is_available,
            "model_task": self._model_task,
            "supported_classes": self._model_classes,
            "class_id_map": self._model_class_ids,
            "confidence_threshold": self.confidence,
            "confidence_thresholds_by_class": self.confidence_by_class,
            "load_error": self._load_error,
            "last_inference_error": self._last_inference_error,
            "dataset_guidance": self.dataset_guidance,
        }

    @staticmethod
    def _prepare_frame(frame: np.ndarray) -> np.ndarray | None:
        if frame is None or not isinstance(frame, np.ndarray) or frame.size == 0:
            return None
        if frame.ndim == 2:
            frame = np.stack([frame, frame, frame], axis=-1)
        elif frame.ndim != 3 or frame.shape[2] < 3:
            return None
        if frame.shape[2] > 3:
            frame = frame[:, :, :3]
        if frame.dtype != np.uint8:
            frame = np.clip(frame, 0, 255).astype(np.uint8)
        return np.ascontiguousarray(frame)

    @staticmethod
    def _is_negative_label(raw_label: str) -> bool:
        norm = raw_label.strip().lower().replace(" ", "_").replace("-", "_")
        return norm in _NEGATIVE_LABELS or norm.startswith("no_") or norm.startswith("non_")

    @staticmethod
    def _normalize_label(label: str) -> str:
        return re.sub(r"[^a-z0-9]+", "_", label.strip().lower()).strip("_")

    @staticmethod
    def _class_name(names: Any, class_id: int, fallback: str) -> str:
        if isinstance(names, dict):
            return str(names.get(class_id, names.get(str(class_id), fallback))).strip()
        if isinstance(names, (list, tuple)) and 0 <= class_id < len(names):
            return str(names[class_id]).strip()
        return fallback

    @classmethod
    def _fire_kind(cls, raw_label: str) -> str | None:
        label = cls._normalize_label(raw_label)
        if label in {"fire", "flame", "flames", "open_flame"}:
            return "fire"
        if label == "smoke":
            return "smoke"
        return None

    def predict(self, frame: np.ndarray) -> list[ClassifiedIncident]:
        if self._model is None:
            return []
        clean_frame = self._prepare_frame(frame)
        if clean_frame is None:
            self._last_inference_error = "Invalid or empty image frame passed to classifier."
            return []
        try:
            inference_threshold = min(self.confidence_by_class.values(), default=self.confidence)
            results = self._model.predict(clean_frame, conf=inference_threshold, verbose=False)
            self._last_inference_error = None
        except Exception as exc:
            self._last_inference_error = f"{self.model_path.name} inference failed: {exc}"
            return []

        incidents: list[ClassifiedIncident] = []
        names = getattr(self._model, "names", {}) or {}
        h, w = clean_frame.shape[:2]

        for res in results:
            if getattr(res, "boxes", None) is not None and len(res.boxes) > 0:
                for box in res.boxes:
                    cls_id = int(box.cls[0].item())
                    raw_label = self._class_name(names, cls_id, self.category)
                    if self._is_negative_label(raw_label):
                        continue
                    conf = float(box.conf[0].item())
                    fire_kind = self._fire_kind(raw_label) if self.category == "fire" else None
                    if self.category == "fire" and fire_kind is None:
                        continue
                    class_threshold = self.confidence_by_class.get(
                        self._normalize_label(raw_label), self.confidence
                    )
                    if conf < class_threshold:
                        continue
                    x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
                    x1, y1 = max(0, x1), max(0, y1)
                    x2, y2 = min(w, x2), min(h, y2)
                    formatted, sub_cat = self._format_label(raw_label)
                    incidents.append(
                        ClassifiedIncident(
                            incident_type=formatted,
                            category=self.category,
                            detection_status="Confirmed (Custom Model)",
                            confidence=round(conf, 4),
                            bbox=(x1, y1, x2, y2),
                            model_name=self.model_path.name,
                            reason=(
                                f"Detected '{raw_label}' via custom trained model "
                                f"{self.model_path.name} ({conf * 100:.1f}% confidence)"
                            ),
                            class_id=cls_id,
                            raw_label=raw_label,
                            sub_category=sub_cat,
                        )
                    )
            elif getattr(res, "probs", None) is not None:
                top_idx = int(res.probs.top1)
                conf = float(res.probs.top1conf.item())
                raw_label = self._class_name(names, top_idx, self.category)
                if conf >= self.confidence and not self._is_negative_label(raw_label):
                    formatted, sub_cat = self._format_label(raw_label)
                    incidents.append(
                        ClassifiedIncident(
                            incident_type=formatted,
                            category=self.category,
                            detection_status="Confirmed (Custom Model)",
                            confidence=round(conf, 4),
                            bbox=(0, 0, w, h),
                            model_name=self.model_path.name,
                            reason=(
                                f"Frame classified as '{raw_label}' via custom model "
                                f"{self.model_path.name} ({conf * 100:.1f}% confidence)"
                            ),
                            class_id=top_idx,
                            raw_label=raw_label,
                            sub_category=sub_cat,
                        )
                    )
        return incidents

    def _format_label(self, raw_label: str) -> tuple[str, str]:
        low = raw_label.lower()
        if self.category == "fire":
            has_fire = "fire" in low or "flame" in low
            has_smoke = "smoke" in low
            if has_fire and has_smoke:
                return "Fire & Smoke Detected", "fire_smoke"
            if has_smoke:
                return "Smoke Detected", "smoke"
            if has_fire:
                return "Fire Detected", "fire"
            return "Fire & Smoke Detected", "fire"
        if self.category == "flood":
            return "Road Flooding / Water Accumulation", "flood"
        if self.category == "accident":
            return "Road Accident", "accident"
        return raw_label.title(), self.category


class IncidentClassifier:
    """Coordinates custom YOLO incident classifiers and reports honest availability."""

    def __init__(
        self,
        *,
        accident_model_path: str | Path,
        fire_model_path: str | Path,
        flood_model_path: str | Path,
        confidence: float = 0.40,
    ) -> None:
        self.slots: dict[str, CustomYOLOSlot] = {
            "accident": CustomYOLOSlot(
                slot_id="custom_accident_yolo",
                display_name="Road Accident Detector (Custom YOLO)",
                category="accident",
                model_path=accident_model_path,
                alt_filenames=("accident.pt", "crash_yolo.pt", "best_accident.pt"),
                dataset_guidance="Train YOLOv8 on a labeled road-crash dataset (e.g. Roboflow Car Accident / CADP) and save weights as ai_models/custom/accident_yolo.pt. While absent, multi-frame motion + overlap heuristics detect possible accidents.",
                confidence=confidence,
            ),
            "fire": CustomYOLOSlot(
                slot_id="custom_fire_smoke_yolo",
                display_name="YOLOv8n Fire & Smoke Detector (D-Fire fine-tune)",
                category="fire",
                model_path=fire_model_path,
                alt_filenames=("fire_yolo.pt", "fire.pt", "fire_smoke.pt", "yolov8_fire.pt", "best_fire.pt"),
                dataset_guidance="Pretrained D-Fire fine-tuned YOLOv8n checkpoint. Expected labels: class 0 smoke, class 1 fire; inference threshold 0.40. Replace with a compatible fire/smoke detector only if these labels match.",
                confidence=confidence,
                confidence_by_class={"fire": 0.40, "smoke": 0.40},
            ),
            "flood": CustomYOLOSlot(
                slot_id="custom_flood_yolo",
                display_name="Flooding & Water Accumulation Detector (Custom YOLO)",
                category="flood",
                model_path=flood_model_path,
                alt_filenames=("flood.pt", "water_yolo.pt", "best_flood.pt"),
                dataset_guidance="Train YOLOv8 on a Road Flooding / Waterlogging dataset (e.g. FloodNet / road water accumulation dataset) and place weights at ai_models/custom/flood_yolo.pt. Pretrained COCO yolov8n.pt does not detect flooding.",
                confidence=confidence,
            ),
        }

    def reload_models(self) -> None:
        for slot in self.slots.values():
            slot.try_load()

    def classify(self, frame: np.ndarray) -> tuple[list[ClassifiedIncident], list[str]]:
        detections: list[ClassifiedIncident] = []
        unavailable_categories: list[str] = []
        for cat, slot in self.slots.items():
            if slot.is_available:
                detections.extend(slot.predict(frame))
            else:
                unavailable_categories.append(cat)
        return detections, unavailable_categories

    def get_statuses(self) -> list[dict[str, Any]]:
        return [slot.get_status() for slot in self.slots.values()]
