# AI-Based Road Incident Response System

A full-stack, real-time web application built with **React + Vite + Tailwind CSS + Recharts** and **Python + FastAPI + OpenCV + Ultralytics YOLOv8 + EasyOCR + SQLite**.

## Current-Semester Objectives

1. **Objective 1**: Detect road accidents and collisions, sudden movements, and vehicle number plates using AI/ML, Computer Vision, and OCR.
2. **Objective 2**: Detect and classify road incidents such as accidents, fire, and flooding using AI/ML, and assess their severity in real time.

> Features outside these two objectives (automated emergency calls, SMS/WhatsApp alerts, Google Maps routing, external authority communication) are intentionally reserved for future semesters.

---

## Project Folder Structure

```text
AI-Based Road Incident Response System/
├── frontend/                  # React + Vite + Tailwind + Recharts web UI
├── backend/                   # FastAPI REST API, schemas, config & AI services
├── ai_models/                 # Pretrained & custom YOLO weights (.pt) + model guide
├── video_processing/          # Frame-by-frame video validation, preview & job manager
├── ocr/                       # License plate localization & EasyOCR recognition
├── database/                  # SQLite schema & CRUD persistence (incidents.db)
├── uploaded_videos/           # Uploaded and processed video files
├── evidence/                  # Saved incident frames & cropped number plates
├── sample_inputs/             # Sample images/videos for local testing & verification
├── documentation/             # Architecture, API reference, custom model guide
├── requirements.txt
├── .env.example
└── README.md
```

---

## AI Model Readiness & Honesty Matrix

| Feature | Implementation Status | Model / Source |
| :--- | :--- | :--- |
| Vehicle & Pedestrian Detection | **Working (Pretrained Model)** | `ai_models/pretrained/yolov8n.pt` (COCO) |
| Number Plate Localization & OCR | **Working (OpenCV + Pretrained EasyOCR)** | OpenCV contour localization + `EasyOCR` (`en`) |
| Sudden Movement & Possible Collision | **Fully Implemented (Heuristic + Tracking)** | Multi-frame IoU overlap + normalized velocity anomaly |
| Preliminary Severity Assessment | **Fully Implemented (Configurable Rules)** | SQLite `severity_config` (`Low` / `Medium` / `High`) |
| Fire & Smoke Classification | **Pretrained Detector Available** | YOLOv8n fine-tuned on D-Fire at `ai_models/custom/fire_smoke_yolo.pt` (class 0: smoke, class 1: fire; threshold 0.40; AGPL-3.0) |
| Flooding / Water Accumulation | **Requires Custom Model** | Place weights at `ai_models/custom/flood_yolo.pt` |
| Confirmed Crash Model (Upgrade) | **Optional Custom Model** | Place weights at `ai_models/custom/accident_yolo.pt` |

See [`documentation/CUSTOM_MODELS_GUIDE.md`](documentation/CUSTOM_MODELS_GUIDE.md) for instructions on training and plugging in custom YOLO weights.

---

## Local Installation & Execution

### 1. Backend Setup (Python + FastAPI)

```powershell
# From project root
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Start the FastAPI backend:

```powershell
.\.venv\Scripts\uvicorn.exe backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

Backend API docs will be available at `http://127.0.0.1:8000/docs`.

### 2. Frontend Setup (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

*(Note: On Windows PowerShell if `npm.ps1` is restricted by execution policy, use `npm.cmd install` and `npm.cmd run dev`.)*

Open the application in your browser at `http://127.0.0.1:5173`.
