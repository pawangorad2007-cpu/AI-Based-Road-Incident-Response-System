# System Architecture — AI-Based Road Incident Response System

## Current-Semester Scope

1. **Objective 1**: Detect road accidents and collisions, sudden movements, and vehicle number plates using AI/ML, Computer Vision, and OCR.
2. **Objective 2**: Detect and classify road incidents (accidents, fire, flooding) using AI/ML and assess their severity in real time.

Future-semester features (automated emergency calls, SMS/WhatsApp alerts, Google Maps routing, and external authority dispatch) are intentionally excluded.

## Modular Directory Architecture

- `frontend/` — React.js + Vite + Tailwind CSS + Recharts single-page monitoring application.
- `backend/` — FastAPI REST server (`backend/app/main.py`), Pydantic schemas, and modular AI service classes.
- `ai_models/` — Pretrained (`yolov8n.pt`) and custom (`fire_smoke_yolo.pt`, `flood_yolo.pt`, `accident_yolo.pt`, `license_plate_yolo.pt`) model directories.
- `video_processing/` — Frame-by-frame video validation, background processing, preview JPEG buffer, and MP4 writer.
- `ocr/` — License plate candidate localization (`PlateDetector`) and CLAHE preprocessing + EasyOCR (`PlateOCRRecognizer`).
- `database/` — SQLite schema (`incidents`, `number_plates`, `video_jobs`, `severity_config`) and thread-safe repository (`DatabaseManager`).
- `uploaded_videos/` — Uploaded and annotated video files.
- `evidence/` — Saved annotated incident frames (`evidence/frames/`) and cropped/preprocessed number plates (`evidence/plates/`).

## Processing Pipeline Flow

1. Input frame arrives from **Live Webcam** (`/api/monitoring/frame`), **Video Upload** (`VideoJobManager`), or **Single Image Test** (`/api/incidents/classify-image`).
2. `RoadObjectDetector` detects vehicles (`car`, `truck`, `bus`, `motorcycle`, `bicycle`), pedestrians, and road signals via YOLOv8n.
3. `AccidentAndMovementAnalyzer` tracks vehicles across frames and evaluates normalized velocity anomalies + multi-frame bounding-box overlap before flagging `Possible Accident (Motion + Overlap)` or `Sudden Vehicle Movement`.
4. `IncidentClassifier` runs any installed custom YOLO models (`accident_yolo.pt`, `fire_smoke_yolo.pt`, `flood_yolo.pt`). Missing models are surfaced honestly as `Model Unavailable`.
5. `PlateDetector` + `PlateOCRRecognizer` locate plate regions inside vehicle boxes, apply CLAHE contrast enhancement, and run EasyOCR (returning `"Not Recognized"` if confidence/length criteria are not met).
6. `SeverityAssessor` applies transparent configurable rules (`Low` / `Medium` / `High` + score + reason + preliminary disclaimer).
7. `IncidentDeduplicator` enforces temporal cooldowns so ongoing events do not spam duplicate SQLite rows.
