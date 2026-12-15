"""Multi-frame vehicle tracking, sudden movement, and collision-heuristic analyzer."""

from __future__ import annotations

import math
import threading
import time
from collections import defaultdict, deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from backend.app.services.object_detector import DetectedObject


@dataclass
class VehicleTrack:
    track_id: int
    label: str
    bbox: tuple[int, int, int, int]
    detection_confidence: float
    last_ts: float
    centroids: deque[tuple[float, float]] = field(default_factory=lambda: deque(maxlen=18))
    speeds_bl_s: deque[float] = field(default_factory=lambda: deque(maxlen=18))
    disp_norm_hist: deque[float] = field(default_factory=lambda: deque(maxlen=18))
    disp_px_hist: deque[float] = field(default_factory=lambda: deque(maxlen=18))
    velocities: deque[tuple[float, float]] = field(default_factory=lambda: deque(maxlen=18))
    pre_stop_baseline_bl_s: float = 0.0
    pre_stop_frames_left: int = 0
    missed_frames: int = 0


@dataclass
class MotionAnalysisEvent:
    incident_type: str
    category: str  # "accident" | "sudden_movement"
    detection_status: str
    confidence: float
    reason: str
    involved_bboxes: list[tuple[int, int, int, int]]
    metrics: dict[str, Any]


class SessionTrackerState:
    def __init__(self) -> None:
        self.next_track_id: int = 1
        self.tracks: dict[int, VehicleTrack] = {}
        self.pair_confirm_counts: dict[tuple[int, int], int] = defaultdict(int)
        self.pair_pre_speeds: dict[tuple[int, int], tuple[float, float]] = {}
        self.sudden_confirm_counts: dict[int, int] = defaultdict(int)
        self.last_updated: float = time.time()


class AccidentAndMovementAnalyzer:
    """
    Analyzes sequential frames to detect:
      1. Sudden vehicle movement (abrupt deceleration, speed surge, sharp direction shift).
      2. Possible collisions using multi-frame overlap + motion anomaly verification.

    Explicitly avoids classifying stationary overlapping vehicles or normal smooth
    passing traffic as accidents or sudden movements. Collision confirmation accepts
    near-contact as well as overlap because detector boxes often stop just short of
    touching at the moment of impact.
    """

    def __init__(
        self,
        min_confirm_frames: int = 3,
        iou_overlap_threshold: float = 0.12,
        sudden_velocity_ratio: float = 2.3,
        direction_angle_threshold: float = 65.0,
        sudden_confirm_frames: int = 2,
    ) -> None:
        self.min_confirm_frames = min_confirm_frames
        self.iou_overlap_threshold = iou_overlap_threshold
        self.sudden_velocity_ratio = sudden_velocity_ratio
        self.direction_angle_threshold = direction_angle_threshold
        self.sudden_confirm_frames = sudden_confirm_frames
        self._sessions: dict[str, SessionTrackerState] = {}
        self._lock = threading.Lock()

    def get_config(self) -> dict[str, Any]:
        return {
            "min_confirm_frames": self.min_confirm_frames,
            "iou_overlap_threshold": self.iou_overlap_threshold,
            "sudden_velocity_ratio": self.sudden_velocity_ratio,
            "direction_angle_threshold": self.direction_angle_threshold,
            "sudden_confirm_frames": self.sudden_confirm_frames,
        }

    def update_config(
        self,
        *,
        min_confirm_frames: int,
        iou_overlap_threshold: float,
        sudden_velocity_ratio: float,
        direction_angle_threshold: float | None = None,
        sudden_confirm_frames: int | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            self.min_confirm_frames = min_confirm_frames
            self.iou_overlap_threshold = iou_overlap_threshold
            self.sudden_velocity_ratio = sudden_velocity_ratio
            if direction_angle_threshold is not None:
                self.direction_angle_threshold = direction_angle_threshold
            if sudden_confirm_frames is not None:
                self.sudden_confirm_frames = sudden_confirm_frames
        return self.get_config()

    def reset_session(self, session_id: str) -> None:
        with self._lock:
            self._sessions.pop(session_id, None)

    def analyze_frame(
        self,
        session_id: str,
        detections: list[DetectedObject],
        timestamp_sec: float | None = None,
    ) -> tuple[list[MotionAnalysisEvent], dict[str, Any]]:
        vehicles = [d for d in detections if d.category == "vehicle"]
        frame_ts = timestamp_sec if timestamp_sec is not None else time.monotonic()
        event_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")

        with self._lock:
            state = self._sessions.get(session_id)
            if state is None:
                state = SessionTrackerState()
                self._sessions[session_id] = state
            state.last_updated = time.time()
            self._prune_old_sessions_locked()

            matched_ids = self._update_tracks(state, vehicles, frame_ts)
            events: list[MotionAnalysisEvent] = []
            max_speed_bl_s = 0.0
            sudden_tracks: dict[int, dict[str, Any]] = {}

            # 1. Per-vehicle sudden movement analysis
            for tid in matched_ids:
                trk = state.tracks[tid]
                if len(trk.speeds_bl_s) < 3:
                    continue

                curr_speed = trk.speeds_bl_s[-1]
                curr_disp_norm = trk.disp_norm_hist[-1]
                curr_disp_px = trk.disp_px_hist[-1]
                max_speed_bl_s = max(max_speed_bl_s, curr_speed)

                hist_speeds = list(trk.speeds_bl_s)[:-1]
                avg_hist = sum(hist_speeds) / len(hist_speeds)
                hist_disp_px = list(trk.disp_px_hist)[:-1]
                avg_hist_px = sum(hist_disp_px) / len(hist_disp_px)

                # Maintain sticky pre-stop baseline so an abrupt stop stays verifiable over consecutive frames
                if avg_hist >= 0.40 and avg_hist_px >= 6.0 and curr_speed <= max(0.10, avg_hist * 0.25):
                    if trk.pre_stop_frames_left <= 0:
                        trk.pre_stop_baseline_bl_s = avg_hist
                        trk.pre_stop_frames_left = max(self.sudden_confirm_frames + 1, 3)

                effective_baseline = avg_hist
                hard_stop = False
                if trk.pre_stop_frames_left > 0 and curr_speed <= max(0.12, trk.pre_stop_baseline_bl_s * 0.28):
                    hard_stop = True
                    effective_baseline = trk.pre_stop_baseline_bl_s
                    trk.pre_stop_frames_left -= 1
                else:
                    trk.pre_stop_frames_left = 0
                    trk.pre_stop_baseline_bl_s = 0.0

                spike = (
                    avg_hist >= 0.10
                    and avg_hist_px >= 4.0
                    and curr_speed >= avg_hist * self.sudden_velocity_ratio
                    and curr_disp_norm >= 0.12
                    and curr_disp_px >= 10.0
                )

                angle_deg = self._direction_change_degrees(trk)
                ref_size = self._ref_size(trk.bbox)
                min_move_px = max(12.0, 0.10 * ref_size)
                angle_shift = (
                    angle_deg is not None
                    and angle_deg >= self.direction_angle_threshold
                    and curr_disp_px >= min_move_px
                    and len(trk.disp_px_hist) >= 3
                    and trk.disp_px_hist[-3] >= min_move_px
                )

                movement_event = None
                anomaly_reason = None
                if hard_stop:
                    movement_event = "Abrupt Deceleration / Hard Stop"
                    drop_pct = (1.0 - curr_speed / max(effective_baseline, 1e-4)) * 100.0
                    anomaly_reason = (
                        f"abrupt deceleration ({effective_baseline:.2f} -> {curr_speed:.2f} body-len/s, "
                        f"-{max(0.0, drop_pct):.0f}%)"
                    )
                elif spike:
                    movement_event = "Sudden Speed Surge"
                    ratio = curr_speed / max(avg_hist, 1e-4)
                    anomaly_reason = (
                        f"sudden speed surge ({avg_hist:.2f} -> {curr_speed:.2f} body-len/s, {ratio:.1f}x baseline)"
                    )
                elif angle_shift and angle_deg is not None:
                    movement_event = "Sharp Trajectory Shift"
                    anomaly_reason = f"sharp trajectory shift ({angle_deg:.0f}° direction change at {curr_speed:.2f} body-len/s)"

                if anomaly_reason and movement_event:
                    state.sudden_confirm_counts[tid] += 1
                    sudden_tracks[tid] = {
                        "movement_event": movement_event,
                        "reason": anomaly_reason,
                        "baseline_speed": round(effective_baseline, 3),
                        "current_speed": round(curr_speed, 3),
                        "angle_deg": round(angle_deg, 1) if angle_deg is not None else None,
                    }
                else:
                    state.sudden_confirm_counts[tid] = max(0, state.sudden_confirm_counts[tid] - 1)

            # 2. Pairwise vehicle overlaps + collision motion signatures
            active_pairs: set[tuple[int, int]] = set()
            collision_track_ids: set[int] = set()
            sorted_ids = sorted(matched_ids)

            for i in range(len(sorted_ids)):
                for j in range(i + 1, len(sorted_ids)):
                    id_a, id_b = sorted_ids[i], sorted_ids[j]
                    trk_a, trk_b = state.tracks[id_a], state.tracks[id_b]
                    iou = self._bbox_iou(trk_a.bbox, trk_b.bbox)
                    gap_ratio = self._bbox_gap_ratio(trk_a.bbox, trk_b.bbox)
                    near_contact = iou == 0.0 and gap_ratio <= 0.12
                    boxes_overlap = iou > 0.0
                    collision_contact = iou >= self.iou_overlap_threshold or boxes_overlap or near_contact
                    pair_key = (id_a, id_b)
                    active_pairs.add(pair_key)

                    if collision_contact and pair_key not in state.pair_pre_speeds:
                        state.pair_pre_speeds[pair_key] = (
                            self._baseline_speed(trk_a),
                            self._baseline_speed(trk_b),
                        )

                    pre_a, pre_b = state.pair_pre_speeds.get(pair_key, (0.0, 0.0))
                    max_prior_motion = max(pre_a, pre_b, self._baseline_speed(trk_a), self._baseline_speed(trk_b))

                    motion_anomaly_present = (id_a in sudden_tracks) or (id_b in sudden_tracks)
                    impact_slowdown = self._has_impact_slowdown(trk_a) or self._has_impact_slowdown(trk_b)
                    # Require meaningful prior motion so parked/stationary overlapping boxes never trigger false accidents
                    has_prior_motion = max_prior_motion >= 0.22

                    if collision_contact and has_prior_motion and (motion_anomaly_present or impact_slowdown):
                        state.pair_confirm_counts[pair_key] += 1
                    else:
                        state.pair_confirm_counts[pair_key] = max(0, state.pair_confirm_counts[pair_key] - 1)
                        if not collision_contact:
                            state.pair_pre_speeds.pop(pair_key, None)

                    confirm_frames = state.pair_confirm_counts[pair_key]
                    if confirm_frames >= self.min_confirm_frames:
                        collision_track_ids.update([id_a, id_b])
                        contact_description = f"overlap IoU {iou:.2f}" if boxes_overlap else f"vehicle boxes within {gap_ratio:.2f} body lengths"
                        reason_parts = [contact_description, f"verified over {confirm_frames} frames"]
                        if id_a in sudden_tracks:
                            reason_parts.append(f"{trk_a.label} #{id_a}: {sudden_tracks[id_a]['reason']}")
                        if id_b in sudden_tracks:
                            reason_parts.append(f"{trk_b.label} #{id_b}: {sudden_tracks[id_b]['reason']}")
                        if id_a not in sudden_tracks and id_b not in sudden_tracks and impact_slowdown:
                            reason_parts.append("impact deceleration detected during overlap")

                        # This is the weaker of the two actual YOLO vehicle scores.
                        # Motion confirmation is heuristic evidence, not a calibrated
                        # probability, so do not manufacture an incident confidence.
                        conf = min(trk_a.detection_confidence, trk_b.detection_confidence)
                        events.append(
                            MotionAnalysisEvent(
                                incident_type="Possible Accident (Motion + Overlap)",
                                category="accident",
                                detection_status="Possible (Motion Heuristic)",
                                confidence=round(conf, 4),
                                reason="; ".join(reason_parts),
                                involved_bboxes=[trk_a.bbox, trk_b.bbox],
                                metrics={
                                    "iou": round(iou, 3),
                                    "box_gap_ratio": round(gap_ratio, 3),
                                    "contact_basis": "overlap" if boxes_overlap else "near_contact",
                                    "confirm_frames": confirm_frames,
                                    "track_ids": [id_a, id_b],
                                    "vehicle_ids": [f"#{id_a}", f"#{id_b}"],
                                    "labels": [trk_a.label, trk_b.label],
                                    "detected_at": event_iso,
                                    "video_timestamp_sec": timestamp_sec,
                                    "confidence_basis": "minimum involved vehicle detector confidence",
                                },
                            )
                        )

            for key in list(state.pair_confirm_counts.keys()):
                if key not in active_pairs:
                    state.pair_confirm_counts[key] = max(0, state.pair_confirm_counts[key] - 1)
                    if state.pair_confirm_counts[key] == 0:
                        del state.pair_confirm_counts[key]
                        state.pair_pre_speeds.pop(key, None)

            # 3. Emit standalone Sudden Movement events for verified tracks
            req_sudden = max(2, self.sudden_confirm_frames)
            for tid, info in sudden_tracks.items():
                if tid in collision_track_ids:
                    continue
                confirm_cnt = state.sudden_confirm_counts[tid]
                if confirm_cnt >= req_sudden:
                    trk = state.tracks[tid]
                    # Report the detector's score for the tracked vehicle rather than
                    # presenting a hand-built heuristic value as model confidence.
                    conf = trk.detection_confidence
                    cx, cy = trk.centroids[-1]
                    events.append(
                        MotionAnalysisEvent(
                            incident_type=f"Sudden Movement — {info['movement_event']}",
                            category="sudden_movement",
                            detection_status="Possible (Motion Heuristic)",
                            confidence=round(conf, 4),
                            reason=f"{trk.label} #{tid}: {info['reason']} (confirmed {confirm_cnt} frames)",
                            involved_bboxes=[trk.bbox],
                            metrics={
                                "track_id": tid,
                                "vehicle_id": f"{trk.label.title()} #{tid}",
                                "label": trk.label,
                                "movement_event": info["movement_event"],
                                "baseline_speed_bl_s": info["baseline_speed"],
                                "current_speed_bl_s": info["current_speed"],
                                "direction_change_deg": info["angle_deg"],
                                "position_centroid": [round(cx, 1), round(cy, 1)],
                                "bbox": list(trk.bbox),
                                "confirm_frames": confirm_cnt,
                                "detected_at": event_iso,
                                "video_timestamp_sec": timestamp_sec,
                                "confidence_basis": "tracked vehicle detector confidence",
                            },
                        )
                    )

            tracked_list = []
            for tid in matched_ids:
                t = state.tracks[tid]
                tracked_list.append(
                    {
                        "track_id": tid,
                        "label": t.label,
                        "bbox": list(t.bbox),
                        "speed_bl_s": round(t.speeds_bl_s[-1], 3) if t.speeds_bl_s else 0.0,
                        "has_anomaly": tid in sudden_tracks,
                    }
                )

            summary = {
                "tracked_vehicles": len(matched_ids),
                "max_normalized_speed": round(max_speed_bl_s, 3),
                "active_motion_anomalies": len(sudden_tracks),
                "tracks": tracked_list,
            }
            return events, summary

    def _update_tracks(
        self, state: SessionTrackerState, vehicles: list[DetectedObject], frame_ts: float
    ) -> list[int]:
        unmatched_tracks = set(state.tracks.keys())
        unmatched_dets = set(range(len(vehicles)))
        matched_pairs: list[tuple[int, int]] = []

        # Score all (track_id, det_idx) pairs using velocity-predicted centroid + IoU
        # and assign globally best pairs first to prevent ID swaps when vehicles pass each other.
        candidate_pairs: list[tuple[float, int, int]] = []
        for tid in unmatched_tracks:
            trk = state.tracks[tid]
            pcx, pcy = trk.centroids[-1]
            # Constant-velocity prediction using recent displacement
            if trk.velocities:
                recent_v = list(trk.velocities)[-3:]
                pvx = sum(v[0] for v in recent_v) / len(recent_v)
                pvy = sum(v[1] for v in recent_v) / len(recent_v)
            else:
                pvx, pvy = 0.0, 0.0
            pred_cx, pred_cy = pcx + pvx, pcy + pvy

            for d_idx in unmatched_dets:
                det = vehicles[d_idx]
                cx, cy = self._centroid(det.bbox)
                ref = max(self._ref_size(det.bbox), self._ref_size(trk.bbox))
                iou = self._bbox_iou(trk.bbox, det.bbox)
                dist_curr = math.hypot(cx - pcx, cy - pcy) / ref
                dist_pred = math.hypot(cx - pred_cx, cy - pred_cy) / ref
                if iou > 0.12 or dist_curr < 1.5 or dist_pred < 1.2:
                    label_bonus = 0.25 if trk.label == det.label else 0.0
                    score = iou * 2.0 + max(0.0, 1.5 - dist_pred) * 1.4 + max(0.0, 1.5 - dist_curr) * 0.4 + label_bonus
                    candidate_pairs.append((score, tid, d_idx))

        candidate_pairs.sort(key=lambda item: item[0], reverse=True)
        matched_ids: list[int] = []

        for _score, tid, d_idx in candidate_pairs:
            if tid not in unmatched_tracks or d_idx not in unmatched_dets:
                continue
            unmatched_tracks.remove(tid)
            unmatched_dets.remove(d_idx)
            matched_pairs.append((tid, d_idx))

        for tid, d_idx in matched_pairs:
            det = vehicles[d_idx]
            cx, cy = self._centroid(det.bbox)
            trk = state.tracks[tid]
            pcx, pcy = trk.centroids[-1]
            dx, dy = cx - pcx, cy - pcy
            dist_px = math.hypot(dx, dy)
            dt = max(0.03, min(2.0, frame_ts - trk.last_ts)) if frame_ts > trk.last_ts else 0.25
            trk_ref = max(self._ref_size(det.bbox), self._ref_size(trk.bbox))
            disp_norm = dist_px / trk_ref
            speed_bl_s = disp_norm / dt

            trk.bbox = det.bbox
            trk.label = det.label
            trk.detection_confidence = det.confidence
            trk.last_ts = frame_ts
            trk.centroids.append((cx, cy))
            trk.velocities.append((dx, dy))
            trk.disp_px_hist.append(dist_px)
            trk.disp_norm_hist.append(disp_norm)
            trk.speeds_bl_s.append(speed_bl_s)
            trk.missed_frames = 0
            matched_ids.append(tid)

        for d_idx in sorted(unmatched_dets):
            det = vehicles[d_idx]
            cx, cy = self._centroid(det.bbox)
            tid = state.next_track_id
            state.next_track_id += 1
            trk = VehicleTrack(
                track_id=tid,
                label=det.label,
                bbox=det.bbox,
                detection_confidence=det.confidence,
                last_ts=frame_ts,
            )
            trk.centroids.append((cx, cy))
            state.tracks[tid] = trk
            matched_ids.append(tid)

        for tid in list(unmatched_tracks):
            state.tracks[tid].missed_frames += 1
            if state.tracks[tid].missed_frames > 10:
                del state.tracks[tid]
                state.sudden_confirm_counts.pop(tid, None)

        return matched_ids

    @staticmethod
    def _baseline_speed(trk: VehicleTrack) -> float:
        if not trk.speeds_bl_s:
            return 0.0
        vals = list(trk.speeds_bl_s)
        if len(vals) <= 2:
            return sum(vals) / len(vals)
        return sum(vals[:-2]) / len(vals[:-2])

    @staticmethod
    def _has_impact_slowdown(trk: VehicleTrack) -> bool:
        if len(trk.speeds_bl_s) < 4:
            return False
        prev_vals = list(trk.speeds_bl_s)[:-2]
        prev_avg = sum(prev_vals) / max(1, len(prev_vals))
        recent = (trk.speeds_bl_s[-1] + trk.speeds_bl_s[-2]) / 2.0
        return prev_avg >= 0.35 and recent <= prev_avg * 0.42

    @staticmethod
    def _direction_change_degrees(trk: VehicleTrack) -> float | None:
        if len(trk.velocities) < 3:
            return None
        vx1, vy1 = trk.velocities[-3]
        vx2, vy2 = trk.velocities[-1]
        mag1 = math.hypot(vx1, vy1)
        mag2 = math.hypot(vx2, vy2)
        if mag1 < 6.0 or mag2 < 6.0:
            return None
        cos_theta = max(-1.0, min(1.0, (vx1 * vx2 + vy1 * vy2) / (mag1 * mag2)))
        return math.degrees(math.acos(cos_theta))

    @staticmethod
    def _ref_size(bbox: tuple[int, int, int, int]) -> float:
        bw = max(20.0, float(bbox[2] - bbox[0]))
        bh = max(20.0, float(bbox[3] - bbox[1]))
        return max(30.0, math.sqrt(bw * bh))

    @staticmethod
    def _centroid(bbox: tuple[int, int, int, int]) -> tuple[float, float]:
        return ((bbox[0] + bbox[2]) / 2.0, (bbox[1] + bbox[3]) / 2.0)

    @staticmethod
    def _bbox_iou(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> float:
        x1 = max(a[0], b[0])
        y1 = max(a[1], b[1])
        x2 = min(a[2], b[2])
        y2 = min(a[3], b[3])
        inter = max(0, x2 - x1) * max(0, y2 - y1)
        if inter == 0:
            return 0.0
        area_a = max(1, (a[2] - a[0]) * (a[3] - a[1]))
        area_b = max(1, (b[2] - b[0]) * (b[3] - b[1]))
        return inter / float(area_a + area_b - inter)

    @classmethod
    def _bbox_gap_ratio(cls, a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> float:
        """Shortest normalized edge-to-edge gap (0 for intersecting boxes)."""
        dx = max(a[0] - b[2], b[0] - a[2], 0)
        dy = max(a[1] - b[3], b[1] - a[3], 0)
        scale = max(cls._ref_size(a), cls._ref_size(b))
        return math.hypot(dx, dy) / scale

    def _prune_old_sessions_locked(self) -> None:
        cutoff = time.time() - 1800.0
        for sid in [k for k, v in self._sessions.items() if v.last_updated < cutoff]:
            del self._sessions[sid]
