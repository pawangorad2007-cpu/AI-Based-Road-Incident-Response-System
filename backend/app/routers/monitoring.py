"""Live webcam frame analysis & accident heuristic configuration endpoints."""

from __future__ import annotations

import base64

import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from backend.app.dependencies import get_pipeline
from backend.app.schemas import AccidentSettingsUpdate
from backend.app.services.pipeline import IncidentPipeline

router = APIRouter(prefix="/api/monitoring", tags=["Live Monitoring"])


@router.post("/frame")
async def process_live_frame(
    frame: UploadFile = File(...),
    session_id: str = Form("default-live"),
    run_ocr: bool = Form(True),
    save_incidents: bool = Form(True),
    source_name: str = Form("Browser Webcam"),
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    raw_bytes = await frame.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty frame payload received.")

    np_arr = np.frombuffer(raw_bytes, np.uint8)
    img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Could not decode frame image.")

    result = pipeline.analyze_frame(
        img,
        session_id=session_id,
        source_type="live_webcam",
        source_name=source_name,
        run_ocr=run_ocr,
        save_incidents=save_incidents,
        save_all_ocr=False,
    )

    ok_enc, buf = cv2.imencode(".jpg", result["annotated_frame"], [int(cv2.IMWRITE_JPEG_QUALITY), 80])
    annotated_b64 = base64.b64encode(buf.tobytes()).decode("ascii") if ok_enc else None

    return {
        "annotated_image_base64": f"data:image/jpeg;base64,{annotated_b64}" if annotated_b64 else None,
        "detections": result["detections"],
        "incidents": result["incidents"],
        "plates": result["plates"],
        "motion_summary": result["motion_summary"],
        "unavailable_custom_models": result["unavailable_custom_models"],
        "detector_error": result["detector_error"],
        "processing_ms": result["processing_ms"],
    }


@router.post("/session/reset")
def reset_monitoring_session(
    session_id: str = Form("default-live"),
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    pipeline.accident_analyzer.reset_session(session_id)
    pipeline.deduplicator.clear_session(session_id)
    return {"status": "reset", "session_id": session_id}


@router.get("/accident-config")
def get_accident_config(pipeline: IncidentPipeline = Depends(get_pipeline)) -> dict:
    return pipeline.accident_analyzer.get_config()


@router.put("/accident-config")
def update_accident_config(
    payload: AccidentSettingsUpdate,
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    return pipeline.accident_analyzer.update_config(
        min_confirm_frames=payload.min_confirm_frames,
        iou_overlap_threshold=payload.iou_overlap_threshold,
        sudden_velocity_ratio=payload.sudden_velocity_ratio,
        direction_angle_threshold=payload.direction_angle_threshold,
        sudden_confirm_frames=payload.sudden_confirm_frames,
    )
