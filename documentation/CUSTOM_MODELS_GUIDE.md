# Custom AI Models & Dataset Integration Guide

## Overview

The system distinguishes strictly between:

1. **Fully Implemented & Tested Modules**:
   - SQLite persistence (`database/incidents.db`)
   - Multi-frame vehicle tracking, sudden movement & collision heuristic (`backend/app/services/accident_analyzer.py`)
   - OpenCV morphological number plate localization (`ocr/plate_detector.py`)
   - Rule-based preliminary severity assessment (`backend/app/services/severity_assessor.py`)
   - Video upload frame-by-frame processing & live webcam frame pipeline

2. **Features Working with Pretrained Models**:
   - Road entity detection (`car`, `bus`, `truck`, `motorcycle`, `bicycle`, `person`, `traffic light`, `stop sign`) via `ai_models/pretrained/yolov8n.pt` (COCO pretrained)
   - Fire and smoke object detection via the separate D-Fire fine-tuned YOLOv8n checkpoint at `ai_models/custom/fire_smoke_yolo.pt` (class 0: smoke, class 1: fire; threshold 0.40)
   - License plate text recognition via `EasyOCR` (`en` CRNN recognizer)

3. **Features Requiring Custom-Trained Models / Datasets**:
   - **Road Flooding / Water Accumulation Detection**: `ai_models/custom/flood_yolo.pt`
   - **Confirmed Crash Classification** (optional upgrade over motion heuristics): `ai_models/custom/accident_yolo.pt`
   - **Dedicated License Plate Detector** (optional upgrade over OpenCV contour localization): `ai_models/custom/license_plate_yolo.pt`

> **Why pretrained COCO (`yolov8n.pt`) is not used for Fire or Flooding:**
> Standard COCO classes do not include `fire`, `smoke`, `flood`, `water`, or `accident`, so the road-object model is never used to claim those detections. Fire and smoke use a separate D-Fire fine-tuned model. Flooding and direct accident classification remain unavailable until compatible weights are placed in `ai_models/custom/`.

Fire and smoke use a separate D-Fire fine-tuned YOLOv8n checkpoint. The model weights are AGPL-3.0 licensed; check compatibility with your distribution before redistribution. The application reports the slot unavailable if those weights cannot be loaded.

---

## How to Train & Add a Custom Model

1. **Prepare a labeled YOLO dataset** (for example from Roboflow Universe or public academic datasets):
   - *Fire & Smoke*: D-Fire dataset or Roboflow Fire-Smoke YOLO dataset (`classes: ['fire', 'smoke']`)
   - *Flooding*: FloodNet / Road Waterlogging YOLO dataset (`classes: ['flood', 'water']`)
   - *Road Accidents*: CADP / Roboflow Car Accident dataset (`classes: ['accident']`)
   - *License Plates*: Indian/Global License Plate YOLO dataset (`classes: ['license_plate']`)

2. **Train with Ultralytics YOLOv8**:
   ```bash
   yolo detect train data=dataset/data.yaml model=yolov8n.pt epochs=50 imgsz=640
   ```

3. **Copy `best.pt` to the expected path**:
   - `ai_models/custom/fire_smoke_yolo.pt`
   - `ai_models/custom/flood_yolo.pt`
   - `ai_models/custom/accident_yolo.pt`
   - `ai_models/custom/license_plate_yolo.pt`

4. **Activate without restarting**:
   - Open the **Incident Classification** page or call `POST /api/models/reload`.
   - The system immediately loads the weights and updates `/api/models/status` to **Custom Model Loaded**.
