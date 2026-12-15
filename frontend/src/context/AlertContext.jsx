import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, getAlertsWebSocketUrl } from "../api/client";
import { isAudioUnlocked, playAlarmForSeverity, playHighRiskAlarm, unlockAudio } from "../utils/alarmAudio";

const AlertContext = createContext(null);

const SOUND_STORAGE_KEY = "roadguard_sound_enabled";
const VOICE_STORAGE_KEY = "roadguard_voice_enabled";
const HIGH_RISK_STORAGE_KEY = "roadguard_high_risk_alarm";

function readPreference(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : saved === "true";
  } catch { return fallback; }
}

function announcementFor(alert) {
  const category = String(alert?.category || "").toLowerCase();
  const type = String(alert?.incident_type || "").toLowerCase();
  if (isAccidentAlert(alert)) return "Accident is detected.";
  // Smoke-only model outputs are not spoken as a separate incident type.
  if (type.includes("smoke")) return null;
  if (category === "sudden_movement" || type.includes("sudden movement")) return "Sudden vehicle movement detected.";
  if (type.includes("flood") || category === "flood") return "Flood is detected.";
  if (type.includes("fire") || type.includes("flame")) return "Fire is detected.";
  if (category === "fire") return "Fire is detected.";
  return "Road incident detected.";
}

function isAccidentAlert(alert) {
  const category = String(alert?.category || "").toLowerCase().replace(/[\s-]+/g, "_");
  const type = String(alert?.incident_type || "").toLowerCase();
  return category.includes("accident") || category.includes("collision") || type.includes("accident") || type.includes("collision");
}

function isSuddenMovementAlert(alert) {
  const category = String(alert?.category || "").toLowerCase();
  const type = String(alert?.incident_type || "").toLowerCase();
  return !isAccidentAlert(alert) && (category === "sudden_movement" || type.includes("sudden movement"));
}

function alertSourceKey(alert) {
  return String(alert?.source_name || alert?.source_type || "live");
}

export function AlertProvider({ children }) {
  const [activeAlerts, setActiveAlerts] = useState([]);
  const [recentAlerts, setRecentAlerts] = useState([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [previewEvidenceAlert, setPreviewEvidenceAlert] = useState(null);
  const [lastEventTick, setLastEventTick] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [voiceEnabled, setVoiceEnabled] = useState(() => readPreference(VOICE_STORAGE_KEY, true));
  const [highRiskAlarmEnabled, setHighRiskAlarmEnabled] = useState(() => readPreference(HIGH_RISK_STORAGE_KEY, false));
  const [audioUnlocked, setAudioUnlocked] = useState(() => isAudioUnlocked());
  const [audioBlockedNotice, setAudioBlockedNotice] = useState(false);

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;
  const highRiskAlarmEnabledRef = useRef(highRiskAlarmEnabled);
  highRiskAlarmEnabledRef.current = highRiskAlarmEnabled;
  const pendingMovementSpeechRef = useRef(new Map());
  const soundedUidsRef = useRef(new Set());
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);

  const refreshAlerts = useCallback(async () => {
    try {
      const res = await api.getAlerts(25);
      setActiveAlerts(res.active_alerts || []);
      setRecentAlerts(res.recent_alerts || []);
    } catch {
      // Backend might be temporarily offline; Layout shows connection status
    }
  }, []);

  const triggerSoundForAlert = useCallback(async (alertObj) => {
    const accidentAlert = isAccidentAlert(alertObj);
    if (!alertObj || (!accidentAlert && !soundEnabledRef.current && !voiceEnabledRef.current && !highRiskAlarmEnabledRef.current)) return;
    const uid = alertObj.incident_uid || String(alertObj.id || "");
    if (uid && soundedUidsRef.current.has(uid)) return;
    if (uid) soundedUidsRef.current.add(uid);

    const tasks = [];
    if (soundEnabledRef.current) tasks.push(playAlarmForSeverity(alertObj.severity));
    if (highRiskAlarmEnabledRef.current && String(alertObj.severity).toLowerCase() === "high") {
      tasks.push(playHighRiskAlarm());
    }
    // Accident speech is required even when optional voice announcements are
    // switched off; that toggle continues to control all other incident types.
    if ((voiceEnabledRef.current || accidentAlert) && typeof window !== "undefined" && "speechSynthesis" in window) {
      const sourceKey = alertSourceKey(alertObj);
      const speak = (message, { priority = false, force = false } = {}) => {
        if ((!force && !voiceEnabledRef.current) || !message) return;
        try {
          // Let ordinary announcements queue. Cancelling on every incoming
          // alert could cut off an accident announcement when another alert
          // arrived a moment later. Accidents preempt queued speech instead.
          if (priority) window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(message);
          utterance.lang = "en-IN";
          utterance.rate = 0.94;
          utterance.pitch = 1;
          window.speechSynthesis.speak(utterance);
        } catch { /* speech support can vary by browser/device */ }
      };

      if (accidentAlert) {
        const pending = pendingMovementSpeechRef.current.get(sourceKey);
        if (pending) window.clearTimeout(pending.timer);
        pendingMovementSpeechRef.current.delete(sourceKey);
        speak("Accident is detected.", { priority: true, force: true });
      } else if (isSuddenMovementAlert(alertObj)) {
        const previous = pendingMovementSpeechRef.current.get(sourceKey);
        if (previous) window.clearTimeout(previous.timer);
        const timer = window.setTimeout(() => {
          pendingMovementSpeechRef.current.delete(sourceKey);
          speak(announcementFor(alertObj));
        }, 2200);
        pendingMovementSpeechRef.current.set(sourceKey, { timer, alert: alertObj });
      } else {
        const message = announcementFor(alertObj);
        if (message) speak(message);
      }
    }
    const soundResults = await Promise.all(tasks);
    if (soundResults.some(({ played }) => played)) {
      setAudioUnlocked(true);
      setAudioBlockedNotice(false);
    } else if (soundResults.some(({ blockedByAutoplay }) => blockedByAutoplay)) {
      setAudioUnlocked(false);
      setAudioBlockedNotice(true);
    }
  }, []);

  // Unlock audio automatically on first user gesture anywhere if sound is enabled
  useEffect(() => {
    const onUserGesture = async () => {
      if (!soundEnabledRef.current) return;
      const ok = await unlockAudio();
      if (ok) {
        setAudioUnlocked(true);
        setAudioBlockedNotice(false);
      }
    };
    window.addEventListener("pointerdown", onUserGesture, { passive: true });
    window.addEventListener("keydown", onUserGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onUserGesture);
      window.removeEventListener("keydown", onUserGesture);
    };
  }, []);

  // Connect WebSocket for real-time alerts with automatic reconnect
  useEffect(() => {
    let unmounted = false;

    const connectWs = () => {
      if (unmounted) return;
      const url = getAlertsWebSocketUrl();
      let ws;
      try {
        ws = new WebSocket(url);
      } catch {
        setWsConnected(false);
        reconnectTimerRef.current = setTimeout(connectWs, 3000);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === "alerts_snapshot") {
          setActiveAlerts(msg.active_alerts || []);
          setRecentAlerts(msg.recent_alerts || []);
          // Mark existing alerts on initial snapshot so they don't chime retroactively on page load
          (msg.recent_alerts || []).forEach((a) => {
            if (a.incident_uid) soundedUidsRef.current.add(a.incident_uid);
          });
        } else if (msg.type === "new_incident_alert" && msg.alert) {
          const incoming = msg.alert;
          setActiveAlerts((prev) => {
            const filtered = prev.filter((a) => a.id !== incoming.id);
            return [incoming, ...filtered].slice(0, 25);
          });
          setRecentAlerts((prev) => {
            const filtered = prev.filter((a) => a.id !== incoming.id);
            return [incoming, ...filtered].slice(0, 25);
          });
          setLastEventTick((t) => t + 1);
          triggerSoundForAlert(incoming);
        } else if (msg.type === "alert_acknowledged" && msg.alert) {
          const acked = msg.alert;
          setActiveAlerts((prev) => prev.filter((a) => a.id !== acked.id));
          setRecentAlerts((prev) =>
            prev.map((a) => (a.id === acked.id ? { ...a, ...acked, acknowledged: true } : a))
          );
          setLastEventTick((t) => t + 1);
        } else if (msg.type === "all_alerts_acknowledged") {
          setActiveAlerts([]);
          setRecentAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
          setLastEventTick((t) => t + 1);
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setWsConnected(false);
        reconnectTimerRef.current = setTimeout(connectWs, 3000);
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      };
    };

    refreshAlerts();
    connectWs();

    const pingTimer = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send("ping");
      }
    }, 25000);

    return () => {
      unmounted = true;
      clearInterval(pingTimer);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
      }
    };
  }, [refreshAlerts, triggerSoundForAlert]);

  const toggleSound = useCallback(async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
    if (next) {
      const ok = await unlockAudio();
      setAudioUnlocked(ok);
      setAudioBlockedNotice(!ok);
      if (ok) {
        await playAlarmForSeverity("Low");
      }
    } else {
      setAudioBlockedNotice(false);
    }
  }, [soundEnabled]);

  const testAlarmSound = useCallback(async (severity = "High") => {
    const ok = await unlockAudio();
    setAudioUnlocked(ok);
    if (ok) {
      setAudioBlockedNotice(false);
      await playAlarmForSeverity(severity);
    }
  }, []);

  const toggleVoice = useCallback(() => {
    setVoiceEnabled((current) => {
      const next = !current;
      try { localStorage.setItem(VOICE_STORAGE_KEY, String(next)); } catch { /* storage may be unavailable */ }
      return next;
    });
  }, []);

  const toggleHighRiskAlarm = useCallback(() => {
    setHighRiskAlarmEnabled((current) => {
      const next = !current;
      try { localStorage.setItem(HIGH_RISK_STORAGE_KEY, String(next)); } catch { /* storage may be unavailable */ }
      return next;
    });
  }, []);

  const testVoiceAnnouncement = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance("Voice alert test. Incident announcements are enabled.");
    utterance.lang = "en-IN";
    window.speechSynthesis.speak(utterance);
    return true;
  }, []);

  const acknowledgeAlert = useCallback(async (id) => {
    try {
      await api.acknowledgeIncident(id);
      setActiveAlerts((prev) => prev.filter((a) => a.id !== id));
      setRecentAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a))
      );
      setLastEventTick((t) => t + 1);
    } catch {
      // keep state if request fails
    }
  }, []);

  const acknowledgeAll = useCallback(async () => {
    try {
      await api.acknowledgeAllAlerts();
      setActiveAlerts([]);
      setRecentAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
      setLastEventTick((t) => t + 1);
    } catch {
      // keep state if request fails
    }
  }, []);

  return (
    <AlertContext.Provider
      value={{
        activeAlerts,
        recentAlerts,
        wsConnected,
        soundEnabled,
        voiceEnabled,
        highRiskAlarmEnabled,
        audioUnlocked,
        audioBlockedNotice,
        panelOpen,
        setPanelOpen,
        previewEvidenceAlert,
        setPreviewEvidenceAlert,
        lastEventTick,
        toggleSound,
        toggleVoice,
        toggleHighRiskAlarm,
        testVoiceAnnouncement,
        testAlarmSound,
        acknowledgeAlert,
        acknowledgeAll,
        refreshAlerts,
      }}
    >
      {children}
    </AlertContext.Provider>
  );
}

export function useAlerts() {
  const ctx = useContext(AlertContext);
  if (!ctx) {
    throw new Error("useAlerts must be used within AlertProvider");
  }
  return ctx;
}
