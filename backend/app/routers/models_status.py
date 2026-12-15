"""Model readiness status and severity rules configuration endpoints."""

from fastapi import APIRouter, Depends, HTTPException

from backend.app.dependencies import get_pipeline
from backend.app.schemas import SeverityConfigUpdate
from backend.app.services.pipeline import IncidentPipeline
from backend.app.services.severity_assessor import PRELIMINARY_DISCLAIMER

router = APIRouter(prefix="/api", tags=["Models & Severity"])


@router.get("/models/status")
def get_models_status(pipeline: IncidentPipeline = Depends(get_pipeline)) -> dict:
    return pipeline.get_system_models_status()


@router.post("/models/reload")
def reload_custom_models(pipeline: IncidentPipeline = Depends(get_pipeline)) -> dict:
    pipeline.classifier.reload_models()
    pipeline.plate_detector._try_load_custom_model()
    return {
        "reloaded": True,
        "status": pipeline.get_system_models_status(),
    }


@router.get("/severity/config")
def get_severity_config(pipeline: IncidentPipeline = Depends(get_pipeline)) -> dict:
    return pipeline.severity_assessor.get_rules_summary()


@router.put("/severity/config")
def update_severity_config(
    payload: SeverityConfigUpdate,
    pipeline: IncidentPipeline = Depends(get_pipeline),
) -> dict:
    if payload.high_threshold <= payload.medium_threshold:
        raise HTTPException(
            status_code=400,
            detail="High severity threshold must be strictly greater than Medium threshold.",
        )
    updated = pipeline.db.update_severity_config(payload.model_dump())
    return {"config": updated, "disclaimer": PRELIMINARY_DISCLAIMER}
