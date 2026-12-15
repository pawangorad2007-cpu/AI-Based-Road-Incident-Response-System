import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileVideo,
  Loader2,
  Play,
  Square,
  Upload,
} from "lucide-react";
import { api, resolveAssetUrl } from "../api/client";
import {
  DetectionStatusBadge,
  ErrorBanner,
  PreliminaryDisclaimerBanner,
  SeverityBadge,
} from "../components/StatusBadges";

export default function VideoAnalysisPage() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [frameStride, setFrameStride] = useState(3);
  const [runOcr, setRunOcr] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [job, setJob] = useState(null);
  const [previewTick, setPreviewTick] = useState(0);
  const [recentJobs, setRecentJobs] = useState([]);
  const [error, setError] = useState("");
  const pollRef = useRef(null);

  const fetchRecentJobs = async () => {
    try {
      const res = await api.listVideoJobs();
      setRecentJobs(res.jobs || []);
    } catch {
      // Ignore silent list error
    }
  };

  useEffect(() => {
    fetchRecentJobs();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  useEffect(() => {
    if (!job || job.status !== "processing") {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }

    pollRef.current = setInterval(async () => {
      try {
        const updated = await api.getVideoJob(job.job_id);
        setJob(updated);
        setPreviewTick((t) => t + 1);
        if (updated.status !== "processing") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          fetchRecentJobs();
        }
      } catch (err) {
        setError(err.message);
      }
    }, 900);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [job?.job_id, job?.status]);

  const handleUpload = async () => {
    if (!selectedFile) {
      setError("Please select a video file (.mp4, .avi, .mov, .mkv, .webm) first.");
      return;
    }
    setError("");
    setUploading(true);
    try {
      const uploaded = await api.uploadVideo(selectedFile);
      setJob(uploaded);
      fetchRecentJobs();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleStart = async () => {
    if (!job) return;
    setError("");
    try {
      const started = await api.startVideoJob(job.job_id, { frameStride, runOcr });
      setJob(started);
      setPreviewTick((t) => t + 1);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleStop = async () => {
    if (!job) return;
    setError("");
    try {
      const stopped = await api.stopVideoJob(job.job_id);
      setJob(stopped);
      fetchRecentJobs();
    } catch (err) {
      setError(err.message);
    }
  };

  const progressPct =
    job && job.total_frames > 0
      ? Math.min(100, Math.round((job.processed_frames / job.total_frames) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Video Upload & Frame-by-Frame Analysis</h2>
        <p className="text-sm text-slate-400">
          Upload recorded road footage, start or stop AI processing, inspect detections with timestamps, and save confirmed records to SQLite.
        </p>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />

      {/* Upload & Controls */}
      <div className="panel p-6 space-y-5">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Select Video File (MP4, AVI, MOV, MKV, WEBM)
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/x-msvideo,.mp4,.avi,.mov,.mkv,.webm"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="block w-full max-w-md text-sm text-slate-300 file:mr-4 file:rounded-xl file:border-0 file:bg-blue-600/20 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-blue-300 hover:file:bg-blue-600/30"
              />
              <button
                type="button"
                onClick={handleUpload}
                disabled={uploading || !selectedFile}
                className="btn-secondary"
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {uploading ? "Uploading..." : "Upload Video"}
              </button>
            </div>
          </div>

          <div className="panel-subtle space-y-2.5 p-3.5">
            <label className="flex items-center justify-between text-xs text-slate-300">
              <span>Analyze every Nth frame:</span>
              <select
                value={frameStride}
                onChange={(e) => setFrameStride(Number(e.target.value))}
                className="rounded-lg border border-slate-700 bg-navy-900 px-2 py-1 text-xs text-white"
              >
                <option value={1}>Every 1 frame (Slowest)</option>
                <option value={2}>Every 2 frames</option>
                <option value={3}>Every 3 frames (Recommended)</option>
                <option value={5}>Every 5 frames (Fast)</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={runOcr}
                onChange={(e) => setRunOcr(e.target.checked)}
                className="rounded border-slate-600 bg-navy-900 text-blue-500"
              />
              Enable EasyOCR Number Plate Recognition
            </label>
          </div>
        </div>

        {job && (
          <div className="border-t border-slate-800 pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white">
                  {job.filename}{" "}
                  <span className="ml-2 font-mono text-xs text-blue-400">({job.job_id})</span>
                </p>
                <p className="text-xs text-slate-400">
                  Status: <strong className="uppercase text-slate-200">{job.status}</strong> | Frames:{" "}
                  {job.processed_frames} / {job.total_frames} | Incidents saved: {job.incidents_found} | Plates:{" "}
                  {job.plates_found}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleStart}
                  disabled={job.status === "processing"}
                  className="btn-primary"
                >
                  <Play className="h-4 w-4" /> Start Analysis
                </button>
                <button
                  type="button"
                  onClick={handleStop}
                  disabled={job.status !== "processing"}
                  className="btn-danger"
                >
                  <Square className="h-4 w-4" /> Stop Analysis
                </button>
                {job.processed_video_url && (
                  <a
                    href={resolveAssetUrl(job.processed_video_url)}
                    download
                    className="btn-secondary"
                  >
                    <Download className="h-4 w-4" /> Download Annotated MP4
                  </a>
                )}
              </div>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-navy-950 border border-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>{progressPct}% processed</span>
                <span>{job.fps ? `${Number(job.fps).toFixed(1)} FPS` : ""}</span>
              </div>
            </div>

            {job.error_message && <ErrorBanner message={job.error_message} />}
          </div>
        )}
      </div>

      {/* Annotated Preview + Timeline */}
      {job && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="panel overflow-hidden lg:col-span-2">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 text-xs">
              <span className="font-semibold text-slate-200">Processed Frame Preview</span>
              {job.status === "completed" && (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Analysis Complete
                </span>
              )}
            </div>
            <div className="flex aspect-video items-center justify-center bg-navy-950">
              {job.processed_frames > 0 || job.status === "processing" ? (
                <img
                  src={`${resolveAssetUrl(`/api/videos/jobs/${job.job_id}/preview`)}?t=${previewTick}`}
                  alt="Annotated video frame preview"
                  className="h-full w-full object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-slate-500">
                  <FileVideo className="h-10 w-10" />
                  <p className="text-xs">Click Start Analysis to process uploaded video frame by frame</p>
                </div>
              )}
            </div>
          </div>

          <div className="panel flex flex-col p-5">
            <h3 className="text-base font-semibold text-white">Detected Events Timeline</h3>
            <p className="text-xs text-slate-400">Incidents & timestamps discovered in this video</p>
            <div className="mt-4 flex-1 space-y-3 overflow-y-auto max-h-[380px]">
              {!job.timeline_events || job.timeline_events.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No incidents flagged yet for this job.
                </p>
              ) : (
                job.timeline_events.map((ev, idx) => (
                  <div key={idx} className="panel-subtle space-y-1.5 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-blue-400">
                        @{ev.timestamp_sec}s (Frame {ev.frame})
                      </span>
                      <SeverityBadge severity={ev.severity} />
                    </div>
                    <p className="text-sm font-semibold text-white">{ev.incident_type}</p>
                    <DetectionStatusBadge status={ev.detection_status} />
                    {ev.plate_text && (
                      <p className="font-mono text-xs text-emerald-300">Plate: {ev.plate_text}</p>
                    )}
                    <p className="text-[11px] text-slate-400">{ev.severity_reason}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Previous Video Jobs */}
      {recentJobs.length > 0 && (
        <div className="panel p-5">
          <h3 className="text-base font-semibold text-white">Recent Video Analysis Jobs</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-4">Job ID</th>
                  <th className="py-2 pr-4">Filename</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Progress</th>
                  <th className="py-2 pr-4">Incidents</th>
                  <th className="py-2 pr-4">Plates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentJobs.map((j) => (
                  <tr
                    key={j.job_id}
                    onClick={() => api.getVideoJob(j.job_id).then(setJob).catch(() => {})}
                    className="cursor-pointer hover:bg-navy-850/60"
                  >
                    <td className="py-2.5 pr-4 font-mono text-blue-300">{j.job_id}</td>
                    <td className="py-2.5 pr-4 text-slate-200">{j.filename}</td>
                    <td className="py-2.5 pr-4 uppercase text-slate-300">{j.status}</td>
                    <td className="py-2.5 pr-4 text-slate-400">
                      {j.processed_frames} / {j.total_frames}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-200">{j.incidents_found}</td>
                    <td className="py-2.5 pr-4 text-emerald-300">{j.plates_found}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <PreliminaryDisclaimerBanner compact />
    </div>
  );
}
