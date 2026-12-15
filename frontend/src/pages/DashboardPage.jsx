import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  BellRing,
  CarFront,
  Check,
  CheckCheck,
  CheckCircle2,
  Droplets,
  Flame,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, resolveAssetUrl } from "../api/client";
import { SoundToggleButton } from "../components/AlarmSystem";
import {
  DetectionStatusBadge,
  ErrorBanner,
  getSeverityVisuals,
  LoadingState,
  PreliminaryDisclaimerBanner,
  SeverityBadge,
} from "../components/StatusBadges";
import { useAlerts } from "../context/AlertContext";

const SEVERITY_COLORS = {
  Low: "#eab308",
  Medium: "#f97316",
  High: "#ef4444",
};

function getConfidenceLabel(alert) {
  const basis = alert.details?.confidence_basis;
  if (basis === "minimum involved vehicle detector confidence") return "Vehicle detector (lower involved score)";
  if (basis === "tracked vehicle detector confidence") return "Vehicle detector";
  if (basis === "incident model confidence") return "Incident model";
  if (String(alert.detection_status || "").includes("Motion Heuristic")) return "Not available (legacy heuristic)";
  return "Model";
}

function formatAlertConfidence(alert) {
  if (!alert.details?.confidence_basis && String(alert.detection_status || "").includes("Motion Heuristic")) {
    return "Not available";
  }
  return `${(Number(alert.confidence || 0) * 100).toFixed(1)}%`;
}

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const {
    activeAlerts,
    recentAlerts,
    wsConnected,
    lastEventTick,
    acknowledgeAlert,
    acknowledgeAll,
    setPreviewEvidenceAlert,
  } = useAlerts();

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.getDashboardStats();
      setStats(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats, lastEventTick]);

  if (loading && !stats) return <LoadingState label="Loading live dashboard metrics from SQLite..." />;

  const cards = stats
    ? [
        {
          label: "Total Incidents",
          value: stats.total_incidents,
          sub: `${activeAlerts.length} active alert(s)`,
          icon: ShieldAlert,
          accent: "text-blue-400 bg-blue-500/15 border-blue-500/30",
        },
        {
          label: "Accident Count",
          value: stats.accident_detections,
          icon: AlertOctagon,
          accent: "text-red-400 bg-red-500/15 border-red-500/30",
        },
        {
          label: "Sudden Movement Count",
          value: stats.sudden_movement_detections ?? 0,
          icon: Activity,
          accent: "text-orange-400 bg-orange-500/15 border-orange-500/30",
        },
        {
          label: "Fire & Smoke Count",
          value: stats.fire_detections,
          icon: Flame,
          accent: "text-rose-400 bg-rose-500/15 border-rose-500/30",
        },
        {
          label: "Flood Count",
          value: stats.flood_detections,
          icon: Droplets,
          accent: "text-cyan-400 bg-cyan-500/15 border-cyan-500/30",
        },
        {
          label: "Number Plates Recognized",
          value: stats.number_plates_recognized,
          sub: `${stats.number_plates_total} total OCR scans`,
          icon: CarFront,
          accent: "text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
        },
      ]
    : [];

  const hasSeverityData = stats?.severity_distribution?.some((s) => s.value > 0);
  const modelsSummary = stats?.models_summary;
  const displayedAlerts = recentAlerts.length > 0 ? recentAlerts : stats?.recent_alerts || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">Real-Time Monitoring Dashboard</h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                wsConnected
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-700 bg-slate-800 text-slate-400"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? "bg-emerald-400 animate-pulse" : "bg-slate-500"}`} />
              {wsConnected ? "Live WebSocket Sync" : "Reconnecting"}
            </span>
          </div>
          <p className="text-sm text-slate-400">
            All metrics, active alerts, and charts are queried live from the SQLite incident & OCR database.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SoundToggleButton />
          <button type="button" onClick={loadStats} className="btn-secondary text-xs sm:text-sm">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh Data
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />
      <PreliminaryDisclaimerBanner compact />

      {/* KPI Cards */}
      {stats && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {cards.map(({ label, value, sub, icon: Icon, accent }) => (
            <div key={label} className="panel p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{label}</span>
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl border ${accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-3xl font-extrabold tracking-tight text-white">{value}</p>
              {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Active Alerts & Recent Alerts Panel */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <BellRing className={`h-4 w-4 ${activeAlerts.length > 0 ? "text-red-400 animate-pulse" : "text-slate-400"}`} />
              <div>
                <h3 className="text-base font-semibold text-white">
                  Active Alerts ({activeAlerts.length})
                </h3>
                <p className="text-xs text-slate-400">Unacknowledged incident warnings requiring operator review</p>
              </div>
            </div>
            {activeAlerts.length > 0 && (
              <button
                type="button"
                onClick={acknowledgeAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Acknowledge All
              </button>
            )}
          </div>

          <div className="mt-4 space-y-3 max-h-[340px] overflow-y-auto pr-1">
            {activeAlerts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                No active unacknowledged incident alerts.
              </div>
            ) : (
              activeAlerts.map((alert) => {
                const vis = getSeverityVisuals(alert.severity);
                const imgUrl = resolveAssetUrl(alert.evidence_image_url || alert.evidence_image_path);
                return (
                  <div
                    key={alert.id}
                    className="panel-subtle flex flex-col gap-3 border-l-4 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    style={{
                      borderLeftColor:
                        alert.severity === "High"
                          ? "#ef4444"
                          : alert.severity === "Medium"
                          ? "#f97316"
                          : "#eab308",
                    }}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${vis.indicatorBg}`} />
                        <span className="text-sm font-semibold text-white">{alert.incident_type}</span>
                        <SeverityBadge severity={alert.severity} />
                        <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                          ACTIVE
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 truncate">
                        {alert.details?.analysis_reason || alert.severity_reason}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono">
                        {alert.incident_uid} • {getConfidenceLabel(alert)}: {formatAlertConfidence(alert)} • {alert.created_at}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {imgUrl && (
                        <img
                          src={imgUrl}
                          alt={alert.incident_type}
                          onClick={() => setPreviewEvidenceAlert(alert)}
                          className="h-12 w-18 cursor-pointer rounded-lg border border-slate-700 object-cover"
                          title="Click to inspect evidence frame"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => acknowledgeAlert(alert.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <Check className="h-3.5 w-3.5" /> Acknowledge
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-semibold text-white">Recent Alerts Feed</h3>
              <p className="text-xs text-slate-400">Latest real-time & persisted SQLite alert log</p>
            </div>
            <Link to="/history" className="text-xs font-medium text-blue-400 hover:underline">
              Full History
            </Link>
          </div>

          <div className="mt-4 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
            {displayedAlerts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                No alerts recorded in SQLite yet.
              </div>
            ) : (
              displayedAlerts.slice(0, 10).map((alert) => {
                const imgUrl = resolveAssetUrl(alert.evidence_image_url || alert.evidence_image_path);
                return (
                  <div
                    key={alert.id}
                    className="panel-subtle flex items-center justify-between gap-3 p-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={alert.severity} />
                        <span className="truncate font-semibold text-white">{alert.incident_type}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            alert.acknowledged
                              ? "bg-slate-800 text-slate-400"
                              : "bg-red-500/20 text-red-300"
                          }`}
                        >
                          {alert.acknowledged ? "ACKNOWLEDGED" : "ACTIVE"}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-400">
                        {alert.incident_uid} • {getConfidenceLabel(alert)}: {formatAlertConfidence(alert)} • {alert.created_at}
                      </p>
                    </div>
                    {imgUrl && (
                      <img
                        src={imgUrl}
                        alt={alert.incident_type}
                        onClick={() => setPreviewEvidenceAlert(alert)}
                        className="h-11 w-16 shrink-0 cursor-pointer rounded border border-slate-700 object-cover"
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      {stats && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Category Breakdown */}
          <div className="panel p-5 lg:col-span-2">
            <h3 className="text-base font-semibold text-white">Incidents by Category</h3>
            <p className="text-xs text-slate-400">Live count from SQLite `incidents` table</p>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.category_distribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0b1222",
                      borderColor: "#1e293b",
                      borderRadius: "0.75rem",
                      color: "#f8fafc",
                    }}
                  />
                  <Bar dataKey="count" fill="#10b981" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Severity Distribution */}
          <div className="panel p-5">
            <h3 className="text-base font-semibold text-white">Severity Distribution</h3>
            <p className="text-xs text-slate-400">Preliminary rule-based severity breakdown</p>
            <div className="mt-4 h-64 w-full">
              {hasSeverityData ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.severity_distribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={82}
                      paddingAngle={4}
                    >
                      {stats.severity_distribution.map((entry) => (
                        <Cell key={entry.name} fill={SEVERITY_COLORS[entry.name] || "#64748b"} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b1222",
                        borderColor: "#1e293b",
                        borderRadius: "0.75rem",
                        color: "#f8fafc",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-slate-500">
                  <p>No incident severity records yet.</p>
                  <p className="mt-1 text-xs">Run Live Monitoring or Video Analysis to populate.</p>
                </div>
              )}
            </div>
            <div className="mt-2 flex justify-center gap-4 text-xs">
              {stats.severity_distribution.map((s) => (
                <span key={s.name} className="inline-flex items-center gap-1.5 text-slate-300">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: SEVERITY_COLORS[s.name] }}
                  />
                  {s.name}: {s.value}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Timeline + Model Readiness */}
      {stats && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="panel p-5 lg:col-span-2">
            <h3 className="text-base font-semibold text-white">Daily Incident Timeline</h3>
            <p className="text-xs text-slate-400">Historical incident detections grouped by date</p>
            <div className="mt-4 h-56 w-full">
              {stats.timeline.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b1222",
                        borderColor: "#1e293b",
                        borderRadius: "0.75rem",
                        color: "#f8fafc",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.22}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-500">
                  Timeline appears automatically once incidents are recorded.
                </div>
              )}
            </div>
          </div>

          <div className="panel p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">AI Module Readiness</h3>
              <Link to="/classification" className="text-xs font-medium text-blue-400 hover:underline">
                Details
              </Link>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              <div className="panel-subtle flex items-center justify-between p-3">
                <span className="text-slate-200 font-medium">YOLOv8n Vehicle/Object</span>
                <span className={`inline-flex items-center gap-1 font-semibold ${modelsSummary?.object_detector?.loaded ? "text-emerald-400" : "text-amber-400"}`}>
                  {modelsSummary?.object_detector?.loaded ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />}
                  {modelsSummary?.object_detector?.loaded ? "Loaded" : "Unavailable"}
                </span>
              </div>
              <div className="panel-subtle flex items-center justify-between p-3">
                <span className="text-slate-200 font-medium">EasyOCR Plate Reader</span>
                <span className={`inline-flex items-center gap-1 font-semibold ${modelsSummary?.plate_ocr?.loaded ? "text-emerald-400" : "text-amber-400"}`}>
                  {modelsSummary?.plate_ocr?.loaded ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />}
                  {modelsSummary?.plate_ocr?.loaded ? "Loaded" : "Not initialized"}
                </span>
              </div>
              <div className="panel-subtle flex items-center justify-between p-3">
                <span className="text-slate-200 font-medium">Motion & Collision Heuristic</span>
                <span className="inline-flex items-center gap-1 text-blue-400 font-semibold">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Implemented
                </span>
              </div>
              {modelsSummary?.custom_classifiers?.map((slot) => (
                <div key={slot.id} className="panel-subtle flex items-center justify-between p-3">
                  <span className="truncate pr-2 text-slate-200 font-medium">{slot.name}</span>
                  {slot.loaded ? (
                    <span className="shrink-0 text-emerald-400 font-semibold">Loaded</span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 text-amber-400 font-medium">
                      <Wrench className="h-3 w-3" /> Needs Model
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Recent Incidents Table */}
      {stats && (
        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
            <div>
              <h3 className="text-base font-semibold text-white">Recent Incident Records</h3>
              <p className="text-xs text-slate-400">Latest events persisted to SQLite</p>
            </div>
            <Link to="/history" className="text-xs font-semibold text-blue-400 hover:underline">
              View Full History
            </Link>
          </div>
          {stats.recent_incidents.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No incidents recorded in SQLite yet. Analyze a video, upload an image, or run Live Monitoring to generate real records.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-navy-950/60 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-5 py-3">ID</th>
                    <th className="px-5 py-3">Incident</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Severity</th>
                    <th className="px-5 py-3">Confidence</th>
                    <th className="px-5 py-3">Plate</th>
                    <th className="px-5 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {stats.recent_incidents.map((inc) => (
                    <tr key={inc.id} className="hover:bg-navy-850/50">
                      <td className="px-5 py-3 font-mono text-xs text-blue-300">{inc.incident_uid}</td>
                      <td className="px-5 py-3 font-medium text-white">{inc.incident_type}</td>
                      <td className="px-5 py-3">
                        <DetectionStatusBadge status={inc.detection_status} />
                      </td>
                      <td className="px-5 py-3">
                        <SeverityBadge severity={inc.severity} />
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-300">
                        {!inc.details?.confidence_basis && String(inc.detection_status || "").includes("Motion Heuristic")
                          ? "Not available"
                          : `${(Number(inc.confidence || 0) * 100).toFixed(1)}%`}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-emerald-300">
                        {inc.plate_text || "—"}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-400">{inc.created_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
