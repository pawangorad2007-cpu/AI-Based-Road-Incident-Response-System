"""Ultralytics YOLO road object & vehicle detector."""

from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np


ROAD_COCO_CLASSES: dict[int, tuple[str, str]] = {
    0: ("person", "pedestrian"),
    1: ("bicycle", "vehicle"),
    2: ("car", "vehicle"),
    3: ("motorcycle", "vehicle"),
    5: ("bus", "vehicle"),
    7: ("truck", "vehicle"),
    9: ("traffic light", "road_signal"),
    11: ("stop sign", "road_signal"),
}


@dataclass
class DetectedObject:
    label: str
    class_id: int
    confidence: float
    bbox: tuple[int, int, int, int]  # (x1, y1, x2, y2)
    category: str  # "vehicle" | "pedestrian" | "road_signal"


class RoadObjectDetector:
    """Wraps Ultralytics YOLOv8 pretrained COCO model for road entity detection."""

    def __init__(self, model_path: str | Path, confidence: float = 0.35) -> None:
        self.model_path = Path(model_path)
        self.confidence = confidence
        self._model: Any = None
        self._lock = threading.Lock()
        self._load_error: str | None = None
        self._load_attempted = False

    def _ensure_loaded(self) -> Any:
        if self._model is not None:
            return self._model
        with self._lock:
            if self._model is not None:
                return self._model
            self._load_attempted = True
            try:
                from ultralytics import YOLO

                self.model_path.parent.mkdir(parents=True, exist_ok=True)
                target = str(self.model_path) if self.model_path.exists() else "yolov8n.pt"
                model = YOLO(target)
                # If Ultralytics downloaded yolov8n.pt to cwd, relocate or copy to expected path
                if not self.model_path.exists():
                    cwd_weights = Path("yolov8n.pt")
                    if cwd_weights.exists():
                        cwd_weights.replace(self.model_path)
                        model = YOLO(str(self.model_path))
                self._model = model
                self._load_error = None
            except Exception as exc:
                self._load_error = str(exc)
                self._model = None
        return self._model

    def warmup(self) -> bool:
        return self._ensure_loaded() is not None

    def get_status(self) -> dict[str, Any]:
        return {
            "id": "yolo_road_objects",
            "name": "YOLOv8n Road Object & Vehicle Detector",
            "tier": "Pretrained Model",
            "expected_path": str(self.model_path),
            "file_exists": self.model_path.exists(),
            "loaded": self._model is not None,
            "confidence_threshold": self.confidence,
            "supported_classes": [v[0] for v in ROAD_COCO_CLASSES.values()],
            "load_error": self._load_error,
        }

    def detect(self, frame: np.ndarray) -> tuple[list[DetectedObject], str | None]:
        model = self._ensure_loaded()
        if model is None:
            return [], self._load_error or "YOLOv8 pretrained model could not be loaded."

        try:
            results = model.predict(
                frame,
                conf=self.confidence,
                classes=list(ROAD_COCO_CLASSES.keys()),
                verbose=False,
            )
        except Exception as exc:
            return [], f"YOLO inference failed: {exc}"

        detections: list[DetectedObject] = []
        for res in results:
            if res.boxes is None:
                continue
            for box in res.boxes:
                cls_id = int(box.cls[0].item())
                if cls_id not in ROAD_COCO_CLASSES:
                    continue
                label, category = ROAD_COCO_CLASSES[cls_id]
                conf = float(box.conf[0].item())
                x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
                detections.append(
                    DetectedObject(
                        label=label,
                        class_id=cls_id,
                        confidence=round(conf, 4),
                        bbox=(x1, y1, x2, y2),
                        category=category,
                    )
                )
        return detections, None
