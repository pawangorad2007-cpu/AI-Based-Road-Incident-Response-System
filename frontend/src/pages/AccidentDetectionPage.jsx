import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertOctagon, CheckCircle2, FileVideo, Loader2, Save, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { api, resolveAssetUrl } from "../api/client";
import {
  DetectionStatusBadge,
  ErrorBanner,
  InfoBanner,
  LoadingState,
  PreliminaryDisclaimerBanner,
  SeverityBadge,
} from "../components/StatusBadges";
import { useAlerts } from "../context/AlertContext";

export default function AccidentDetectionPage() {
  const [config, setConfig] = useState(null);
  const [models, setModels] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [error, setError] = useState("");
  const { lastEventTick } = useAlerts();

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [cfg, incRes, modelStatus] = await Promise.all([
        api.getAccidentConfig(),
        api.listIncidents({ limit: 50 }),
        api.getModelsStatus(),
      ]);
      setConfig(cfg);
      setModels(modelStatus);
      const motionOrAcc = (incRes.incidents || []).filter(
        (i) => i.category === "accident" || i.category === "sudden_movement"
      );
      setIncidents(motionOrAcc);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [lastEventTick]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setSavedMsg("");
    setError("");
    try {
      const updated = await api.updateAccidentConfig(config);
      setConfig(updated);
      setSavedMsg("Multi-frame accident & motion thresholds updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !config) return <LoadingState label="Loading accident & sudden movement module..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Accident & Sudden Movement Detection</h2>
          <p className="text-sm text-slate-400">
            Multi-frame vehicle tracking, abrupt velocity anomaly detection, and overlap verification (Objective 1).
          </p>
        </div>
        <Link to="/video-analysis" className="btn-primary text-xs sm:text-sm">
          <FileVideo className="h-4 w-4" /> Test on Road Video
        </Link>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />
      <div className="panel flex items-start gap-3 border-amber-500/20 p-4">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-100">
            {models?.accident_heuristic?.loaded ? "Motion-based collision analysis is active" : "Collision analysis is unavailable"}
          </p>
          <p className="text-xs leading-relaxed text-slate-400">
            The trained accident YOLO model is {models?.custom_classifiers?.find((m) => m.category === "accident")?.loaded ? "loaded" : "not installed"}. Current possible-accident alerts come from vehicle overlap and motion over several frames; this heuristic can miss single-vehicle crashes, brief collisions, or events where tracking is lost. It does not output a calibrated crash probability.
          </p>
        </div>
      </div>
      <InfoBanner
        title="False-Positive Prevention Logic"
        message="Normal vehicle bounding-box overlaps (e.g., perspective lane passing) are NOT classified as accidents. Events require multi-frame verification combining IoU overlap with sudden deceleration or sharp trajectory shifts, and uncertain heuristic events are explicitly labeled as Possible Accident (Motion + Overlap)."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Heuristic Config */}
        {config && (
          <form onSubmit={handleSaveConfig} className="panel space-y-4 p-5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-blue-400" />
              <h3 className="text-base font-semibold text-white">Verification Parameters</h3>
            </div>

            <div className="space-y-3 text-sm">
              <label className="block">
                <span className="text-xs font-medium text-slate-300">
                  Minimum Consecutive Confirm Frames (2–15)
                </span>
                <input
                  type="number"
                  min={2}
                  max={15}
                  value={config.min_confirm_frames}
                  onChange={(e) =>
                    setConfig({ ...config, min_confirm_frames: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  Frames an anomalous overlap must persist before triggering a possible accident.
                </span>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-300">
                  IoU Overlap Threshold (0.02–0.80)
                </span>
                <input
                  type="number"
                  step="0.02"
                  min={0.02}
                  max={0.8}
                  value={config.iou_overlap_threshold}
                  onChange={(e) =>
                    setConfig({ ...config, iou_overlap_threshold: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-300">
                  Sudden Speed Surge Multiplier (1.2–8.0)
                </span>
                <input
                  type="number"
                  step="0.1"
                  min={1.2}
                  max={8.0}
                  value={config.sudden_velocity_ratio}
                  onChange={(e) =>
                    setConfig({ ...config, sudden_velocity_ratio: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-300">
                  Direction Shift Threshold (Degrees, 25–170)
                </span>
                <input
                  type="number"
                  step="5"
                  min={25}
                  max={170}
                  value={config.direction_angle_threshold ?? 65}
                  onChange={(e) =>
                    setConfig({ ...config, direction_angle_threshold: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-300">
                  Sudden Movement Confirm Frames (2–10)
                </span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={config.sudden_confirm_frames ?? 2}
                  onChange={(e) =>
                    setConfig({ ...config, sudden_confirm_frames: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
                />
              </label>
            </div>

            {savedMsg && (
              <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> {savedMsg}
              </p>
            )}

            <button type="submit" disabled={saving} className="btn-primary w-full">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Verification Thresholds
            </button>
          </form>
        )}

        {/* Detected Events */}
        <div className="panel p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">
              Recorded Accident & Sudden Movement Events
            </h3>
            <span className="text-xs text-slate-400">{incidents.length} record(s)</span>
          </div>

          {incidents.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-500">
              <AlertOctagon className="mx-auto mb-2 h-8 w-8 text-slate-600" />
              No accident or sudden movement records saved yet. Run Video Analysis or Live Monitoring to test multi-frame detection.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {incidents.map((inc) => {
                const metrics = inc.details?.metrics || {};
                const vehicleLabel =
                  metrics.vehicle_id ||
                  (Array.isArray(metrics.vehicle_ids) ? metrics.vehicle_ids.join(", ") : null);
                return (
                  <div
                    key={inc.id}
                    className="panel-subtle flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-blue-400">{inc.incident_uid}</span>
                        <span className="text-sm font-semibold text-white">{inc.incident_type}</span>
                        <SeverityBadge severity={inc.severity} />
                        <DetectionStatusBadge status={inc.detection_status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                        {vehicleLabel && (
                          <span className="rounded bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 font-mono text-blue-200">
                            Vehicle ID: {vehicleLabel}
                          </span>
                        )}
                        {metrics.movement_event && (
                          <span className="rounded bg-orange-500/15 border border-orange-500/30 px-2 py-0.5 text-orange-200">
                            Event: {metrics.movement_event}
                          </span>
                        )}
                        {metrics.confirm_frames && (
                          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-slate-300">
                            Verified: {metrics.confirm_frames} frames
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300">
                        {inc.details?.analysis_reason || inc.severity_reason}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {inc.details?.metrics?.confidence_basis
                          ? `Vehicle detector score: ${(inc.confidence * 100).toFixed(1)}%`
                          : `Confidence: ${(inc.confidence * 100).toFixed(1)}%`} | Source: {inc.source_name || inc.source_type}
                        {inc.video_timestamp_sec !== null && inc.video_timestamp_sec !== undefined
                          ? ` (@${inc.video_timestamp_sec}s)`
                          : ""}{" "}
                        | {inc.created_at}
                      </p>
                    </div>
                    {inc.evidence_image_path && (
                      <img
                        src={resolveAssetUrl(inc.evidence_image_path)}
                        alt={inc.incident_type}
                        className="h-20 w-32 shrink-0 rounded-lg border border-slate-700 object-cover"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <PreliminaryDisclaimerBanner compact />
    </div>
  );
}
