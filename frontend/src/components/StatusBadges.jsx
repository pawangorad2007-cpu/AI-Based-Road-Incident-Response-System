import React from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, Info, Loader2, ShieldAlert } from "lucide-react";

export function getSeverityVisuals(severity) {
  const level = String(severity || "").toLowerCase();
  if (level === "high") {
    return {
      label: "HIGH",
      badge: "bg-red-500/20 text-red-200 border-red-500/50",
      dot: "bg-red-500",
      banner: "border-red-500/70 bg-red-950/90 text-red-50 shadow-red-950/50",
      icon: "text-red-400",
      indicatorBg: "bg-red-500",
    };
  }
  if (level === "medium") {
    return {
      label: "MEDIUM",
      badge: "bg-orange-500/20 text-orange-200 border-orange-500/50",
      dot: "bg-orange-500",
      banner: "border-orange-500/70 bg-orange-950/90 text-orange-50 shadow-orange-950/40",
      icon: "text-orange-400",
      indicatorBg: "bg-orange-500",
    };
  }
  if (level === "low") {
    return {
      label: "LOW",
      badge: "bg-yellow-500/20 text-yellow-200 border-yellow-500/50",
      dot: "bg-yellow-400",
      banner: "border-yellow-500/70 bg-yellow-950/85 text-yellow-50 shadow-yellow-950/40",
      icon: "text-yellow-400",
      indicatorBg: "bg-yellow-400",
    };
  }
  return {
    label: String(severity || "UNKNOWN").toUpperCase(),
    badge: "bg-slate-700/40 text-slate-300 border-slate-600",
    dot: "bg-slate-400",
    banner: "border-slate-600 bg-navy-900 text-slate-100",
    icon: "text-slate-400",
    indicatorBg: "bg-slate-400",
  };
}

export function SeverityBadge({ severity }) {
  const vis = getSeverityVisuals(severity);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${vis.badge}`}
    >
      <span className={`h-2 w-2 rounded-full ${vis.dot}`} />
      {vis.label}
    </span>
  );
}

export function DetectionStatusBadge({ status }) {
  const isConfirmed = status && status.toLowerCase().includes("confirmed");
  const isUnavailable = status && status.toLowerCase().includes("unavailable");
  const cls = isConfirmed
    ? "bg-blue-500/15 text-blue-300 border-blue-500/40"
    : isUnavailable
    ? "bg-slate-700/40 text-slate-300 border-slate-600"
    : "bg-amber-500/15 text-amber-300 border-amber-500/40";
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>
      {isConfirmed ? <CheckCircle2 className="h-3 w-3" /> : <HelpCircle className="h-3 w-3" />}
      {status}
    </span>
  );
}

export function PreliminaryDisclaimerBanner({ compact = false }) {
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 ${
        compact ? "px-3.5 py-2.5 text-xs" : "px-4 py-3 text-sm"
      } text-amber-200`}
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
      <div>
        <span className="font-semibold text-amber-300">Preliminary AI Assessment Notice: </span>
        Severity levels (Low / Medium / High) and heuristic motion flags are preliminary AI-based assessments
        computed from configurable rules and are not officially validated emergency decisions.
      </div>
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-medium text-rose-300 hover:text-white"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function InfoBanner({ title, message }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm text-blue-200">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
      <div>
        {title && <p className="font-semibold text-blue-100">{title}</p>}
        <p className="text-blue-200/90">{message}</p>
      </div>
    </div>
  );
}

export function LoadingState({ label = "Loading data from backend..." }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-14 text-slate-400">
      <Loader2 className="h-7 w-7 animate-spin text-blue-400" />
      <p className="text-sm">{label}</p>
    </div>
  );
}
