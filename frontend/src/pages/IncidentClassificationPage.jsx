import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Flame,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Upload,
  Wrench,
} from "lucide-react";
import { api, resolveAssetUrl } from "../api/client";
import {
  DetectionStatusBadge,
  ErrorBanner,
  LoadingState,
  PreliminaryDisclaimerBanner,
  SeverityBadge,
} from "../components/StatusBadges";

export default function IncidentClassificationPage() {
  const [modelsStatus, setModelsStatus] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [error, setError] = useState("");

  const loadAll = async () => {
    setLoading(true);
    setError("");
    try {
      const [mStatus, incRes] = await Promise.all([
        api.getModelsStatus(),
        api.listIncidents({ limit: 40 }),
      ]);
      setModelsStatus(mStatus);
      setIncidents(incRes.incidents || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleReloadModels = async () => {
    setReloading(true);
    setError("");
    try {
      const res = await api.reloadModels();
      setModelsStatus(res.status);
    } catch (err) {
      setError(err.message);
    } finally {
      setReloading(false);
    }
  };

  const handleClassifyImage = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError("Please select an image file to test incident classification.");
      return;
    }
    setTesting(true);
    setError("");
    try {
      const res = await api.classifyImage(selectedFile, { saveToDb: true, runOcr: true });
      setTestResult(res);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setTesting(false);
    }
  };

  if (loading && !modelsStatus) return <LoadingState label="Checking AI classification model availability..." />;

  const iconForCategory = (cat) => {
    if (cat === "fire") return Flame;
    if (cat === "flood") return Droplets;
    return ShieldAlert;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Incident Classification (Objective 2)</h2>
          <p className="text-sm text-slate-400">
            Supports Road Accidents, Fire & Smoke, and Flooding / Water Accumulation with honest model readiness reporting.
          </p>
        </div>
        <button type="button" onClick={handleReloadModels} disabled={reloading} className="btn-secondary text-xs sm:text-sm">
          <RefreshCw className={`h-4 w-4 ${reloading ? "animate-spin" : ""}`} />
          Reload Custom Models
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />

      {/* Category Model Slots */}
      {modelsStatus && (
        <div className="grid gap-4 md:grid-cols-3">
          {modelsStatus.custom_classifiers.map((slot) => {
            const Icon = iconForCategory(slot.category);
            return (
              <div key={slot.id} className="panel flex flex-col justify-between p-5 space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/15 border border-blue-500/30 text-blue-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    {slot.loaded ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Model Loaded
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                        <Wrench className="h-3.5 w-3.5" /> Model Unavailable
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-white">{slot.name}</h3>
                  <p className="text-xs leading-relaxed text-slate-400">{slot.dataset_guidance}</p>
                  {slot.supported_classes?.length > 0 && (
                    <p className="text-[11px] text-emerald-300">
                      Classes: <span className="font-mono">{slot.supported_classes.join(", ")}</span>
                    </p>
                  )}
                  {(slot.load_error || slot.last_inference_error) && (
                    <p className="text-[11px] text-rose-300">
                      Error: {slot.load_error || slot.last_inference_error}
                    </p>
                  )}
                </div>

                <div className="rounded-lg bg-navy-950 p-2.5 text-[11px] font-mono text-slate-400 break-all border border-slate-800">
                  Expected: {slot.active_path || slot.expected_path}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Single Image Classification Test */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handleClassifyImage} className="panel space-y-4 p-5">
          <h3 className="text-base font-semibold text-white">Test Frame / Image Classification</h3>
          <p className="text-xs text-slate-400">
            Runs pretrained YOLOv8n road detection, any loaded custom incident models, and EasyOCR plate recognition on an uploaded image.
          </p>

          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-300 file:mr-4 file:rounded-xl file:border-0 file:bg-blue-600/20 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-300 hover:file:bg-blue-600/30"
          />

          <button type="submit" disabled={testing || !selectedFile} className="btn-primary">
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {testing ? "Analyzing Image..." : "Run Classification"}
          </button>

          {testResult && (
            <div className="panel-subtle space-y-3 p-4 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Objects detected: <strong>{testResult.detections?.length || 0}</strong></span>
                <span>Latency: <strong className="font-mono">{testResult.processing_ms} ms</strong></span>
              </div>
              {testResult.unavailable_custom_models?.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    Custom models missing for: <strong>{testResult.unavailable_custom_models.join(", ")}</strong>.
                    No fabricated fire or flood results were generated.
                  </span>
                </div>
              )}
              {testResult.incidents?.length === 0 ? (
                <p className="text-slate-400">No incident categories triggered by active models on this single frame.</p>
              ) : (
                testResult.incidents.map((inc, i) => (
                  <div key={i} className="rounded-lg border border-slate-700 bg-navy-900 p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{inc.incident_type}</span>
                      <SeverityBadge severity={inc.severity} />
                    </div>
                    <DetectionStatusBadge status={inc.detection_status} />
                    <p className="text-slate-400">{inc.severity_reason}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </form>

        <div className="panel flex flex-col overflow-hidden">
          <div className="border-b border-slate-800 px-5 py-3.5 text-xs font-semibold text-slate-300">
            Annotated Classification Output
          </div>
          <div className="flex flex-1 min-h-[260px] items-center justify-center bg-navy-950 p-4">
            {testResult?.annotated_image_base64 ? (
              <img
                src={testResult.annotated_image_base64}
                alt="Classification output"
                className="max-h-[340px] w-auto rounded-xl object-contain"
              />
            ) : (
              <p className="text-xs text-slate-500">Upload a road scene image to inspect detections</p>
            )}
          </div>
        </div>
      </div>

      {/* Classified Incidents Feed */}
      <div className="panel overflow-hidden">
        <div className="border-b border-slate-800 px-5 py-4">
          <h3 className="text-base font-semibold text-white">Classified Detections Log</h3>
        </div>
        {incidents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No classified incident records in database yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {incidents.map((inc) => (
              <div key={inc.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-blue-400">{inc.incident_uid}</span>
                    <span className="font-semibold text-white">{inc.incident_type}</span>
                    <DetectionStatusBadge status={inc.detection_status} />
                    <SeverityBadge severity={inc.severity} />
                  </div>
                  <p className="text-xs text-slate-400">
                    Confidence: {(inc.confidence * 100).toFixed(1)}% | {inc.created_at}
                  </p>
                </div>
                {inc.evidence_image_path && (
                  <img
                    src={resolveAssetUrl(inc.evidence_image_path)}
                    alt="Evidence"
                    className="h-14 w-24 rounded-lg border border-slate-700 object-cover"
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <PreliminaryDisclaimerBanner compact />
    </div>
  );
}
