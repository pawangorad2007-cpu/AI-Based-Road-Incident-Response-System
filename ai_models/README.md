# AI Models Directory

This directory stores pretrained and custom-trained Ultralytics YOLO weights used by the **AI-Based Road Incident Response System**.

## Directory Layout

- `ai_models/pretrained/`
  - `yolov8n.pt`: Pretrained COCO YOLOv8-nano model used for vehicle (`car`, `motorcycle`, `bus`, `truck`, `bicycle`), `person`, `traffic light`, and `stop sign` detection. Automatically downloaded on first startup if not already present.
- `ai_models/custom/`
  - `accident_yolo.pt`: Optional custom-trained YOLOv8 model for direct crash/collision detection. When absent, the system runs multi-frame motion and overlap heuristic analysis and marks results as `Possible (Motion Heuristic)`.
  - `fire_smoke_yolo.pt`: YOLOv8n fine-tuned on D-Fire for fire and smoke object detection. Labels are class `0 = smoke`, `1 = fire`; the application loads it at startup and uses a 0.40 confidence threshold. Source: [rabahdev/fire-smoke-yolov8n](https://huggingface.co/rabahdev/fire-smoke-yolov8n). License: AGPL-3.0. SHA-256: `B91633799CEB052C814B4F8B77A37EFC9A40F002D528DF97D74463585FA4F28F`. If the checkpoint is absent or fails to load, Fire & Smoke classification is unavailable.
  - `flood_yolo.pt`: Custom-trained YOLOv8 model for road flooding and water accumulation detection. **Required for Flooding classification.**
  - `license_plate_yolo.pt`: Optional custom-trained YOLOv8 license plate detector. When absent, the system uses OpenCV morphological contour localization + EasyOCR.

See `documentation/CUSTOM_MODELS_GUIDE.md` for dataset recommendations, training commands, and integration verification steps.
