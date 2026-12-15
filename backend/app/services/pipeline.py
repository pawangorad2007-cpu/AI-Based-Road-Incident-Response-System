"""Unified AI pipeline orchestrating detection, motion analysis, OCR, severity, and deduplication."""

from __future__ import annotations

import threading
import time
import uuid
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from backend.app.config import PROJECT_ROOT, settings
from backend.app.services.accident_analyzer import AccidentAndMovementAnalyzer
from backend.app.services.alert_broker import alert_broker
from backend.app.services.incident_classifier import IncidentClassifier
from backend.app.services.object_detector import DetectedObject, RoadObjectDetector
from backend.app.services.severity_assessor import PRELIMINARY_DISCLAIMER, SeverityAssessor
from database.db import DatabaseManager
from ocr.plate_detector import PlateDetector
from ocr.plate_ocr import PlateOCRRecognizer


class IncidentDeduplicator:
    """Prevents repeated database inserts for the same ongoing incident."""

    def __init__(self, cooldown_seconds: float = 8.0) -> None:
        self.cooldown_seconds = cooldown_seconds
        self._recent_events: dict[tuple[str, str, str], float] = {}
        self._recent_plates: dict[tuple[str, str], float] = {}
        self._lock = threading.Lock()

    def should_record_incident(
        self,
        session_id: str,
        category: str,
        incident_type: str = "",
        event_time: float | None = None,
    ) -> bool:
        now = event_time if event_time is not None else time.time()
        key = (session_id, category, incident_type or category)
        with self._lock:
            last = self._recent_events.get(key)
            if last is not None and (now - last) < self.cooldown_seconds:
                return False
            self._recent_events[key] = now
            return True

    def should_record_plate(
        self, session_id: str, plate_text: str, event_time: float | None = None
    ) -> bool:
        now = event_time if event_time is not None else time.time()
        key = (session_id, plate_text)
        with self._lock:
            last = self._recent_plates.get(key)
            if last is not None and (now - last) < max(4.0, self.cooldown_seconds):
                return False
            self._recent_plates[key] = now
            return True

    def clear_session(self, session_id: str) -> None:
        with self._lock:
            for k in [k for k in self._recent_events if k[0] == session_id]:
                del self._recent_events[k]
            for k in [k for k in self._recent_plates if k[0] == session_id]:
                del self._recent_plates[k]


class IncidentPipeline:
    """Central singleton coordinating all AI, CV, OCR, severity, and DB components."""

    def __init__(self) -> None:
        self.db = DatabaseManager(settings.resolve(settings.database_path))
        self.evidence_frames_dir = settings.resolve(settings.evidence_dir) / "frames"
        self.evidence_plates_dir = settings.resolve(settings.evidence_dir) / "plates"
        self.upload_dir = settings.resolve(settings.upload_dir)
        self.evidence_frames_dir.mkdir(parents=True, exist_ok=True)
        self.evidence_plates_dir.mkdir(parents=True, exist_ok=True)
        self.upload_dir.mkdir(parents=True, exist_ok=True)

        self.object_detector = RoadObjectDetector(
            model_path=settings.resolve(settings.yolo_pretrained_model),
            confidence=settings.detection_confidence,
        )
        self.accident_analyzer = AccidentAndMovementAnalyzer(
            min_confirm_frames=settings.accident_min_confirm_frames,
        )
        self.classifier = IncidentClassifier(
            accident_model_path=settings.resolve(settings.accident_custom_model),
            fire_model_path=settings.resolve(settings.fire_custom_model),
            flood_model_path=settings.resolve(settings.flood_custom_model),
            confidence=0.40,
        )
        self.plate_detector = PlateDetector(
            custom_model_path=settings.resolve(settings.plate_custom_model),
        )
        self.plate_ocr = PlateOCRRecognizer(
            min_confidence=settings.ocr_min_confidence,
            model_storage_dir=PROJECT_ROOT / "ai_models" / "easyocr",
        )
        self.severity_assessor = SeverityAssessor(self.db)
        self.deduplicator = IncidentDeduplicator(cooldown_seconds=settings.dedup_cooldown_seconds)

    def _to_web_path(self, abs_path: Path | None) -> str | None:
        if abs_path is None:
            return None
        try:
            rel = abs_path.resolve().relative_to(PROJECT_ROOT.resolve())
            return "/" + rel.as_posix()
        except ValueError:
            return str(abs_path)

    def save_evidence_image(self, image: np.ndarray, subdir: str, prefix: str) -> str:
        target_dir = self.evidence_frames_dir if subdir == "frames" else self.evidence_plates_dir
        target_dir.mkdir(parents=True, exist_ok=True)
        filename = f"{prefix}_{uuid.uuid4().hex[:10]}.jpg"
        out_path = target_dir / filename
        cv2.imwrite(str(out_path), image)
        return self._to_web_path(out_path) or filename

    def analyze_frame(
        self,
        frame_bgr: np.ndarray,
        *,
        session_id: str,
        source_type: str,
        source_name: str,
        video_timestamp_sec: float | None = None,
        run_ocr: bool = True,
        save_incidents: bool = True,
        save_all_ocr: bool = False,
        dedup_clock_sec: float | None = None,
    ) -> dict[str, Any]:
        started = time.perf_counter()
        annotated = frame_bgr.copy()

        # 1. Object Detection (Pretrained YOLOv8n)
        detections, detector_error = self.object_detector.detect(frame_bgr)
        vehicle_boxes = [d.bbox for d in detections if d.category == "vehicle"]
        pedestrians_count = sum(1 for d in detections if d.category == "pedestrian")

        for det in detections:
            x1, y1, x2, y2 = det.bbox
            color = (59, 130, 246) if det.category == "vehicle" else (34, 197, 94)
            if det.category == "road_signal":
                color = (234, 179, 8)
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)
            cv2.putText(
                annotated,
                f"{det.label} {det.confidence:.2f}",
                (x1, max(16, y1 - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                color,
                2,
            )

        # 2. Multi-frame Accident & Sudden Movement Analysis
        motion_events, motion_summary = self.accident_analyzer.analyze_frame(
            session_id,
            detections,
            timestamp_sec=video_timestamp_sec if video_timestamp_sec is not None else dedup_clock_sec,
        )

        # Overlay tracked vehicle IDs onto annotated frame for visual verification
        for trk in motion_summary.get("tracks", []):
            tx1, ty1, tx2, ty2 = trk["bbox"]
            tid = trk["track_id"]
            tag = f"#{tid} {trk['speed_bl_s']:.2f}bl/s"
            cv2.putText(
                annotated,
                tag,
                (tx1, min(annotated.shape[0] - 6, ty2 + 14)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.42,
                (147, 197, 253),
                1,
            )

        # 3. Custom Incident Classification (Accident, Fire & Smoke, Flood)
        custom_incidents, unavailable_custom = self.classifier.classify(frame_bgr)

        # Combine candidate incidents (prefer custom accident model if present over heuristic duplicate)
        has_custom_accident = any(c.category == "accident" for c in custom_incidents)
        raw_incidents: list[dict[str, Any]] = []

        for ci in custom_incidents:
            x1, y1, x2, y2 = ci.bbox
            cv2.rectangle(annotated, (x1, y1), (x2, y2), (0, 0, 255), 3)
            cv2.putText(
                annotated,
                f"{ci.incident_type} {ci.confidence:.2f}",
                (x1, max(20, y1 - 8)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.6,
                (0, 0, 255),
                2,
            )
            raw_incidents.append(
                {
                    "incident_type": ci.incident_type,
                    "category": ci.category,
                    "detection_status": ci.detection_status,
                    "confidence": ci.confidence,
                    "confidence_basis": "incident model confidence",
                    "reason": ci.reason,
                    "bboxes": [ci.bbox],
                    "metrics": {
                        "model": ci.model_name,
                        "class_id": ci.class_id,
                        "class_label": ci.raw_label,
                    },
                }
            )

        for me in motion_events:
            if me.category == "accident" and has_custom_accident:
                continue
            for bx1, by1, bx2, by2 in me.involved_bboxes:
                box_color = (0, 69, 255) if me.category == "accident" else (0, 165, 255)
                cv2.rectangle(annotated, (bx1, by1), (bx2, by2), box_color, 3)
            if me.involved_bboxes:
                rx1, ry1, _, _ = me.involved_bboxes[0]
                cv2.putText(
                    annotated,
                    me.incident_type,
                    (rx1, max(22, ry1 - 10)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.55,
                    (0, 140, 255),
                    2,
                )
            raw_incidents.append(
                {
                    "incident_type": me.incident_type,
                    "category": me.category,
                    "detection_status": me.detection_status,
                    "confidence": me.confidence,
                    "confidence_basis": me.metrics.get("confidence_basis", "vehicle detector confidence"),
                    "reason": me.reason,
                    "bboxes": me.involved_bboxes,
                    "metrics": me.metrics,
                }
            )

        # 4. Number Plate Detection & OCR
        plate_results: list[dict[str, Any]] = []
        best_recognized_plate: dict[str, Any] | None = None
        should_run_ocr = run_ocr and (bool(raw_incidents) or save_all_ocr or bool(vehicle_boxes))
        if should_run_ocr:
            candidates = self.plate_detector.detect_candidates(
                frame_bgr,
                vehicle_boxes=vehicle_boxes,
                allow_full_frame_fallback=save_all_ocr or not vehicle_boxes,
            )
            for idx, cand in enumerate(candidates[:2]):
                x1, y1, x2, y2 = cand.bbox
                crop = frame_bgr[max(0, y1) : max(0, y2), max(0, x1) : max(0, x2)]
                if crop.size == 0:
                    continue
                ocr_res = self.plate_ocr.recognize(crop)
                plate_box_color = (16, 185, 129) if ocr_res.recognized else (148, 163, 184)
                cv2.rectangle(annotated, (x1, y1), (x2, y2), plate_box_color, 2)
                cv2.putText(
                    annotated,
                    ocr_res.plate_text if ocr_res.recognized else "Plate?",
                    (x1, max(14, y1 - 4)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.48,
                    plate_box_color,
                    2,
                )

                crop_url = None
                pre_url = None
                if save_all_ocr or ocr_res.recognized or raw_incidents:
                    crop_url = self.save_evidence_image(crop, "plates", f"plate_crop_{idx}")
                    pre_url = self.save_evidence_image(ocr_res.preprocessed_image, "plates", f"plate_pre_{idx}")

                plate_entry = {
                    "plate_text": ocr_res.plate_text,
                    "confidence": ocr_res.confidence,
                    "recognized": ocr_res.recognized,
                    "bbox": [x1, y1, x2, y2],
                    "method": cand.method,
                    "crop_image_url": crop_url,
                    "preprocessed_image_url": pre_url,
                    "raw_texts": ocr_res.raw_texts,
                }
                plate_results.append(plate_entry)
                if ocr_res.recognized and (
                    best_recognized_plate is None or ocr_res.confidence > best_recognized_plate["confidence"]
                ):
                    best_recognized_plate = plate_entry

        # 5. Severity Assessment & Deduplicated Persistence
        final_incidents: list[dict[str, Any]] = []
        for item in raw_incidents:
            sev = self.severity_assessor.assess(
                category=item["category"],
                # Motion alerts carry a real vehicle detector score for display,
                # but that score is not a calibrated incident probability and
                # must not affect the severity confidence bonus.
                confidence=(
                    item["confidence"]
                    if item["confidence_basis"] == "incident model confidence"
                    else None
                ),
                detection_status=item["detection_status"],
                vehicles_involved=max(1, len(vehicle_boxes)),
                pedestrians_nearby=pedestrians_count,
            )

            saved_to_db = False
            deduplicated = False
            incident_uid = None
            evidence_url = None
            created_incident_id = None
            created_at = None

            if save_incidents:
                can_record = self.deduplicator.should_record_incident(
                    session_id,
                    item["category"],
                    incident_type=item["incident_type"],
                    event_time=dedup_clock_sec,
                )
                if can_record:
                    evidence_url = self.save_evidence_image(annotated, "frames", f"inc_{item['category']}")
                    saved_row = self.db.insert_incident(
                        incident_type=item["incident_type"],
                        category=item["category"],
                        detection_status=item["detection_status"],
                        source_type=source_type,
                        source_name=source_name,
                        video_timestamp_sec=video_timestamp_sec,
                        confidence=item["confidence"],
                        severity=sev.severity,
                        severity_score=sev.score,
                        severity_reason=sev.reason,
                        details={
                            "analysis_reason": item["reason"],
                            "metrics": item["metrics"],
                            "confidence_basis": item["confidence_basis"],
                            "vehicles_detected": len(vehicle_boxes),
                            "pedestrians_detected": pedestrians_count,
                            "disclaimer": PRELIMINARY_DISCLAIMER,
                        },
                        evidence_image_path=evidence_url,
                        plate_text=best_recognized_plate["plate_text"] if best_recognized_plate else None,
                        plate_confidence=best_recognized_plate["confidence"] if best_recognized_plate else None,
                        plate_image_path=best_recognized_plate["crop_image_url"] if best_recognized_plate else None,
                    )
                    saved_to_db = True
                    incident_uid = saved_row["incident_uid"]
                    created_incident_id = saved_row["id"]
                    created_at = saved_row["created_at"]
                    alert_broker.publish_sync({"type": "new_incident_alert", "alert": saved_row})
                else:
                    deduplicated = True

            final_incidents.append(
                {
                    "id": created_incident_id,
                    "incident_uid": incident_uid,
                    "incident_type": item["incident_type"],
                    "category": item["category"],
                    "detection_status": item["detection_status"],
                    "confidence": item["confidence"],
                    "confidence_basis": item["confidence_basis"],
                    "severity": sev.severity,
                    "severity_score": sev.score,
                    "severity_reason": sev.reason,
                    "saved_to_db": saved_to_db,
                    "deduplicated": deduplicated,
                    "evidence_image_url": evidence_url,
                    "plate_text": best_recognized_plate["plate_text"] if best_recognized_plate else None,
                    "plate_confidence": best_recognized_plate["confidence"] if best_recognized_plate else None,
                    "created_at": created_at,
                    "acknowledged": False,
                    "details": {
                        "analysis_reason": item["reason"],
                        "metrics": item["metrics"],
                        "disclaimer": PRELIMINARY_DISCLAIMER,
                    },
                    "_db_id": created_incident_id,
                }
            )

        # Persist recognized plates (and optionally unrecognized OCR tests) cleanly
        linked_incident_id = next((i["_db_id"] for i in final_incidents if i.get("_db_id")), None)
        for p in plate_results:
            if p["recognized"] or save_all_ocr:
                should_save_plate = save_all_ocr or self.deduplicator.should_record_plate(
                    session_id, p["plate_text"], event_time=dedup_clock_sec
                )
                if should_save_plate and save_incidents:
                    self.db.insert_number_plate(
                        plate_text=p["plate_text"],
                        confidence=p["confidence"],
                        recognized=p["recognized"],
                        source_type=source_type,
                        source_name=source_name,
                        crop_image_path=p["crop_image_url"],
                        preprocessed_image_path=p["preprocessed_image_url"],
                        incident_id=linked_incident_id,
                    )

        for inc in final_incidents:
            inc.pop("_db_id", None)

        latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
        return {
            "annotated_frame": annotated,
            "detections": [
                {
                    "label": d.label,
                    "class_id": d.class_id,
                    "confidence": d.confidence,
                    "bbox": list(d.bbox),
                    "category": d.category,
                }
                for d in detections
            ],
            "incidents": final_incidents,
            "plates": plate_results,
            "motion_summary": motion_summary,
            "unavailable_custom_models": unavailable_custom,
            "detector_error": detector_error,
            "processing_ms": latency_ms,
        }

    def get_system_models_status(self) -> dict[str, Any]:
        return {
            "object_detector": self.object_detector.get_status(),
            "accident_heuristic": {
                "id": "motion_collision_heuristic",
                "name": "Multi-Frame Sudden Movement & Collision Analyzer",
                "tier": "Fully Implemented (Heuristic + Tracking)",
                "loaded": True,
                "config": self.accident_analyzer.get_config(),
            },
            "custom_classifiers": self.classifier.get_statuses(),
            "plate_detector": self.plate_detector.get_status(),
            "plate_ocr": self.plate_ocr.get_status(),
            "severity_rules": self.severity_assessor.get_rules_summary(),
        }
