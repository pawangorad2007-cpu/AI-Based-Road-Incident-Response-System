"""Frame-by-frame video upload analysis with start/stop cancellation and preview streaming."""

from __future__ import annotations

import threading
import uuid
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from backend.app.services.pipeline import IncidentPipeline


SUPPORTED_VIDEO_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v"}


class VideoJobManager:
    """Runs uploaded video analysis jobs asynchronously with live frame previews and cancel support."""

    def __init__(self, pipeline: IncidentPipeline) -> None:
        self.pipeline = pipeline
        self._lock = threading.Lock()
        self._cancel_flags: dict[str, threading.Event] = {}
        self._live_previews: dict[str, bytes] = {}
        self._job_timelines: dict[str, list[dict[str, Any]]] = {}

    def validate_video_file(self, file_path: Path) -> tuple[bool, str | None, dict[str, Any]]:
        if file_path.suffix.lower() not in SUPPORTED_VIDEO_EXTENSIONS:
            return False, f"Unsupported video format '{file_path.suffix}'. Allowed: {', '.join(sorted(SUPPORTED_VIDEO_EXTENSIONS))}", {}
        cap = cv2.VideoCapture(str(file_path))
        if not cap.isOpened():
            cap.release()
            return False, "Could not open video file. The file may be corrupted or encoded with an unsupported codec.", {}
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        ok, _ = cap.read()
        cap.release()
        if not ok or width == 0 or height == 0:
            return False, "Video contains no readable frames.", {}
        return True, None, {"total_frames": total_frames, "fps": fps if fps > 0 else 25.0, "width": width, "height": height}

    def start_job(
        self,
        *,
        original_path: Path,
        filename: str,
        job_id: str | None = None,
        frame_stride: int = 3,
        run_ocr: bool = True,
    ) -> dict[str, Any]:
        ok, err, meta = self.validate_video_file(original_path)
        if not ok:
            raise ValueError(err or "Invalid video file.")

        job_id = job_id or f"VID-{uuid.uuid4().hex[:10].upper()}"
        processed_path = original_path.parent / f"{job_id}_annotated.mp4"

        job = self.pipeline.db.upsert_video_job(
            job_id=job_id,
            filename=filename,
            original_path=str(original_path),
            processed_path=str(processed_path),
            status="processing",
            total_frames=meta["total_frames"],
            processed_frames=0,
            fps=meta["fps"],
        )

        cancel_event = threading.Event()
        with self._lock:
            self._cancel_flags[job_id] = cancel_event
            self._job_timelines[job_id] = []

        thread = threading.Thread(
            target=self._run_job,
            kwargs={
                "job_id": job_id,
                "original_path": original_path,
                "processed_path": processed_path,
                "filename": filename,
                "fps": meta["fps"],
                "total_frames": meta["total_frames"],
                "frame_stride": max(1, frame_stride),
                "run_ocr": run_ocr,
                "cancel_event": cancel_event,
            },
            daemon=True,
        )
        thread.start()
        return job

    def stop_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            flag = self._cancel_flags.get(job_id)
            if flag is not None:
                flag.set()
        return self.get_job_status(job_id)

    def get_job_status(self, job_id: str) -> dict[str, Any] | None:
        job = self.pipeline.db.get_video_job(job_id)
        if not job:
            return None
        with self._lock:
            timeline = list(self._job_timelines.get(job_id, []))
        job["timeline_events"] = timeline
        processed_p = job.get("processed_path")
        if processed_p and Path(processed_p).exists() and job["status"] in ("completed", "stopped"):
            job["processed_video_url"] = f"/api/videos/jobs/{job_id}/download"
        else:
            job["processed_video_url"] = None
        return job

    def get_latest_preview_jpeg(self, job_id: str) -> bytes | None:
        with self._lock:
            return self._live_previews.get(job_id)

    def _run_job(
        self,
        *,
        job_id: str,
        original_path: Path,
        processed_path: Path,
        filename: str,
        fps: float,
        total_frames: int,
        frame_stride: int,
        run_ocr: bool,
        cancel_event: threading.Event,
    ) -> None:
        session_id = f"video-{job_id}"
        self.pipeline.accident_analyzer.reset_session(session_id)
        self.pipeline.deduplicator.clear_session(session_id)

        cap = cv2.VideoCapture(str(original_path))
        writer: cv2.VideoWriter | None = None
        incidents_found = 0
        plates_found = 0
        frame_idx = 0
        last_annotated: np.ndarray | None = None

        try:
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 640)
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 360)
            out_fps = max(1.0, fps / frame_stride)
            fourcc = cv2.VideoWriter_fourcc(*"mp4v")
            writer = cv2.VideoWriter(str(processed_path), fourcc, out_fps, (width, height))

            while True:
                if cancel_event.is_set():
                    self.pipeline.db.upsert_video_job(
                        job_id=job_id,
                        filename=filename,
                        original_path=str(original_path),
                        processed_path=str(processed_path),
                        status="stopped",
                        total_frames=total_frames,
                        processed_frames=frame_idx,
                        fps=fps,
                        incidents_found=incidents_found,
                        plates_found=plates_found,
                    )
                    return

                ok, frame = cap.read()
                if not ok:
                    break
                frame_idx += 1

                if frame_idx % frame_stride != 0 and frame_idx != 1:
                    continue

                video_sec = round(frame_idx / max(fps, 1.0), 2)
                result = self.pipeline.analyze_frame(
                    frame,
                    session_id=session_id,
                    source_type="video_upload",
                    source_name=filename,
                    video_timestamp_sec=video_sec,
                    run_ocr=run_ocr,
                    save_incidents=True,
                    save_all_ocr=False,
                    dedup_clock_sec=video_sec,
                )

                annotated = result["annotated_frame"]
                last_annotated = annotated
                if writer is not None and writer.isOpened():
                    writer.write(annotated)

                ok_enc, buf = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
                if ok_enc:
                    with self._lock:
                        self._live_previews[job_id] = buf.tobytes()

                for inc in result["incidents"]:
                    if inc["saved_to_db"]:
                        incidents_found += 1
                    with self._lock:
                        self._job_timelines[job_id].append(
                            {
                                "frame": frame_idx,
                                "timestamp_sec": video_sec,
                                "incident_uid": inc.get("incident_uid"),
                                "incident_type": inc["incident_type"],
                                "category": inc["category"],
                                "detection_status": inc["detection_status"],
                                "confidence": inc["confidence"],
                                "severity": inc["severity"],
                                "severity_reason": inc["severity_reason"],
                                "saved_to_db": inc["saved_to_db"],
                                "deduplicated": inc["deduplicated"],
                                "evidence_image_url": inc.get("evidence_image_url"),
                                "plate_text": inc.get("plate_text"),
                            }
                        )

                for plt in result["plates"]:
                    if plt["recognized"]:
                        plates_found += 1

                if frame_idx % (frame_stride * 4) == 0 or result["incidents"]:
                    self.pipeline.db.upsert_video_job(
                        job_id=job_id,
                        filename=filename,
                        original_path=str(original_path),
                        processed_path=str(processed_path),
                        status="processing",
                        total_frames=max(total_frames, frame_idx),
                        processed_frames=frame_idx,
                        fps=fps,
                        incidents_found=incidents_found,
                        plates_found=plates_found,
                    )

            self.pipeline.db.upsert_video_job(
                job_id=job_id,
                filename=filename,
                original_path=str(original_path),
                processed_path=str(processed_path),
                status="completed",
                total_frames=max(total_frames, frame_idx),
                processed_frames=frame_idx,
                fps=fps,
                incidents_found=incidents_found,
                plates_found=plates_found,
            )
        except Exception as exc:
            self.pipeline.db.upsert_video_job(
                job_id=job_id,
                filename=filename,
                original_path=str(original_path),
                processed_path=str(processed_path),
                status="failed",
                total_frames=total_frames,
                processed_frames=frame_idx,
                fps=fps,
                incidents_found=incidents_found,
                plates_found=plates_found,
                error_message=str(exc),
            )
        finally:
            cap.release()
            if writer is not None:
                writer.release()
            if last_annotated is not None:
                ok_enc, buf = cv2.imencode(".jpg", last_annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
                if ok_enc:
                    with self._lock:
                        self._live_previews[job_id] = buf.tobytes()
