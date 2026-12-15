import React, { useEffect, useState } from "react";
import { CheckCircle2, Gauge, Loader2, Save } from "lucide-react";
import { api } from "../api/client";
import {
  ErrorBanner,
  LoadingState,
  PreliminaryDisclaimerBanner,
  SeverityBadge,
} from "../components/StatusBadges";

export default function SeverityAssessmentPage() {
  const [config, setConfig] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [error, setError] = useState("");

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [cfgRes, incRes] = await Promise.all([
        api.getSeverityConfig(),
        api.listIncidents({ limit: 30 }),
      ]);
      setConfig(cfgRes.config);
      setIncidents(incRes.incidents || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setSavedMsg("");
    setError("");
    try {
      const res = await api.updateSeverityConfig(config);
      setConfig(res.config);
      setSavedMsg("Severity rules saved to SQLite.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !config) return <LoadingState label="Loading severity rules and assessments..." />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Real-Time Severity Assessment Engine</h2>
        <p className="text-sm text-slate-400">
          Transparent, configurable rules classifying incidents into Low, Medium, and High with explicit score reasons.
        </p>
      </div>

      <PreliminaryDisclaimerBanner />
      <ErrorBanner message={error} onDismiss={() => setError("")} />

      <div className="grid gap-6 lg:grid-cols-3">
        {config && (
          <form onSubmit={handleSave} className="panel space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-blue-400" />
              <h3 className="text-base font-semibold text-white">Configurable Scoring Rules</h3>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="block">
                <span className="text-slate-300">Medium Threshold</span>
                <input
                  type="number"
                  min={10}
                  max={90}
                  value={config.medium_threshold}
                  onChange={(e) => setConfig({ ...config, medium_threshold: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-300">High Threshold</span>
                <input
                  type="number"
                  min={20}
                  max={99}
                  value={config.high_threshold}
                  onChange={(e) => setConfig({ ...config, high_threshold: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-white"
                />
              </label>

              <label className="block">
                <span className="text-slate-300">Accident Base Weight</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={config.accident_weight}
                  onChange={(e) => setConfig({ ...config, accident_weight: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-300">Fire Base Weight</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={config.fire_weight}
                  onChange={(e) => setConfig({ ...config, fire_weight: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-white"
                />
              </label>

              <label className="block">
                <span className="text-slate-300">Flood Base Weight</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={config.flood_weight}
                  onChange={(e) => setConfig({ ...config, flood_weight: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-300">Sudden Movement</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={config.sudden_movement_weight}
                  onChange={(e) =>
                    setConfig({ ...config, sudden_movement_weight: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-white"
                />
              </label>

              <label className="block">
                <span className="text-slate-300">Multi-Vehicle Bonus</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={config.multi_vehicle_bonus}
                  onChange={(e) =>
                    setConfig({ ...config, multi_vehicle_bonus: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-300">High Confidence Bonus</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={config.high_confidence_bonus}
                  onChange={(e) =>
                    setConfig({ ...config, high_confidence_bonus: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-navy-950 px-3 py-2 text-white"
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
              Update Severity Rules
            </button>
          </form>
        )}

        <div className="panel p-5 lg:col-span-2">
          <h3 className="text-base font-semibold text-white">Severity Decision Explanations</h3>
          <p className="text-xs text-slate-400">
            Shows the exact scoring breakdown and reason assigned to recent incidents
          </p>

          {incidents.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-500">
              No incidents recorded yet. Assigned severity reasons will appear here after detection.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {incidents.map((inc) => (
                <div key={inc.id} className="panel-subtle space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-blue-400">{inc.incident_uid}</span>
                      <span className="text-sm font-semibold text-white">{inc.incident_type}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-300">
                        Score: {inc.severity_score}/100
                      </span>
                      <SeverityBadge severity={inc.severity} />
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">{inc.severity_reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
