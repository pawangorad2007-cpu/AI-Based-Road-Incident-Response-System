"""FastAPI application entrypoint for AI-Based Road Incident Response System."""

from __future__ import annotations

import asyncio
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.config import settings
from backend.app.dependencies import get_pipeline
from backend.app.services.alert_broker import alert_broker
from backend.app.routers import (
    dashboard,
    health,
    incidents,
    models_status,
    monitoring,
    plates,
    videos,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    alert_broker.set_loop(asyncio.get_running_loop())
    pipeline = get_pipeline()
    # Ensure evidence and upload directories exist on boot
    pipeline.evidence_frames_dir.mkdir(parents=True, exist_ok=True)
    pipeline.evidence_plates_dir.mkdir(parents=True, exist_ok=True)
    pipeline.upload_dir.mkdir(parents=True, exist_ok=True)
    if pipeline.object_detector.model_path.exists():
        pipeline.object_detector.warmup()
    yield


app = FastAPI(
    title="AI-Based Road Incident Response System API",
    description=(
        "REST API for real-time road accident & sudden movement detection, "
        "number plate recognition (EasyOCR), incident classification, and severity assessment."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount evidence & sample_inputs directories for browser rendering
evidence_dir = settings.resolve(settings.evidence_dir)
evidence_dir.mkdir(parents=True, exist_ok=True)
app.mount("/evidence", StaticFiles(directory=str(evidence_dir)), name="evidence")

sample_dir = PROJECT_ROOT / "sample_inputs"
sample_dir.mkdir(parents=True, exist_ok=True)
app.mount("/sample_inputs", StaticFiles(directory=str(sample_dir)), name="sample_inputs")

app.include_router(health.router)
app.include_router(dashboard.router)
app.include_router(monitoring.router)
app.include_router(videos.router)
app.include_router(incidents.router)
app.include_router(plates.router)
app.include_router(models_status.router)


@app.websocket("/ws/alerts")
async def websocket_alerts(websocket: WebSocket) -> None:
    await alert_broker.connect(websocket)
    pipeline = get_pipeline()
    try:
        await websocket.send_json(
            {
                "type": "alerts_snapshot",
                "active_alerts": pipeline.db.get_recent_alerts(unacknowledged_only=True, limit=20),
                "recent_alerts": pipeline.db.get_recent_alerts(unacknowledged_only=False, limit=20),
            }
        )
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        alert_broker.disconnect(websocket)
    except Exception:
        alert_broker.disconnect(websocket)
