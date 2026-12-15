"""Pydantic request/response schemas for the REST API."""

from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field


class SeverityConfigUpdate(BaseModel):
    medium_threshold: int = Field(..., ge=10, le=90)
    high_threshold: int = Field(..., ge=20, le=99)
    accident_weight: int = Field(..., ge=0, le=100)
    fire_weight: int = Field(..., ge=0, le=100)
    flood_weight: int = Field(..., ge=0, le=100)
    sudden_movement_weight: int = Field(..., ge=0, le=100)
    multi_vehicle_bonus: int = Field(..., ge=0, le=50)
    high_confidence_bonus: int = Field(..., ge=0, le=50)


class AccidentSettingsUpdate(BaseModel):
    min_confirm_frames: int = Field(default=3, ge=2, le=15)
    iou_overlap_threshold: float = Field(default=0.12, ge=0.02, le=0.8)
    sudden_velocity_ratio: float = Field(default=2.3, ge=1.2, le=8.0)
    direction_angle_threshold: float = Field(default=65.0, ge=25.0, le=170.0)
    sudden_confirm_frames: int = Field(default=2, ge=2, le=10)


class FrameAnalysisOptions(BaseModel):
    session_id: str = "default-live"
    run_ocr: bool = True
    save_incidents: bool = True
    source_type: str = "live_webcam"
    source_name: str = "Browser Webcam"


class DetectionBox(BaseModel):
    label: str
    class_id: int
    confidence: float
    bbox: list[int]
    category: str


class PlateDetectionResponse(BaseModel):
    plate_text: str
    confidence: float
    recognized: bool
    bbox: list[int] | None = None
    method: str | None = None
    crop_image_url: str | None = None
    preprocessed_image_url: str | None = None


class IncidentEventResponse(BaseModel):
    incident_uid: str | None = None
    incident_type: str
    category: str
    detection_status: str
    confidence: float
    severity: str
    severity_score: int
    severity_reason: str
    saved_to_db: bool = False
    deduplicated: bool = False
    evidence_image_url: str | None = None
    plate_text: str | None = None
    plate_confidence: float | None = None
    details: dict[str, Any] = Field(default_factory=dict)
