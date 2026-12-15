"""Incident history & single-image classification endpoints."""

from __future__ import annotations

import base64

import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from backend.app.dependencies import get_pipeline
from backend.app.services.alert_broker import alert_broker
from backend.app.services.pipeline import IncidentPipeline

router = APIRouter(prefix="/api/incidents", tags=["Incidents"])


@router.get("")
def list_incidents(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    source_type: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    items = pipeline.db.list_incidents(
        search=search,
        category=category,
        severity=severity,
        source_type=source_type,
        limit=limit,
        offset=offset,
    )
    return {"incidents": items, "count": len(items)}


@router.get("/alerts")
def get_alerts(
    limit: int = Query(default=25, ge=1, le=100),
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    active_alerts = pipeline.db.get_recent_alerts(unacknowledged_only=True, limit=limit)
    recent_alerts = pipeline.db.get_recent_alerts(unacknowledged_only=False, limit=limit)
    return {
        "active_alerts": active_alerts,
        "recent_alerts": recent_alerts,
        "active_count": len(active_alerts),
    }


@router.post("/acknowledge-all")
async def acknowledge_all_alerts(
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    updated_count = pipeline.db.acknowledge_all_incidents()
    await alert_broker.broadcast({"type": "all_alerts_acknowledged", "updated_count": updated_count})
    return {"acknowledged_count": updated_count}


@router.post("/{incident_id}/acknowledge")
async def acknowledge_incident_alert(
    incident_id: int,
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    updated = pipeline.db.acknowledge_incident(incident_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Incident record not found.")
    await alert_broker.broadcast({"type": "alert_acknowledged", "alert": updated})
    return {"acknowledged": True, "incident": updated}


@router.delete("/{incident_id}")
def delete_incident(
    incident_id: int,
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    deleted = pipeline.db.delete_incident(incident_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Incident record not found.")
    return {"deleted": True, "id": incident_id}


@router.post("/classify-image")
async def classify_single_image(
    file: UploadFile = File(...),
    save_to_db: bool = Form(True),
    run_ocr: bool = Form(True),
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty image uploaded.")
    arr = np.frombuffer(raw, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Invalid image file. Upload PNG, JPG, JPEG, or WEBP.")

    session_id = f"image-test-{file.filename or 'upload'}"
    pipeline.accident_analyzer.reset_session(session_id)
    pipeline.deduplicator.clear_session(session_id)

    result = pipeline.analyze_frame(
        img,
        session_id=session_id,
        source_type="image_upload",
        source_name=file.filename or "Uploaded Image",
        run_ocr=run_ocr,
        save_incidents=save_to_db,
        save_all_ocr=False,
    )

    ok_enc, buf = cv2.imencode(".jpg", result["annotated_frame"], [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    annotated_b64 = base64.b64encode(buf.tobytes()).decode("ascii") if ok_enc else None

    return {
        "filename": file.filename,
        "annotated_image_base64": f"data:image/jpeg;base64,{annotated_b64}" if annotated_b64 else None,
        "detections": result["detections"],
        "incidents": result["incidents"],
        "plates": result["plates"],
        "unavailable_custom_models": result["unavailable_custom_models"],
        "detector_error": result["detector_error"],
        "processing_ms": result["processing_ms"],
    }
