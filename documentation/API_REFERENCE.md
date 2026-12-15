# REST API Reference

Base URL (local development): `http://127.0.0.1:8000`

## Health & System Status
- `GET /api/health` — Backend and SQLite connectivity check.
- `GET /api/models/status` — Readiness status of YOLOv8n, EasyOCR, motion analyzer, and custom YOLO slots.
- `POST /api/models/reload` — Reload custom YOLO weights from `ai_models/custom/` without restarting.

## Dashboard & Severity
- `GET /api/dashboard/stats` — Aggregated counts, severity distribution, category counts, timeline, and recent incidents from SQLite.
- `GET /api/severity/config` — Current severity rule weights, thresholds, and preliminary disclaimer.
- `PUT /api/severity/config` — Update severity rule weights and thresholds.

## Live Monitoring & Accident Heuristic
- `POST /api/monitoring/frame` — Multipart upload (`frame`, `session_id`, `run_ocr`, `save_incidents`, `source_name`) returning annotated base64 JPEG, detections, incidents, and plates.
- `POST /api/monitoring/session/reset` — Reset tracking state and cooldown history for a `session_id`.
- `GET /api/monitoring/accident-config` — Retrieve multi-frame accident heuristic thresholds.
- `PUT /api/monitoring/accident-config` — Update `min_confirm_frames`, `iou_overlap_threshold`, and `sudden_velocity_ratio`.

## Video Upload & Analysis
- `POST /api/videos/upload` — Upload `.mp4`, `.avi`, `.mov`, `.mkv`, `.webm` file and validate readability.
- `POST /api/videos/jobs/{job_id}/start` — Start asynchronous frame-by-frame analysis (`frame_stride`, `run_ocr`).
- `POST /api/videos/jobs/{job_id}/stop` — Request graceful cancellation of an active video job.
- `GET /api/videos/jobs/{job_id}` — Poll job progress, frame counts, and timeline events.
- `GET /api/videos/jobs/{job_id}/preview` — Latest annotated JPEG frame for live browser preview.
- `GET /api/videos/jobs/{job_id}/download` — Download annotated MP4 output.
- `GET /api/videos/jobs` — List recent video jobs.

## Incidents & Image Classification
- `GET /api/incidents` — Search & filter persistent incident records (`search`, `category`, `severity`, `source_type`, `limit`, `offset`).
- `DELETE /api/incidents/{incident_id}` — Delete an incident record by ID.
- `POST /api/incidents/classify-image` — Run detection, classification, OCR, and severity scoring on a single uploaded image.

## Number Plate Recognition (OCR)
- `POST /api/plates/recognize` — Upload a vehicle or plate image to run localization, CLAHE preprocessing, and EasyOCR.
- `GET /api/plates/history` — Query persistent `number_plates` history in SQLite.
