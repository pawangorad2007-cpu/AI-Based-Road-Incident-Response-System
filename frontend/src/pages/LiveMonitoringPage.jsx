import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Camera,
  CameraOff,
  FileVideo,
  Play,
  Square,
  AlertTriangle,
  Activity,
  CarFront,
} from "lucide-react";
import { api } from "../api/client";
import {
  DetectionStatusBadge,
  ErrorBanner,
  InfoBanner,
  PreliminaryDisclaimerBanner,
  SeverityBadge,
} from "../components/StatusBadges";

export default function LiveMonitoringPage() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const busyRef = useRef(false);

  const [monitoring, setMonitoring] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [apiError, setApiError] = useState("");
  const [runOcr, setRunOcr] = useState(true);
  const [saveIncidents, setSaveIncidents] = useState(true);
  const [annotatedImage, setAnnotatedImage] = useState(null);
  const [detections, setDetections] = useState([]);
  const [recentEvents, setRecentEvents] = useState([]);
  const [plates, setPlates] = useState([]);
  const [motionSummary, setMotionSummary] = useState(null);
  const [latencyMs, setLatencyMs] = useState(null);
  const [unavailableModels, setUnavailableModels] = useState([]);
  const sessionIdRef = useRef(`live-${Date.now()}`);

  const stopMonitoring = async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setMonitoring(false);
    try {
      await api.resetMonitoringSession(sessionIdRef.current);
    } catch {
      // Ignore cleanup error if backend offline
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const captureAndProcessFrame = async () => {
    if (busyRef.current || !videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    if (video.readyState < 2 || video.videoWidth === 0) return;

    busyRef.current = true;
    try {
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
      if (!blob) return;

      const fd = new FormData();
      fd.append("frame", blob, "webcam_frame.jpg");
      fd.append("session_id", sessionIdRef.current);
      fd.append("run_ocr", String(runOcr));
      fd.append("save_incidents", String(saveIncidents));
      fd.append("source_name", "Browser Webcam");

      const res = await api.processLiveFrame(fd);
      setApiError("");
      if (res.annotated_image_base64) setAnnotatedImage(res.annotated_image_base64);
      setDetections(res.detections || []);
      setPlates(res.plates || []);
      setMotionSummary(res.motion_summary || null);
      setLatencyMs(res.processing_ms ?? null);
      setUnavailableModels(res.unavailable_custom_models || []);
      if (res.detector_error) setApiError(res.detector_error);

      if (res.incidents && res.incidents.length > 0) {
        setRecentEvents((prev) => [
          ...res.incidents.map((inc) => ({
            ...inc,
            local_time: new Date().toLocaleTimeString(),
          })),
          ...prev,
        ].slice(0, 15));
      }
    } catch (err) {
      setApiError(err.message);
    } finally {
      busyRef.current = false;
    }
  };

  const startMonitoring = async () => {
    setCameraError("");
    setApiError("");
    sessionIdRef.current = `live-${Date.now()}`;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "Webcam API (navigator.mediaDevices.getUserMedia) is unavailable in this browser context. Please use Video Upload as an alternative."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 540 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setMonitoring(true);
      timerRef.current = setInterval(captureAndProcessFrame, 750);
    } catch (err) {
      setCameraError(
        `Could not access webcam (${err?.name || "PermissionError"}: ${err?.message || "Device unavailable"}). Check browser camera permissions or use Video Upload instead.`
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Live Camera Monitoring</h2>
          <p className="text-sm text-slate-400">
            Streams browser webcam frames to the FastAPI AI pipeline with duplicate-incident cooldown protection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={runOcr}
              onChange={(e) => setRunOcr(e.target.checked)}
              className="rounded border-slate-600 bg-navy-900 text-blue-500"
            />
            Run Plate OCR
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={saveIncidents}
              onChange={(e) => setSaveIncidents(e.target.checked)}
              className="rounded border-slate-600 bg-navy-900 text-blue-500"
            />
            Save to SQLite
          </label>

          {!monitoring ? (
            <button type="button" onClick={startMonitoring} className="btn-primary">
              <Play className="h-4 w-4" /> Start Monitoring
            </button>
          ) : (
            <button type="button" onClick={stopMonitoring} className="btn-danger">
              <Square className="h-4 w-4" /> Stop Monitoring
            </button>
          )}
        </div>
      </div>

      {cameraError && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-200">
          <div className="flex items-start gap-3">
            <CameraOff className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div className="space-y-3">
              <p className="font-semibold text-rose-100">Webcam Unavailable</p>
              <p>{cameraError}</p>
              <Link to="/video-analysis" className="btn-secondary inline-flex text-xs">
                <FileVideo className="h-4 w-4" /> Switch to Video Upload & Analysis
              </Link>
            </div>
          </div>
        </div>
      )}

      <ErrorBanner message={apiError} onDismiss={() => setApiError("")} />

      {unavailableModels.length > 0 && (
        <InfoBanner
          title="Custom Incident Models Notice"
          message={`Custom YOLO models not installed for: ${unavailableModels.join(
            ", "
          )}. Vehicle detection and motion/collision heuristics remain active.`}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Video Feeds */}
        <div className="space-y-4 lg:col-span-2">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs">
                <span className="font-semibold text-slate-300">Raw Webcam Feed</span>
                <span className={monitoring ? "text-emerald-400 font-semibold" : "text-slate-500"}>
                  {monitoring ? "LIVE" : "IDLE"}
                </span>
              </div>
              <div className="relative flex aspect-video items-center justify-center bg-navy-950">
                <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
                {!monitoring && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-500">
                    <Camera className="h-10 w-10" />
                    <p className="text-xs">Click Start Monitoring to enable camera</p>
                  </div>
                )}
              </div>
            </div>

            <div className="panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs">
                <span className="font-semibold text-slate-300">AI Annotated Output</span>
                <span className="font-mono text-blue-400">
                  {latencyMs !== null ? `${latencyMs} ms` : "—"}
                </span>
              </div>
              <div className="flex aspect-video items-center justify-center bg-navy-950">
                {annotatedImage ? (
                  <img
                    src={annotatedImage}
                    alt="Annotated live detection frame"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-slate-500">
                    <Activity className="h-10 w-10" />
                    <p className="text-xs">Processed detections appear here</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <canvas ref={canvasRef} className="hidden" />

          {/* Live Detections & OCR */}
          <div className="panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Current Frame Detections</h3>
              {motionSummary && (
                <span className="text-xs text-slate-400">
                  Tracked Vehicles: <strong className="text-white">{motionSummary.tracked_vehicles}</strong> |{" "}
                  Motion Anomalies: <strong className="text-amber-300">{motionSummary.active_motion_anomalies}</strong>
                </span>
              )}
            </div>

            {motionSummary?.tracks?.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {motionSummary.tracks.map((t) => (
                  <span
                    key={t.track_id}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] ${
                      t.has_anomaly
                        ? "border-orange-500/50 bg-orange-500/15 text-orange-200"
                        : "border-slate-700 bg-navy-950 text-slate-300"
                    }`}
                  >
                    <strong>#{t.track_id}</strong> {t.label} • {t.speed_bl_s} bl/s
                  </span>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {detections.length === 0 ? (
                <span className="text-xs text-slate-500">No objects detected in latest frame.</span>
              ) : (
                detections.map((d, idx) => (
                  <span
                    key={`${d.label}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-xs text-blue-200"
                  >
                    <span className="font-semibold capitalize">{d.label}</span>
                    <span className="font-mono text-blue-400">{(d.confidence * 100).toFixed(0)}%</span>
                  </span>
                ))
              )}
            </div>

            {plates.length > 0 && (
              <div className="mt-4 border-t border-slate-800 pt-3">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <CarFront className="h-3.5 w-3.5 text-emerald-400" /> Number Plate Candidates
                </p>
                <div className="flex flex-wrap gap-2">
                  {plates.map((p, idx) => (
                    <span
                      key={idx}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-xs ${
                        p.recognized
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                          : "border-slate-700 bg-slate-800/80 text-slate-400"
                      }`}
                    >
                      {p.plate_text} ({(p.confidence * 100).toFixed(0)}%)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Live Incident Feed */}
        <div className="panel flex flex-col p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">Live Incident Alerts</h3>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Duplicate events within cooldown window are suppressed automatically.
          </p>

          <div className="mt-4 flex-1 space-y-3 overflow-y-auto max-h-[460px]">
            {recentEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                No incidents triggered during this monitoring session.
              </div>
            ) : (
              recentEvents.map((ev, idx) => (
                <div key={idx} className="panel-subtle space-y-2 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{ev.incident_type}</span>
                    <SeverityBadge severity={ev.severity} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <DetectionStatusBadge status={ev.detection_status} />
                    <span className="font-mono text-slate-400">{(ev.confidence * 100).toFixed(0)}%</span>
                    {ev.deduplicated ? (
                      <span className="text-amber-400">Cooldown skipped</span>
                    ) : ev.saved_to_db ? (
                      <span className="text-emerald-400">Saved ({ev.incident_uid})</span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-400">{ev.severity_reason}</p>
                  <p className="text-[11px] text-slate-500">{ev.local_time}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <PreliminaryDisclaimerBanner compact />
    </div>
  );
}
