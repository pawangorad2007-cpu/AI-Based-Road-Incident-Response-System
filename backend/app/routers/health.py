"""Health check endpoint."""

from fastapi import APIRouter, Depends

from backend.app.dependencies import get_pipeline
from backend.app.services.pipeline import IncidentPipeline

router = APIRouter(prefix="/api", tags=["Health"])


@router.get("/health")
def health_check(pipeline: IncidentPipeline = Depends(get_pipeline)) -> dict:
    return {
        "status": "ok",
        "service": "AI-Based Road Incident Response System",
        "database_connected": pipeline.db.db_path.exists(),
    }
