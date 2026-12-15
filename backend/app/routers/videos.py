"""Video upload, start/stop frame-by-frame analysis, preview, and download endpoints."""

from __future__ import annotations

import shutil
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile, File
from fastapi.responses import FileResponse, Response

from backend.app.dependencies import get_pipeline, get_video_manager
from backend.app.services.pipeline import IncidentPipeline
from video_processing.processor import SUPPORTED_VIDEO_EXTENSIONS, VideoJobManager

router = APIRouter(prefix="/api/videos", tags=["Video Analysis"])


@router.post("/upload")
async def upload_video(
    file: UploadFile = File(...),
    pipeline: IncidentPipeline = Depends(get_pipeline),
    manager: VideoJobManager = Depends(get_video_manager),
) -> dict:
    if not file.filename:
        raise HTTPException(status_code=400, detail="No filename provided.")

    ext = Path(file.filename).suffix.lower()
    if ext not in SUPPORTED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported video format '{ext}'. Supported formats: {', '.join(sorted(SUPPORTED_VIDEO_EXTENSIONS))}",
        )

    safe_name = f"{uuid.uuid4().hex[:8]}_{Path(file.filename).name}"
    dest_path = pipeline.upload_dir / safe_name

    try:
        with dest_path.open("wb") as out:
            shutil.copyfileobj(file.file, out)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save uploaded video: {exc}") from exc

    ok, err, meta = manager.validate_video_file(dest_path)
    if not ok:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=err or "Invalid video file.")

    job_id = f"VID-{uuid.uuid4().hex[:10].upper()}"
    job = pipeline.db.upsert_video_job(
        job_id=job_id,
        filename=file.filename,
        original_path=str(dest_path),
        status="uploaded",
        total_frames=meta["total_frames"],
        processed_frames=0,
        fps=meta["fps"],
    )
    job["width"] = meta["width"]
    job["height"] = meta["height"]
    return job


@router.post("/jobs/{job_id}/start")
def start_video_analysis(
    job_id: str,
    frame_stride: int = Form(3),
    run_ocr: bool = Form(True),
    pipeline: IncidentPipeline = Depends(get_pipeline),
    manager: VideoJobManager = Depends(get_video_manager),
) -> dict:
    existing = pipeline.db.get_video_job(job_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Video job not found.")
    if existing["status"] == "processing":
        return manager.get_job_status(job_id) or existing

    orig_path = Path(existing["original_path"])
    if not orig_path.exists():
        raise HTTPException(status_code=404, detail="Original uploaded video file is missing.")

    try:
        started = manager.start_job(
            original_path=orig_path,
            filename=existing["filename"],
            job_id=job_id,
            frame_stride=max(1, min(15, frame_stride)),
            run_ocr=run_ocr,
        )
        return started
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/jobs/{job_id}/stop")
def stop_video_analysis(
    job_id: str,
    manager: VideoJobManager = Depends(get_video_manager),
) -> dict:
    job = manager.stop_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Video job not found.")
    return job


@router.get("/jobs")
def list_video_jobs(pipeline: IncidentPipeline = Depends(get_pipeline)) -> dict:
    return {"jobs": pipeline.db.list_video_jobs(limit=25)}


@router.get("/jobs/{job_id}")
def get_video_job(
    job_id: str,
    manager: VideoJobManager = Depends(get_video_manager),
) -> dict:
    job = manager.get_job_status(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Video job not found.")
    return job


@router.get("/jobs/{job_id}/preview")
def get_video_job_preview(
    job_id: str,
    manager: VideoJobManager = Depends(get_video_manager),
) -> Response:
    jpeg_bytes = manager.get_latest_preview_jpeg(job_id)
    if not jpeg_bytes:
        raise HTTPException(status_code=404, detail="Preview frame not available yet.")
    return Response(content=jpeg_bytes, media_type="image/jpeg")


@router.get("/jobs/{job_id}/download")
def download_processed_video(
    job_id: str,
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> FileResponse:
    job = pipeline.db.get_video_job(job_id)
    if not job or not job.get("processed_path"):
        raise HTTPException(status_code=404, detail="Processed video not found.")
    path = Path(job["processed_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="Processed video file missing on disk.")
    return FileResponse(path=str(path), media_type="video/mp4", filename=f"processed_{job['filename']}")
