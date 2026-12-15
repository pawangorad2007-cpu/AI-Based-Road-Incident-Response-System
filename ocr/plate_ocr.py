"""EasyOCR-based number plate preprocessing and text recognition."""

from __future__ import annotations

import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np


@dataclass
class PlateOCRResult:
    plate_text: str
    confidence: float
    recognized: bool
    raw_texts: list[str]
    preprocessed_image: np.ndarray


class PlateOCRRecognizer:
    """Preprocesses cropped plate regions and runs EasyOCR text recognition."""

    def __init__(
        self,
        min_confidence: float = 0.25,
        model_storage_dir: str | Path | None = None,
    ) -> None:
        self.min_confidence = min_confidence
        self.model_storage_dir = Path(model_storage_dir) if model_storage_dir else None
        self._reader: Any = None
        self._lock = threading.Lock()
        self._load_error: str | None = None

    def _get_reader(self) -> Any:
        if self._reader is not None:
            return self._reader
        with self._lock:
            if self._reader is not None:
                return self._reader
            try:
                import easyocr
                import torch

                use_gpu = bool(torch.cuda.is_available())
                kwargs: dict[str, Any] = {"gpu": use_gpu, "verbose": False}
                if self.model_storage_dir is not None:
                    self.model_storage_dir.mkdir(parents=True, exist_ok=True)
                    kwargs["model_storage_directory"] = str(self.model_storage_dir)
                self._reader = easyocr.Reader(["en"], **kwargs)
                self._load_error = None
            except Exception as exc:
                self._load_error = str(exc)
                self._reader = None
        return self._reader

    def get_status(self) -> dict[str, Any]:
        return {
            "name": "EasyOCR Number Plate Recognizer",
            "loaded": self._reader is not None,
            "ready": self._load_error is None,
            "min_confidence": self.min_confidence,
            "load_error": self._load_error,
        }

    @staticmethod
    def preprocess_plate(crop_bgr: np.ndarray) -> np.ndarray:
        """Resize, pad borders, denoise, contrast-enhance (CLAHE), and sharpen a plate crop for OCR."""
        if crop_bgr.size == 0:
            return crop_bgr
        h, w = crop_bgr.shape[:2]
        target_h = 120
        scale = max(1.5, target_h / max(1, h))
        new_w = max(40, int(w * scale))
        new_h = max(24, int(h * scale))
        resized = cv2.resize(crop_bgr, (new_w, new_h), interpolation=cv2.INTER_CUBIC)
        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
        clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        denoised = cv2.bilateralFilter(enhanced, 7, 50, 50)
        # Subtle unsharp mask for crisp character edges
        blur = cv2.GaussianBlur(denoised, (0, 0), 1.2)
        sharpened = cv2.addWeighted(denoised, 1.4, blur, -0.4, 0)
        # Add clean border padding so EasyOCR does not clip edge characters
        padded = cv2.copyMakeBorder(sharpened, 12, 12, 16, 16, cv2.BORDER_REPLICATE)
        return padded

    @staticmethod
    def clean_plate_text(raw: str) -> str:
        cleaned = re.sub(r"[^A-Z0-9-]", "", raw.upper())
        cleaned = re.sub(r"-{2,}", "-", cleaned)
        cleaned = cleaned.strip("-")
        return cleaned

    def _is_plausible_plate(self, text: str, avg_conf: float) -> bool:
        if "--" in text or text.count("-") > 1:
            return False
        alnum = text.replace("-", "")
        if not (4 <= len(alnum) <= 12):
            return False
        has_letter = any(ch.isalpha() for ch in alnum)
        has_digit = any(ch.isdigit() for ch in alnum)
        if not (has_letter and has_digit):
            return False
        if len(alnum) == 4 and avg_conf < max(self.min_confidence, 0.40):
            return False
        most_common = max(alnum.count(ch) for ch in set(alnum))
        if most_common / len(alnum) > 0.70:
            return False
        return True

    @staticmethod
    def _normalize_indian_registration(text: str) -> str:
        """Resolve OCR digit/letter confusions only in fixed numeric positions.

        The accepted layout is the common Indian private registration form:
        state code, two digit district, one to three series letters, four digits.
        OCR output is otherwise left unchanged.
        """
        value = text.replace("-", "")
        if len(value) not in (9, 10, 11):
            return text

        to_digit = str.maketrans({"O": "0", "Q": "0", "D": "0", "I": "1", "L": "1", "Z": "2", "S": "5", "B": "8", "G": "6"})
        prefix = value[:2]
        district = value[2:4].translate(to_digit)
        series_end = len(value) - 4
        series = value[4:series_end]
        number = value[series_end:].translate(to_digit)
        corrected = f"{prefix}{district}{series}{number}"
        if re.fullmatch(r"[A-Z]{2}\d{2}[A-Z]{1,3}\d{4}", corrected):
            return corrected
        return text

    def recognize(self, crop_bgr: np.ndarray) -> PlateOCRResult:
        preprocessed = self.preprocess_plate(crop_bgr)
        reader = self._get_reader()
        if reader is None or crop_bgr.size == 0:
            return PlateOCRResult(
                plate_text="Not Recognized",
                confidence=0.0,
                recognized=False,
                raw_texts=[],
                preprocessed_image=preprocessed,
            )

        best_text = ""
        best_conf = 0.0
        raw_texts: list[str] = []

        # Run EasyOCR on preprocessed grayscale, padded resized color, and Otsu binary; choose best valid reading
        resized_color = cv2.resize(
            crop_bgr,
            (max(40, preprocessed.shape[1] - 32), max(24, preprocessed.shape[0] - 24)),
            interpolation=cv2.INTER_CUBIC,
        )
        resized_color = cv2.copyMakeBorder(resized_color, 12, 12, 16, 16, cv2.BORDER_REPLICATE)
        _, otsu = cv2.threshold(preprocessed, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)

        for img_variant in (preprocessed, resized_color, otsu):
            try:
                detections = reader.readtext(
                    img_variant,
                    detail=1,
                    paragraph=False,
                    allowlist="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ",
                )
            except Exception:
                continue

            if not detections:
                continue

            # Combine multi-token plate lines sorted left-to-right
            valid_parts: list[tuple[float, str, float]] = []
            for bbox, text, conf in detections:
                cleaned = self.clean_plate_text(str(text))
                if cleaned:
                    raw_texts.append(f"{cleaned} ({conf:.2f})")
                if len(cleaned) >= 2 and float(conf) >= self.min_confidence:
                    x_min = min(pt[0] for pt in bbox)
                    valid_parts.append((x_min, cleaned, float(conf)))

            if valid_parts:
                valid_parts.sort(key=lambda item: item[0])
                combined = self.clean_plate_text("".join(part[1] for part in valid_parts))
                combined = self._normalize_indian_registration(combined)
                avg_conf = sum(part[2] for part in valid_parts) / len(valid_parts)
                if self._is_plausible_plate(combined, avg_conf) and avg_conf > best_conf:
                    best_text = combined
                    best_conf = avg_conf

        if not best_text:
            return PlateOCRResult(
                plate_text="Not Recognized",
                confidence=0.0,
                recognized=False,
                raw_texts=raw_texts,
                preprocessed_image=preprocessed,
            )

        return PlateOCRResult(
            plate_text=best_text,
            confidence=round(best_conf, 4),
            recognized=True,
            raw_texts=raw_texts,
            preprocessed_image=preprocessed,
        )
