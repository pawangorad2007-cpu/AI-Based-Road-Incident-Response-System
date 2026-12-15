"""Shared singleton instances for the FastAPI application."""

from __future__ import annotations

from functools import lru_cache

from backend.app.services.pipeline import IncidentPipeline
from video_processing.processor import VideoJobManager


@lru_cache(maxsize=1)
def get_pipeline() -> IncidentPipeline:
    return IncidentPipeline()


@lru_cache(maxsize=1)
def get_video_manager() -> VideoJobManager:
    return VideoJobManager(get_pipeline())
