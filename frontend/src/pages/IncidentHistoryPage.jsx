import React, { useEffect, useState } from "react";
import { Download, Eye, Search, Trash2, X } from "lucide-react";
import { api, resolveAssetUrl } from "../api/client";
import {
  DetectionStatusBadge,
  ErrorBanner,
  LoadingState,
  SeverityBadge,
} from "../components/StatusBadges";

export default function IncidentHistoryPage() {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [sourceType, setSourceType] = useState("all");
  const [previewIncident, setPreviewIncident] = useState(null);

  const loadIncidents = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.listIncidents({
        search,
        category,
        severity,
        source_type: sourceType,
        limit: 200,
      });
      setIncidents(res.incidents || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIncidents();
  }, [category, severity, sourceType]);

  const handleDelete = async (id) => {
    try {
      await api.deleteIncident(id);
      setIncidents((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportCsv = () => {
    if (!incidents.length) return;
    const headers = [
      "incident_uid",
      "incident_type",
      "category",
      "detection_status",
      "severity",
      "severity_score",
      "confidence",
      "plate_text",
      "source_type",
      "source_name",
      "created_at",
      "severity_reason",
    ];
    const rows = incidents.map((i) =>
      headers
        .map((h) => `"${String(i[h] ?? "").replace(/"/g, '""')}"`)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "incident_history.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Persistent Incident History</h2>
          <p className="text-sm text-slate-400">
            Searchable SQLite audit log of all detected incidents, severity scores, evidence snapshots, and number plates.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={!incidents.length}
          className="btn-secondary text-xs sm:text-sm"
        >
          <Download className="h-4 w-4" /> Export CSV
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />

      {/* Search & Filters */}
      <div className="panel p-4">
        <div className="grid gap-3 md:grid-cols-5">
          <div className="flex items-center gap-2 md:col-span-2">
            <input
              type="text"
              placeholder="Search ID, type, plate text, reason..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadIncidents()}
              className="w-full rounded-xl border border-slate-700 bg-navy-950 px-3.5 py-2 text-sm text-white placeholder-slate-500"
            />
            <button type="button" onClick={loadIncidents} className="btn-primary px-3.5 py-2">
              <Search className="h-4 w-4" />
            </button>
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
          >
            <option value="all">All Categories</option>
            <option value="accident">Accident</option>
            <option value="sudden_movement">Sudden Movement</option>
            <option value="fire">Fire & Smoke</option>
            <option value="flood">Flooding</option>
          </select>

          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
          >
            <option value="all">All Severities</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
            className="rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-sm text-white"
          >
            <option value="all">All Sources</option>
            <option value="live_webcam">Live Webcam</option>
            <option value="video_upload">Video Upload</option>
            <option value="image_upload">Image Upload</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="panel overflow-hidden">
        {loading ? (
          <LoadingState label="Querying SQLite incident history..." />
        ) : incidents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No matching incident records found in SQLite.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-navy-950/70 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Incident ID</th>
                  <th className="px-4 py-3">Type & Status</th>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Confidence</th>
                  <th className="px-4 py-3">Number Plate</th>
                  <th className="px-4 py-3">Evidence</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {incidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-navy-850/50">
                    <td className="px-4 py-3 font-mono text-xs text-blue-300">{inc.incident_uid}</td>
                    <td className="px-4 py-3 space-y-1">
                      <p className="font-semibold text-white">{inc.incident_type}</p>
                      <DetectionStatusBadge status={inc.detection_status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      <p>{inc.created_at}</p>
                      <p className="text-[11px] text-slate-500">
                        {inc.source_name || inc.source_type}
                        {inc.video_timestamp_sec !== null && inc.video_timestamp_sec !== undefined
                          ? ` @${inc.video_timestamp_sec}s`
                          : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <SeverityBadge severity={inc.severity} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-200">
                      {(inc.confidence * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {inc.plate_text ? (
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300 border border-emerald-500/30">
                          {inc.plate_text}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {inc.evidence_image_path ? (
                        <button
                          type="button"
                          onClick={() => setPreviewIncident(inc)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:underline"
                        >
                          <Eye className="h-3.5 w-3.5" /> View Frame
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(inc.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Delete incident record"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Evidence Modal */}
      {previewIncident && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="panel w-full max-w-3xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <p className="font-mono text-xs text-blue-400">{previewIncident.incident_uid}</p>
                <h3 className="text-base font-bold text-white">{previewIncident.incident_type}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewIncident(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              {previewIncident.evidence_image_path && (
                <img
                  src={resolveAssetUrl(previewIncident.evidence_image_path)}
                  alt={previewIncident.incident_type}
                  className="max-h-[420px] w-full rounded-xl border border-slate-800 bg-black object-contain"
                />
              )}
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="panel-subtle p-3">
                  <p className="text-slate-400">Severity Explanation</p>
                  <p className="mt-1 text-slate-200">{previewIncident.severity_reason}</p>
                </div>
                <div className="panel-subtle p-3">
                  <p className="text-slate-400">Detection Analysis</p>
                  <p className="mt-1 text-slate-200">
                    {previewIncident.details?.analysis_reason || previewIncident.detection_status}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
