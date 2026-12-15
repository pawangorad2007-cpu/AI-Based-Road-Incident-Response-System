"""Transparent, rule-based preliminary incident severity assessment."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from database.db import DatabaseManager


PRELIMINARY_DISCLAIMER = (
    "Preliminary AI-based assessment generated from configurable detection rules. "
    "This is not an officially validated emergency severity decision."
)


@dataclass
class SeverityAssessment:
    severity: str  # "Low" | "Medium" | "High"
    score: int
    reason: str
    disclaimer: str = PRELIMINARY_DISCLAIMER


class SeverityAssessor:
    """Computes Low/Medium/High severity using transparent rules stored in SQLite."""

    def __init__(self, db: DatabaseManager) -> None:
        self.db = db

    def assess(
        self,
        *,
        category: str,
        confidence: float | None,
        detection_status: str,
        vehicles_involved: int = 1,
        pedestrians_nearby: int = 0,
    ) -> SeverityAssessment:
        cfg = self.db.get_severity_config()
        reasons: list[str] = []

        weight_map = {
            "accident": int(cfg["accident_weight"]),
            "fire": int(cfg["fire_weight"]),
            "flood": int(cfg["flood_weight"]),
            "sudden_movement": int(cfg["sudden_movement_weight"]),
        }
        base_weight = weight_map.get(category, 25)
        score = base_weight
        reasons.append(f"base weight +{base_weight} ({category.replace('_', ' ')})")

        if confidence is None:
            reasons.append("incident confidence not calibrated for heuristic detection; no confidence bonus")
        elif confidence >= 0.70:
            bonus = int(cfg["high_confidence_bonus"])
            score += bonus
            reasons.append(f"high confidence ({confidence * 100:.0f}%) +{bonus}")
        elif confidence >= 0.50:
            bonus = max(5, int(cfg["high_confidence_bonus"]) // 2)
            score += bonus
            reasons.append(f"moderate confidence ({confidence * 100:.0f}%) +{bonus}")

        if vehicles_involved >= 2:
            bonus = int(cfg["multi_vehicle_bonus"])
            score += bonus
            reasons.append(f"{vehicles_involved} vehicles in proximity +{bonus}")

        if pedestrians_nearby > 0:
            ped_bonus = min(15, pedestrians_nearby * 8)
            score += ped_bonus
            reasons.append(f"{pedestrians_nearby} pedestrian(s) nearby +{ped_bonus}")

        if "Confirmed" in detection_status:
            score += 10
            reasons.append("confirmed model detection +10")

        score = max(0, min(100, int(score)))
        high_t = int(cfg["high_threshold"])
        med_t = int(cfg["medium_threshold"])

        if score >= high_t:
            severity = "High"
        elif score >= med_t:
            severity = "Medium"
        else:
            severity = "Low"

        reason_str = f"Score {score}/100 ({severity}: >= {high_t} High, >= {med_t} Medium) — " + "; ".join(reasons)
        return SeverityAssessment(severity=severity, score=score, reason=reason_str)

    def get_rules_summary(self) -> dict[str, Any]:
        cfg = self.db.get_severity_config()
        return {
            "config": cfg,
            "disclaimer": PRELIMINARY_DISCLAIMER,
        }
