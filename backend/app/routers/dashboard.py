"""Dashboard statistics endpoints backed directly by SQLite."""

from fastapi import APIRouter, Depends

from backend.app.dependencies import get_pipeline
from backend.app.services.pipeline import IncidentPipeline

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/stats")
def get_dashboard_stats(pipeline: IncidentPipeline = Depends(get_pipeline)) -> dict:
    stats = pipeline.db.get_dashboard_stats()
    stats["models_summary"] = pipeline.get_system_models_status()
    return stats
