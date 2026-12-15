"""Number plate detection & EasyOCR recognition endpoints."""

from __future__ import annotations

import base64

import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from backend.app.dependencies import get_pipeline
from backend.app.services.pipeline import IncidentPipeline

router = APIRouter(prefix="/api/plates", tags=["Number Plate OCR"])


@router.post("/recognize")
async def recognize_number_plate(
    file: UploadFile = File(...),
    save_to_db: bool = Form(True),
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty image uploaded.")
    arr = np.frombuffer(raw, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Invalid image file. Upload JPG, PNG, or WEBP.")

    # Detect vehicles first with YOLO to narrow plate search regions
    detections, detector_error = pipeline.object_detector.detect(img)
    vehicle_boxes = [d.bbox for d in detections if d.category == "vehicle"]

    candidates = pipeline.plate_detector.detect_candidates(
        img,
        vehicle_boxes=vehicle_boxes,
        allow_full_frame_fallback=True,
    )

    annotated = img.copy()
    best_result = None
    all_candidates: list[dict] = []

    # Always test candidate regions; if none found or none recognized, also test full image (helpful for cropped plate photos)
    regions_to_test: list[tuple[tuple[int, int, int, int], str]] = [
        (c.bbox, c.method) for c in candidates
    ]
    h, w = img.shape[:2]
    regions_to_test.append(((0, 0, w, h), "full_image_direct"))

    for idx, (bbox, method) in enumerate(regions_to_test):
        x1, y1, x2, y2 = bbox
        crop = img[max(0, y1) : max(0, y2), max(0, x1) : max(0, x2)]
        if crop.size == 0:
            continue
        ocr_res = pipeline.plate_ocr.recognize(crop)

        if ocr_res.recognized or method != "full_image_direct" or not candidates:
            crop_url = pipeline.save_evidence_image(crop, "plates", f"ocr_crop_{idx}")
            pre_url = pipeline.save_evidence_image(ocr_res.preprocessed_image, "plates", f"ocr_pre_{idx}")
            entry = {
                "plate_text": ocr_res.plate_text,
                "confidence": ocr_res.confidence,
                "recognized": ocr_res.recognized,
                "bbox": [x1, y1, x2, y2],
                "method": method,
                "crop_image_url": crop_url,
                "preprocessed_image_url": pre_url,
                "raw_texts": ocr_res.raw_texts,
            }
            all_candidates.append(entry)
            if ocr_res.recognized and (
                best_result is None or ocr_res.confidence > best_result["confidence"]
            ):
                best_result = entry
                if method == "full_image_direct":
                    break

    if best_result is None:
        best_result = all_candidates[0] if all_candidates else {
            "plate_text": "Not Recognized",
            "confidence": 0.0,
            "recognized": False,
            "bbox": [0, 0, w, h],
            "method": "none",
            "crop_image_url": pipeline.save_evidence_image(img, "plates", "ocr_unrec"),
            "preprocessed_image_url": pipeline.save_evidence_image(
                pipeline.plate_ocr.preprocess_plate(img), "plates", "ocr_unrec_pre"
            ),
            "raw_texts": [],
        }

    bx1, by1, bx2, by2 = best_result["bbox"]
    color = (16, 185, 129) if best_result["recognized"] else (245, 158, 11)
    cv2.rectangle(annotated, (bx1, by1), (bx2, by2), color, 3)
    cv2.putText(
        annotated,
        best_result["plate_text"],
        (bx1, max(24, by1 - 8)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.75,
        color,
        2,
    )

    saved_record = None
    if save_to_db:
        saved_record = pipeline.db.insert_number_plate(
            plate_text=best_result["plate_text"],
            confidence=best_result["confidence"],
            recognized=best_result["recognized"],
            source_type="image_upload",
            source_name=file.filename or "Uploaded Image",
            crop_image_path=best_result["crop_image_url"],
            preprocessed_image_path=best_result["preprocessed_image_url"],
        )

    ok_enc, buf = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    annotated_b64 = base64.b64encode(buf.tobytes()).decode("ascii") if ok_enc else None

    return {
        "best_result": best_result,
        "candidates": all_candidates,
        "saved_record": saved_record,
        "annotated_image_base64": f"data:image/jpeg;base64,{annotated_b64}" if annotated_b64 else None,
        "vehicles_detected": len(vehicle_boxes),
        "detector_error": detector_error or pipeline.plate_ocr._load_error,
    }


@router.get("/history")
def get_plate_history(
    search: str | None = Query(default=None),
    recognized_only: bool = Query(default=False),
    limit: int = Query(default=100, ge=1, le=500),
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    items = pipeline.db.list_number_plates(
        search=search, recognized_only=recognized_only, limit=limit
    )
    return {"plates": items, "count": len(items)}
