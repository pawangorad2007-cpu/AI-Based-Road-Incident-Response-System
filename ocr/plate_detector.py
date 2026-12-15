"""Number plate localization module (custom YOLO with OpenCV contour fallback)."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np


@dataclass
class PlateCandidate:
    bbox: tuple[int, int, int, int]  # (x1, y1, x2, y2) in full frame coordinates
    detector_confidence: float
    method: str  # "custom_yolo" | "opencv_contour" | "full_image_fallback"


class PlateDetector:
    """Locates candidate license plate regions inside vehicles or full frames."""

    def __init__(self, custom_model_path: str | Path | None = None) -> None:
        self.custom_model_path = Path(custom_model_path) if custom_model_path else None
        self.yolo_model: Any = None
        self.model_available = False
        self.load_error: str | None = None
        self._try_load_custom_model()

    def _try_load_custom_model(self) -> None:
        if not self.custom_model_path or not self.custom_model_path.exists():
            self.model_available = False
            return
        try:
            from ultralytics import YOLO

            self.yolo_model = YOLO(str(self.custom_model_path))
            self.model_available = True
            self.load_error = None
        except Exception as exc:
            self.model_available = False
            self.load_error = str(exc)

    def get_status(self) -> dict[str, Any]:
        return {
            "name": "License Plate Detector",
            "expected_path": str(self.custom_model_path) if self.custom_model_path else None,
            "custom_model_loaded": self.model_available,
            "active_mode": "Custom YOLO Plate Model" if self.model_available else "OpenCV Morphological Contour + Aspect Filter",
            "load_error": self.load_error,
        }

    def detect_candidates(
        self,
        frame: np.ndarray,
        vehicle_boxes: list[tuple[int, int, int, int]] | None = None,
        allow_full_frame_fallback: bool = True,
    ) -> list[PlateCandidate]:
        h, w = frame.shape[:2]
        if h == 0 or w == 0:
            return []

        if self.model_available and self.yolo_model is not None:
            candidates = self._detect_with_yolo(frame)
            if candidates:
                return candidates

        candidates: list[PlateCandidate] = []
        if vehicle_boxes:
            for vx1, vy1, vx2, vy2 in vehicle_boxes:
                vx1_c, vy1_c = max(0, vx1), max(0, vy1)
                vx2_c, vy2_c = min(w, vx2), min(h, vy2)
                if vx2_c - vx1_c < 40 or vy2_c - vy1_c < 40:
                    continue
                # Plates are typically in the lower 65% of the vehicle bounding box
                lower_y1 = vy1_c + int((vy2_c - vy1_c) * 0.35)
                roi = frame[lower_y1:vy2_c, vx1_c:vx2_c]
                for rx1, ry1, rx2, ry2, score in self._find_plate_contours(roi):
                    candidates.append(
                        PlateCandidate(
                            bbox=(vx1_c + rx1, lower_y1 + ry1, vx1_c + rx2, lower_y1 + ry2),
                            detector_confidence=score,
                            method="opencv_contour",
                        )
                    )

        if not candidates and allow_full_frame_fallback:
            for rx1, ry1, rx2, ry2, score in self._find_plate_contours(frame):
                candidates.append(
                    PlateCandidate(
                        bbox=(rx1, ry1, rx2, ry2),
                        detector_confidence=score,
                        method="opencv_contour",
                    )
                )

        # Deduplicate overlapping boxes and limit to top 5 candidates
        candidates.sort(key=lambda c: c.detector_confidence, reverse=True)
        return self._nms_candidates(candidates)[:5]

    def _detect_with_yolo(self, frame: np.ndarray) -> list[PlateCandidate]:
        results = self.yolo_model.predict(frame, conf=0.30, verbose=False)
        out: list[PlateCandidate] = []
        for res in results:
            if res.boxes is None:
                continue
            for box in res.boxes:
                x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
                conf = float(box.conf[0].item())
                out.append(PlateCandidate(bbox=(x1, y1, x2, y2), detector_confidence=conf, method="custom_yolo"))
        return out

    @staticmethod
    def _find_plate_contours(roi: np.ndarray) -> list[tuple[int, int, int, int, float]]:
        rh, rw = roi.shape[:2]
        if rh < 20 or rw < 40:
            return []

        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        gray = cv2.bilateralFilter(gray, 9, 75, 75)

        # Highlight dark characters on bright plate backgrounds and bright on dark
        rect_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (17, 5))
        blackhat = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, rect_kernel)
        grad_x = cv2.Sobel(blackhat, ddepth=cv2.CV_32F, dx=1, dy=0, ksize=3)
        grad_x = np.absolute(grad_x)
        max_val = float(np.max(grad_x))
        if max_val > 0:
            grad_x = (255.0 * (grad_x / max_val)).astype(np.uint8)
        else:
            grad_x = grad_x.astype(np.uint8)

        grad_x = cv2.GaussianBlur(grad_x, (5, 5), 0)
        _, thresh = cv2.threshold(grad_x, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        close_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (17, 5))
        closed = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, close_kernel)
        closed = cv2.erode(closed, None, iterations=1)
        closed = cv2.dilate(closed, None, iterations=2)

        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        boxes: list[tuple[int, int, int, int, float]] = []
        roi_area = float(rh * rw)

        def _collect_box(cnt: np.ndarray, bonus: float = 0.0) -> None:
            x, y, bw, bh = cv2.boundingRect(cnt)
            if bh < 12 or bw < 36:
                return
            aspect = bw / float(bh)
            area_ratio = (bw * bh) / roi_area
            if 1.7 <= aspect <= 6.2 and 0.002 <= area_ratio <= 0.45:
                cnt_area = cv2.contourArea(cnt)
                rectangularity = cnt_area / float(bw * bh)
                if rectangularity < 0.42:
                    return
                aspect_score = max(0.0, 1.0 - abs(aspect - 3.6) / 3.5)
                score = round(min(0.99, 0.55 * rectangularity + 0.45 * aspect_score + bonus), 3)
                pad_x = max(2, int(bw * 0.06))
                pad_y = max(2, int(bh * 0.10))
                x1 = max(0, x - pad_x)
                y1 = max(0, y - pad_y)
                x2 = min(rw, x + bw + pad_x)
                y2 = min(rh, y + bh + pad_y)
                boxes.append((x1, y1, x2, y2, score))

        for cnt in contours:
            _collect_box(cnt)

        # Secondary pass: Canny edge rectangular plate contour pass (catches crisp bordered plates)
        edges = cv2.Canny(gray, 50, 170)
        edges = cv2.dilate(edges, cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3)), iterations=1)
        edge_contours, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        for cnt in edge_contours:
            peri = cv2.arcLength(cnt, True)
            if peri < 80:
                continue
            approx = cv2.approxPolyDP(cnt, 0.03 * peri, True)
            if 4 <= len(approx) <= 8:
                _collect_box(cnt, bonus=0.05)

        return boxes

    @staticmethod
    def _nms_candidates(candidates: list[PlateCandidate], iou_thresh: float = 0.4) -> list[PlateCandidate]:
        kept: list[PlateCandidate] = []
        for cand in candidates:
            if all(PlateDetector._iou(cand.bbox, k.bbox) < iou_thresh for k in kept):
                kept.append(cand)
        return kept

    @staticmethod
    def _iou(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> float:
        x1 = max(a[0], b[0])
        y1 = max(a[1], b[1])
        x2 = min(a[2], b[2])
        y2 = min(a[3], b[3])
        inter = max(0, x2 - x1) * max(0, y2 - y1)
        if inter == 0:
            return 0.0
        area_a = max(1, (a[2] - a[0]) * (a[3] - a[1]))
        area_b = max(1, (b[2] - b[0]) * (b[3] - b[1]))
        return inter / float(area_a + area_b - inter)
