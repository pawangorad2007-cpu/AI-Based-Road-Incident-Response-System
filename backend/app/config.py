"""Application settings loaded from environment variables and defaults."""

from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_host: str = "127.0.0.1"
    app_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    database_path: str = "database/incidents.db"
    upload_dir: str = "uploaded_videos"
    evidence_dir: str = "evidence"

    yolo_pretrained_model: str = "ai_models/pretrained/yolov8n.pt"
    accident_custom_model: str = "ai_models/custom/accident_yolo.pt"
    fire_custom_model: str = "ai_models/custom/fire_smoke_yolo.pt"
    flood_custom_model: str = "ai_models/custom/flood_yolo.pt"
    plate_custom_model: str = "ai_models/custom/license_plate_yolo.pt"

    detection_confidence: float = 0.35
    ocr_min_confidence: float = 0.25
    accident_min_confirm_frames: int = 3
    dedup_cooldown_seconds: float = 8.0
    severity_medium_threshold: int = 40
    severity_high_threshold: int = 70

    def resolve(self, rel_or_abs: str) -> Path:
        p = Path(rel_or_abs)
        return p if p.is_absolute() else (PROJECT_ROOT / p)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
