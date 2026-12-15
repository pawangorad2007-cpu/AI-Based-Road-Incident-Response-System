"""SQLite persistence layer for incidents, number plates, video jobs, and severity rules."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class DatabaseManager:
    """Thread-safe SQLite helper managing schema initialization and CRUD queries."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.init_schema()

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, check_same_thread=False, timeout=30.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def init_schema(self) -> None:
        with self.connection() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS incidents (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    incident_uid TEXT UNIQUE NOT NULL,
                    incident_type TEXT NOT NULL,
                    category TEXT NOT NULL,
                    detection_status TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    source_name TEXT,
                    video_timestamp_sec REAL,
                    confidence REAL NOT NULL,
                    severity TEXT NOT NULL,
                    severity_score INTEGER NOT NULL,
                    severity_reason TEXT NOT NULL,
                    details TEXT,
                    evidence_image_path TEXT,
                    plate_text TEXT,
                    plate_confidence REAL,
                    plate_image_path TEXT,
                    acknowledged INTEGER NOT NULL DEFAULT 0,
                    acknowledged_at TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS number_plates (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    plate_uid TEXT UNIQUE NOT NULL,
                    plate_text TEXT NOT NULL,
                    confidence REAL NOT NULL,
                    recognized INTEGER NOT NULL,
                    source_type TEXT NOT NULL,
                    source_name TEXT,
                    crop_image_path TEXT,
                    preprocessed_image_path TEXT,
                    incident_id INTEGER,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE SET NULL
                );

                CREATE TABLE IF NOT EXISTS video_jobs (
                    job_id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL,
                    original_path TEXT NOT NULL,
                    processed_path TEXT,
                    status TEXT NOT NULL,
                    total_frames INTEGER DEFAULT 0,
                    processed_frames INTEGER DEFAULT 0,
                    fps REAL DEFAULT 0,
                    incidents_found INTEGER DEFAULT 0,
                    plates_found INTEGER DEFAULT 0,
                    error_message TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS severity_config (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    medium_threshold INTEGER NOT NULL DEFAULT 40,
                    high_threshold INTEGER NOT NULL DEFAULT 70,
                    accident_weight INTEGER NOT NULL DEFAULT 45,
                    fire_weight INTEGER NOT NULL DEFAULT 55,
                    flood_weight INTEGER NOT NULL DEFAULT 40,
                    sudden_movement_weight INTEGER NOT NULL DEFAULT 25,
                    multi_vehicle_bonus INTEGER NOT NULL DEFAULT 15,
                    high_confidence_bonus INTEGER NOT NULL DEFAULT 15,
                    updated_at TEXT NOT NULL
                );
                """
            )
            row = conn.execute("SELECT id FROM severity_config WHERE id = 1").fetchone()
            if row is None:
                conn.execute(
                    """
                    INSERT INTO severity_config (
                        id, medium_threshold, high_threshold,
                        accident_weight, fire_weight, flood_weight,
                        sudden_movement_weight, multi_vehicle_bonus,
                        high_confidence_bonus, updated_at
                    ) VALUES (1, 40, 70, 45, 55, 40, 25, 15, 15, ?)
                    """,
                    (utc_now_iso(),),
                )
            cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(incidents)").fetchall()
            }
            if "acknowledged" not in cols:
                conn.execute(
                    "ALTER TABLE incidents ADD COLUMN acknowledged INTEGER NOT NULL DEFAULT 0"
                )
            if "acknowledged_at" not in cols:
                conn.execute("ALTER TABLE incidents ADD COLUMN acknowledged_at TEXT")

    def _next_uid(self, conn: sqlite3.Connection, table: str, prefix: str) -> str:
        row = conn.execute(f"SELECT COALESCE(MAX(id), 0) + 1 AS nxt FROM {table}").fetchone()
        nxt = int(row["nxt"]) if row else 1
        date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
        return f"{prefix}-{date_part}-{nxt:04d}"

    def insert_incident(
        self,
        *,
        incident_type: str,
        category: str,
        detection_status: str,
        source_type: str,
        confidence: float,
        severity: str,
        severity_score: int,
        severity_reason: str,
        source_name: str | None = None,
        video_timestamp_sec: float | None = None,
        details: dict[str, Any] | str | None = None,
        evidence_image_path: str | None = None,
        plate_text: str | None = None,
        plate_confidence: float | None = None,
        plate_image_path: str | None = None,
    ) -> dict[str, Any]:
        details_str = json.dumps(details) if isinstance(details, dict) else details
        created_at = utc_now_iso()
        with self.connection() as conn:
            uid = self._next_uid(conn, "incidents", "INC")
            cur = conn.execute(
                """
                INSERT INTO incidents (
                    incident_uid, incident_type, category, detection_status,
                    source_type, source_name, video_timestamp_sec, confidence,
                    severity, severity_score, severity_reason, details,
                    evidence_image_path, plate_text, plate_confidence,
                    plate_image_path, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    incident_type,
                    category,
                    detection_status,
                    source_type,
                    source_name,
                    video_timestamp_sec,
                    round(float(confidence), 4),
                    severity,
                    int(severity_score),
                    severity_reason,
                    details_str,
                    evidence_image_path,
                    plate_text,
                    round(float(plate_confidence), 4) if plate_confidence is not None else None,
                    plate_image_path,
                    created_at,
                ),
            )
            row = conn.execute("SELECT * FROM incidents WHERE id = ?", (cur.lastrowid,)).fetchone()
            return self._serialize_incident(row)

    def insert_number_plate(
        self,
        *,
        plate_text: str,
        confidence: float,
        recognized: bool,
        source_type: str,
        source_name: str | None = None,
        crop_image_path: str | None = None,
        preprocessed_image_path: str | None = None,
        incident_id: int | None = None,
    ) -> dict[str, Any]:
        created_at = utc_now_iso()
        with self.connection() as conn:
            uid = self._next_uid(conn, "number_plates", "PLT")
            cur = conn.execute(
                """
                INSERT INTO number_plates (
                    plate_uid, plate_text, confidence, recognized,
                    source_type, source_name, crop_image_path,
                    preprocessed_image_path, incident_id, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    plate_text,
                    round(float(confidence), 4),
                    1 if recognized else 0,
                    source_type,
                    source_name,
                    crop_image_path,
                    preprocessed_image_path,
                    incident_id,
                    created_at,
                ),
            )
            row = conn.execute("SELECT * FROM number_plates WHERE id = ?", (cur.lastrowid,)).fetchone()
            return dict(row)

    def list_incidents(
        self,
        *,
        search: str | None = None,
        category: str | None = None,
        severity: str | None = None,
        source_type: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if category and category != "all":
            clauses.append("category = ?")
            params.append(category)
        if severity and severity != "all":
            clauses.append("severity = ?")
            params.append(severity)
        if source_type and source_type != "all":
            clauses.append("source_type = ?")
            params.append(source_type)
        if search:
            like = f"%{search.strip()}%"
            clauses.append(
                "(incident_uid LIKE ? OR incident_type LIKE ? OR COALESCE(plate_text, '') LIKE ? OR severity_reason LIKE ? OR COALESCE(source_name, '') LIKE ?)"
            )
            params.extend([like, like, like, like, like])

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM incidents {where_sql} ORDER BY id DESC LIMIT ? OFFSET ?"
        params.extend([limit, offset])

        with self.connection() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [self._serialize_incident(r) for r in rows]

    def delete_incident(self, incident_id: int) -> bool:
        with self.connection() as conn:
            cur = conn.execute("DELETE FROM incidents WHERE id = ?", (incident_id,))
            return cur.rowcount > 0

    def acknowledge_incident(self, incident_id: int) -> dict[str, Any] | None:
        now = utc_now_iso()
        with self.connection() as conn:
            cur = conn.execute(
                "UPDATE incidents SET acknowledged = 1, acknowledged_at = COALESCE(acknowledged_at, ?) WHERE id = ?",
                (now, incident_id),
            )
            if cur.rowcount == 0:
                return None
            row = conn.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,)).fetchone()
            return self._serialize_incident(row) if row else None

    def acknowledge_all_incidents(self) -> int:
        now = utc_now_iso()
        with self.connection() as conn:
            cur = conn.execute(
                "UPDATE incidents SET acknowledged = 1, acknowledged_at = COALESCE(acknowledged_at, ?) WHERE COALESCE(acknowledged, 0) = 0",
                (now,),
            )
            return int(cur.rowcount)

    def get_recent_alerts(self, *, unacknowledged_only: bool = False, limit: int = 25) -> list[dict[str, Any]]:
        where = "WHERE COALESCE(acknowledged, 0) = 0" if unacknowledged_only else ""
        with self.connection() as conn:
            rows = conn.execute(
                f"SELECT * FROM incidents {where} ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [self._serialize_incident(r) for r in rows]

    def list_number_plates(
        self, *, search: str | None = None, recognized_only: bool = False, limit: int = 100
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if recognized_only:
            clauses.append("recognized = 1")
        if search:
            like = f"%{search.strip()}%"
            clauses.append("(plate_uid LIKE ? OR plate_text LIKE ? OR COALESCE(source_name, '') LIKE ?)")
            params.extend([like, like, like])
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM number_plates {where_sql} ORDER BY id DESC LIMIT ?"
        params.append(limit)
        with self.connection() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [dict(r) for r in rows]

    def get_dashboard_stats(self) -> dict[str, Any]:
        with self.connection() as conn:
            total_incidents = conn.execute("SELECT COUNT(*) FROM incidents").fetchone()[0]
            accident_count = conn.execute(
                "SELECT COUNT(*) FROM incidents WHERE category = 'accident'"
            ).fetchone()[0]
            sudden_movement_count = conn.execute(
                "SELECT COUNT(*) FROM incidents WHERE category = 'sudden_movement'"
            ).fetchone()[0]
            fire_count = conn.execute(
                "SELECT COUNT(*) FROM incidents WHERE category = 'fire'"
            ).fetchone()[0]
            flood_count = conn.execute(
                "SELECT COUNT(*) FROM incidents WHERE category = 'flood'"
            ).fetchone()[0]
            active_alerts_count = conn.execute(
                "SELECT COUNT(*) FROM incidents WHERE COALESCE(acknowledged, 0) = 0"
            ).fetchone()[0]
            plates_total = conn.execute("SELECT COUNT(*) FROM number_plates").fetchone()[0]
            plates_recognized = conn.execute(
                "SELECT COUNT(*) FROM number_plates WHERE recognized = 1"
            ).fetchone()[0]

            sev_rows = conn.execute(
                "SELECT severity, COUNT(*) AS cnt FROM incidents GROUP BY severity"
            ).fetchall()
            sev_map = {"Low": 0, "Medium": 0, "High": 0}
            for row in sev_rows:
                sev_map[row["severity"]] = int(row["cnt"])

            cat_rows = conn.execute(
                "SELECT category, COUNT(*) AS cnt FROM incidents GROUP BY category"
            ).fetchall()
            cat_map = {"accident": 0, "sudden_movement": 0, "fire": 0, "flood": 0}
            for row in cat_rows:
                cat_map[row["category"]] = int(row["cnt"])

            timeline_rows = conn.execute(
                """
                SELECT substr(created_at, 1, 10) AS day,
                       COUNT(*) AS total,
                       SUM(CASE WHEN category IN ('accident', 'sudden_movement') THEN 1 ELSE 0 END) AS accidents,
                       SUM(CASE WHEN category = 'fire' THEN 1 ELSE 0 END) AS fire,
                       SUM(CASE WHEN category = 'flood' THEN 1 ELSE 0 END) AS flood
                FROM incidents
                GROUP BY substr(created_at, 1, 10)
                ORDER BY day ASC
                LIMIT 14
                """
            ).fetchall()

            recent_rows = conn.execute(
                "SELECT * FROM incidents ORDER BY id DESC LIMIT 10"
            ).fetchall()
            active_alert_rows = conn.execute(
                "SELECT * FROM incidents WHERE COALESCE(acknowledged, 0) = 0 ORDER BY id DESC LIMIT 20"
            ).fetchall()
            recent_alert_rows = conn.execute(
                "SELECT * FROM incidents ORDER BY id DESC LIMIT 20"
            ).fetchall()

            return {
                "total_incidents": int(total_incidents),
                "accident_detections": int(accident_count),
                "sudden_movement_detections": int(sudden_movement_count),
                "fire_detections": int(fire_count),
                "flood_detections": int(flood_count),
                "active_alerts_count": int(active_alerts_count),
                "number_plates_total": int(plates_total),
                "number_plates_recognized": int(plates_recognized),
                "severity_distribution": [
                    {"name": "Low", "value": sev_map["Low"]},
                    {"name": "Medium", "value": sev_map["Medium"]},
                    {"name": "High", "value": sev_map["High"]},
                ],
                "category_distribution": [
                    {"name": "Accident", "key": "accident", "count": cat_map["accident"]},
                    {"name": "Sudden Movement", "key": "sudden_movement", "count": cat_map["sudden_movement"]},
                    {"name": "Fire & Smoke", "key": "fire", "count": cat_map["fire"]},
                    {"name": "Flooding", "key": "flood", "count": cat_map["flood"]},
                ],
                "timeline": [dict(r) for r in timeline_rows],
                "recent_incidents": [self._serialize_incident(r) for r in recent_rows],
                "active_alerts": [self._serialize_incident(r) for r in active_alert_rows],
                "recent_alerts": [self._serialize_incident(r) for r in recent_alert_rows],
            }

    def get_severity_config(self) -> dict[str, Any]:
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM severity_config WHERE id = 1").fetchone()
            return dict(row)

    def update_severity_config(self, updates: dict[str, Any]) -> dict[str, Any]:
        allowed = {
            "medium_threshold",
            "high_threshold",
            "accident_weight",
            "fire_weight",
            "flood_weight",
            "sudden_movement_weight",
            "multi_vehicle_bonus",
            "high_confidence_bonus",
        }
        filtered = {k: int(v) for k, v in updates.items() if k in allowed and v is not None}
        if not filtered:
            return self.get_severity_config()
        filtered["updated_at"] = utc_now_iso()
        set_clause = ", ".join(f"{k} = ?" for k in filtered.keys())
        values = list(filtered.values())
        with self.connection() as conn:
            conn.execute(f"UPDATE severity_config SET {set_clause} WHERE id = 1", values)
            row = conn.execute("SELECT * FROM severity_config WHERE id = 1").fetchone()
            return dict(row)

    def upsert_video_job(
        self,
        *,
        job_id: str,
        filename: str,
        original_path: str,
        status: str,
        processed_path: str | None = None,
        total_frames: int = 0,
        processed_frames: int = 0,
        fps: float = 0.0,
        incidents_found: int = 0,
        plates_found: int = 0,
        error_message: str | None = None,
    ) -> dict[str, Any]:
        now = utc_now_iso()
        with self.connection() as conn:
            existing = conn.execute("SELECT job_id FROM video_jobs WHERE job_id = ?", (job_id,)).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO video_jobs (
                        job_id, filename, original_path, processed_path, status,
                        total_frames, processed_frames, fps, incidents_found,
                        plates_found, error_message, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        job_id,
                        filename,
                        original_path,
                        processed_path,
                        status,
                        total_frames,
                        processed_frames,
                        fps,
                        incidents_found,
                        plates_found,
                        error_message,
                        now,
                        now,
                    ),
                )
            else:
                conn.execute(
                    """
                    UPDATE video_jobs SET
                        processed_path = COALESCE(?, processed_path),
                        status = ?,
                        total_frames = ?,
                        processed_frames = ?,
                        fps = ?,
                        incidents_found = ?,
                        plates_found = ?,
                        error_message = ?,
                        updated_at = ?
                    WHERE job_id = ?
                    """,
                    (
                        processed_path,
                        status,
                        total_frames,
                        processed_frames,
                        fps,
                        incidents_found,
                        plates_found,
                        error_message,
                        now,
                        job_id,
                    ),
                )
            row = conn.execute("SELECT * FROM video_jobs WHERE job_id = ?", (job_id,)).fetchone()
            return dict(row)

    def get_video_job(self, job_id: str) -> dict[str, Any] | None:
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM video_jobs WHERE job_id = ?", (job_id,)).fetchone()
            return dict(row) if row else None

    def list_video_jobs(self, limit: int = 20) -> list[dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute("SELECT * FROM video_jobs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
            return [dict(r) for r in rows]

    @staticmethod
    def _serialize_incident(row: sqlite3.Row) -> dict[str, Any]:
        data = dict(row)
        data["acknowledged"] = bool(data.get("acknowledged", 0))
        data["evidence_image_url"] = data.get("evidence_image_path")
        raw_details = data.get("details")
        if raw_details:
            try:
                data["details"] = json.loads(raw_details)
            except json.JSONDecodeError:
                pass
        return data
