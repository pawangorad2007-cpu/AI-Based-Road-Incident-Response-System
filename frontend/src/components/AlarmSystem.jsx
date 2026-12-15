import React from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Eye,
  Siren,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { resolveAssetUrl } from "../api/client";
import { useAlerts } from "../context/AlertContext";
import { getSeverityVisuals, SeverityBadge } from "./StatusBadges";

function pickHighestPriorityAlert(alerts) {
  if (!alerts || alerts.length === 0) return null;
  const rank = { high: 3, medium: 2, low: 1 };
  let best = alerts[0];
  let bestRank = rank[String(best.severity || "").toLowerCase()] || 0;
  for (const a of alerts) {
    const r = rank[String(a.severity || "").toLowerCase()] || 0;
    if (r > bestRank) {
      best = a;
      bestRank = r;
    }
  }
  return best;
}

export function SoundToggleButton({ compact = false }) {
  const { soundEnabled, audioBlockedNotice, toggleSound } = useAlerts();

  return (
    <button
      type="button"
      onClick={toggleSound}
      title={soundEnabled ? "Disable alarm sound" : "Enable alarm sound"}
      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
        soundEnabled
          ? audioBlockedNotice
            ? "border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
            : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
          : "border-slate-700 bg-navy-900 text-slate-300 hover:bg-slate-800"
      }`}
    >
      {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
      {!compact && (
        <span>
          {soundEnabled
            ? audioBlockedNotice
              ? "Activate Sound"
              : "Sound On"
            : "Sound Off"}
        </span>
      )}
    </button>
  );
}

export function AlertBellButton() {
  const { activeAlerts, wsConnected, panelOpen, setPanelOpen } = useAlerts();
  const count = activeAlerts.length;
  const top = pickHighestPriorityAlert(activeAlerts);
  const topVis = top ? getSeverityVisuals(top.severity) : null;

  return (
    <button
      type="button"
      onClick={() => setPanelOpen(!panelOpen)}
      aria-label="Toggle real-time notifications"
      className={`relative inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
        count > 0
          ? "border-red-500/50 bg-red-500/15 text-red-100 hover:bg-red-500/25"
          : "border-slate-700 bg-navy-900 text-slate-200 hover:bg-slate-800"
      }`}
    >
      <Bell className={`h-4 w-4 ${count > 0 ? "animate-bounce text-red-400" : "text-slate-300"}`} />
      <span className="hidden sm:inline">Alerts</span>
      {count > 0 ? (
        <span
          className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white ${
            topVis?.indicatorBg || "bg-red-500"
          }`}
        >
          {count}
        </span>
      ) : (
        <span
          className={`h-2 w-2 rounded-full ${wsConnected ? "bg-emerald-400" : "bg-slate-500"}`}
          title={wsConnected ? "Live WebSocket alerts connected" : "Reconnecting alert stream..."}
        />
      )}
    </button>
  );
}

export function GlobalWarningBanner() {
  const {
    activeAlerts,
    soundEnabled,
    audioBlockedNotice,
    toggleSound,
    acknowledgeAlert,
    acknowledgeAll,
    setPanelOpen,
    setPreviewEvidenceAlert,
  } = useAlerts();

  if (!activeAlerts || activeAlerts.length === 0) return null;

  const topAlert = pickHighestPriorityAlert(activeAlerts);
  if (!topAlert) return null;

  const vis = getSeverityVisuals(topAlert.severity);
  const evidenceUrl = resolveAssetUrl(topAlert.evidence_image_url || topAlert.evidence_image_path);

  return (
    <div
      role="alert"
      className={`mx-auto mt-4 w-full max-w-7xl px-4 sm:px-6 lg:px-8`}
    >
      <div className={`rounded-2xl border-2 p-4 shadow-xl transition-all ${vis.banner}`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/30 border border-white/15">
              <Siren className={`h-5 w-5 animate-pulse ${vis.icon}`} />
              <span
                className={`absolute -right-1 -top-1 h-3 w-3 rounded-full ring-2 ring-black ${vis.indicatorBg}`}
              />
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  ACTIVE INCIDENT WARNING ({activeAlerts.length} unacknowledged)
                </span>
                <SeverityBadge severity={topAlert.severity} />
                <span className="rounded-md bg-black/30 px-2 py-0.5 font-mono text-[11px]">
                  {topAlert.incident_uid}
                </span>
                <span className="rounded-md bg-black/30 px-2 py-0.5 font-mono text-[11px]">
                  Status: ACTIVE
                </span>
              </div>

              <p className="text-base font-bold text-white">{topAlert.incident_type}</p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs opacity-90">
                <span>
                  Confidence:{" "}
                  <strong className="font-mono">{(Number(topAlert.confidence || 0) * 100).toFixed(1)}%</strong>
                </span>
                <span>
                  Detected: <strong className="font-mono">{topAlert.created_at}</strong>
                </span>
                {topAlert.source_name && (
                  <span>
                    Source: <strong>{topAlert.source_name}</strong>
                    {topAlert.video_timestamp_sec !== null && topAlert.video_timestamp_sec !== undefined
                      ? ` (@${topAlert.video_timestamp_sec}s)`
                      : ""}
                  </span>
                )}
              </div>

              {audioBlockedNotice && soundEnabled && (
                <p className="text-xs font-medium text-amber-200">
                  Browser autoplay paused alarm audio — click "Enable/Test Sound" to allow audio alerts.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {evidenceUrl && (
              <button
                type="button"
                onClick={() => setPreviewEvidenceAlert(topAlert)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-black/30 px-3 py-2 text-xs font-semibold text-white hover:bg-black/50"
              >
                <Eye className="h-3.5 w-3.5" /> Evidence
              </button>
            )}

            <button
              type="button"
              onClick={toggleSound}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-black/30 px-3 py-2 text-xs font-semibold text-white hover:bg-black/50"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {soundEnabled ? "Disable Sound" : "Enable Sound"}
            </button>

            <button
              type="button"
              onClick={() => acknowledgeAlert(topAlert.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-950 shadow hover:bg-slate-100"
            >
              <Check className="h-4 w-4" /> Acknowledge Alert
            </button>

            {activeAlerts.length > 1 && (
              <button
                type="button"
                onClick={acknowledgeAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-black/35 px-3 py-2 text-xs font-semibold text-white hover:bg-black/55"
              >
                <CheckCheck className="h-4 w-4" /> Acknowledge All ({activeAlerts.length})
              </button>
            )}

            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-black/30 px-3 py-2 text-xs font-semibold text-white hover:bg-black/50"
            >
              <Bell className="h-3.5 w-3.5" /> Panel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function NotificationPanelDrawer() {
  const {
    activeAlerts,
    recentAlerts,
    wsConnected,
    panelOpen,
    setPanelOpen,
    acknowledgeAlert,
    acknowledgeAll,
    testAlarmSound,
    voiceEnabled,
    highRiskAlarmEnabled,
    toggleVoice,
    toggleHighRiskAlarm,
    testVoiceAnnouncement,
    previewEvidenceAlert,
    setPreviewEvidenceAlert,
  } = useAlerts();

  return (
    <>
      {panelOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setPanelOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-navy-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white">Real-Time Alert Panel</h3>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      wsConnected
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : "bg-slate-700 text-slate-300"
                    }`}
                  >
                    {wsConnected ? "LIVE WS" : "OFFLINE"}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {activeAlerts.length} active alert(s) | Instant WebSocket updates
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close notifications panel"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-navy-950/60 px-5 py-3">
              <div className="flex items-center gap-2">
                <SoundToggleButton />
                <button
                  type="button"
                  onClick={() => testAlarmSound("High")}
                  className="rounded-xl border border-slate-700 bg-navy-900 px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Test Tone
                </button>
              </div>
              {activeAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={acknowledgeAll}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Ack All
                </button>
              )}
            </div>

            <div className="space-y-2 border-b border-slate-800/80 px-5 py-3">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={toggleVoice} className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${voiceEnabled ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-200" : "border-slate-700 text-slate-400"}`}>
                  Voice announcements: {voiceEnabled ? "On" : "Off"}
                </button>
                <button type="button" onClick={toggleHighRiskAlarm} className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${highRiskAlarmEnabled ? "border-rose-500/40 bg-rose-500/10 text-rose-200" : "border-slate-700 text-slate-400"}`}>
                  Extended high-risk siren: {highRiskAlarmEnabled ? "On" : "Off"}
                </button>
                <button type="button" onClick={testVoiceAnnouncement} disabled={typeof window === "undefined" || !("speechSynthesis" in window)} className="rounded-lg border border-slate-700 px-2.5 py-2 text-[11px] font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-40">
                  Test voice
                </button>
              </div>
              <p className="text-[10px] text-slate-500">Voice uses your browser’s English (India) speech service. The extended siren plays only for High severity alerts.</p>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Active Alerts */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Active Unacknowledged Alerts ({activeAlerts.length})
                </h4>
                {activeAlerts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                    No active unacknowledged alerts.
                  </div>
                ) : (
                  activeAlerts.map((alert) => {
                    const vis = getSeverityVisuals(alert.severity);
                    const imgUrl = resolveAssetUrl(alert.evidence_image_url || alert.evidence_image_path);
                    return (
                      <div key={alert.id} className="panel-subtle space-y-2.5 border-l-4 p-3.5" style={{ borderLeftColor: alert.severity === "High" ? "#ef4444" : alert.severity === "Medium" ? "#f97316" : "#eab308" }}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`h-2.5 w-2.5 rounded-full ${vis.indicatorBg}`} />
                              <span className="text-sm font-semibold text-white">{alert.incident_type}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                              <SeverityBadge severity={alert.severity} />
                              <span className="font-mono">{(Number(alert.confidence || 0) * 100).toFixed(1)}%</span>
                              <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
                                ACTIVE
                              </span>
                            </div>
                          </div>
                          {imgUrl && (
                            <img
                              src={imgUrl}
                              alt={alert.incident_type}
                              onClick={() => setPreviewEvidenceAlert(alert)}
                              className="h-12 w-16 shrink-0 cursor-pointer rounded-lg border border-slate-700 object-cover"
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {alert.created_at} • {alert.source_name || alert.source_type}
                        </p>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-blue-300">{alert.incident_uid}</span>
                          <button
                            type="button"
                            onClick={() => acknowledgeAlert(alert.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/90 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                          >
                            <Check className="h-3.5 w-3.5" /> Acknowledge
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Recent Alerts */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Recent Alerts History
                </h4>
                {recentAlerts.length === 0 ? (
                  <p className="text-xs text-slate-500">No recent alerts stored in SQLite.</p>
                ) : (
                  recentAlerts.slice(0, 12).map((alert) => {
                    const imgUrl = resolveAssetUrl(alert.evidence_image_url || alert.evidence_image_path);
                    return (
                      <div key={alert.id} className="panel-subtle flex items-center justify-between gap-3 p-3 text-xs">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <SeverityBadge severity={alert.severity} />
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
                          <p className="truncate font-semibold text-white">{alert.incident_type}</p>
                          <p className="text-[11px] text-slate-400">
                            {(Number(alert.confidence || 0) * 100).toFixed(1)}% • {alert.created_at}
                          </p>
                        </div>
                        {imgUrl && (
                          <img
                            src={imgUrl}
                            alt="Evidence"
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
          </aside>
        </div>
      )}

      {/* Global Evidence Preview Modal */}
      {previewEvidenceAlert && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="panel w-full max-w-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-400" />
                <div>
                  <p className="font-mono text-xs text-blue-400">{previewEvidenceAlert.incident_uid}</p>
                  <h3 className="text-base font-bold text-white">{previewEvidenceAlert.incident_type}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewEvidenceAlert(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              {(previewEvidenceAlert.evidence_image_url || previewEvidenceAlert.evidence_image_path) && (
                <img
                  src={resolveAssetUrl(
                    previewEvidenceAlert.evidence_image_url || previewEvidenceAlert.evidence_image_path
                  )}
                  alt={previewEvidenceAlert.incident_type}
                  className="max-h-[380px] w-full rounded-xl border border-slate-800 bg-black object-contain"
                />
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={previewEvidenceAlert.severity} />
                  <span className="font-mono text-slate-300">
                    Confidence: {(Number(previewEvidenceAlert.confidence || 0) * 100).toFixed(1)}%
                  </span>
                  <span className="text-slate-400">{previewEvidenceAlert.created_at}</span>
                </div>
                {!previewEvidenceAlert.acknowledged && (
                  <button
                    type="button"
                    onClick={async () => {
                      await acknowledgeAlert(previewEvidenceAlert.id);
                      setPreviewEvidenceAlert(null);
                    }}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    <Check className="h-3.5 w-3.5" /> Acknowledge Alert
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-300">{previewEvidenceAlert.severity_reason}</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
