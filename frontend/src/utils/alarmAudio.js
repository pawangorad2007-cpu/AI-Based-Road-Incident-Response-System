// Web Audio API synthesizer for incident alarm sounds (works offline, respects autoplay policy).

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function isAudioUnlocked() {
  const ctx = getAudioContext();
  return Boolean(ctx && ctx.state === "running");
}

export async function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx.state === "running";
  } catch {
    return false;
  }
}

function scheduleTone(ctx, startOffsetSec, freqHz, durationSec, peakGain = 0.22, type = "sine") {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqHz, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Plays a severity-appropriate alarm pattern if browser audio is unlocked.
 * Returns { played: boolean, blockedByAutoplay: boolean }.
 */
export async function playAlarmForSeverity(severity = "Medium") {
  const ctx = getAudioContext();
  if (!ctx) return { played: false, blockedByAutoplay: false };

  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return { played: false, blockedByAutoplay: true };
    }
  }

  if (ctx.state !== "running") {
    return { played: false, blockedByAutoplay: true };
  }

  const level = String(severity || "Medium").toLowerCase();
  if (level === "high") {
    // Urgent 3-pulse dual-tone emergency warning
    scheduleTone(ctx, 0.0, 880, 0.18, 0.26, "triangle");
    scheduleTone(ctx, 0.22, 660, 0.18, 0.26, "triangle");
    scheduleTone(ctx, 0.44, 880, 0.22, 0.28, "triangle");
  } else if (level === "medium") {
    // Double warning beep
    scheduleTone(ctx, 0.0, 620, 0.16, 0.20, "sine");
    scheduleTone(ctx, 0.22, 620, 0.18, 0.20, "sine");
  } else {
    // Gentle single low-severity alert chime
    scheduleTone(ctx, 0.0, 480, 0.20, 0.15, "sine");
  }
  return { played: true, blockedByAutoplay: false };
}

/** Longer emergency pattern, reserved for explicitly enabled high severity alerts. */
export async function playHighRiskAlarm() {
  const ctx = getAudioContext();
  if (!ctx) return { played: false, blockedByAutoplay: false };
  if (ctx.state === "suspended") {
    try { await ctx.resume(); } catch { return { played: false, blockedByAutoplay: true }; }
  }
  if (ctx.state !== "running") return { played: false, blockedByAutoplay: true };
  for (let cycle = 0; cycle < 3; cycle += 1) {
    const offset = cycle * 0.82;
    scheduleTone(ctx, offset, 880, 0.26, 0.34, "square");
    scheduleTone(ctx, offset + 0.28, 660, 0.26, 0.34, "square");
    scheduleTone(ctx, offset + 0.56, 880, 0.20, 0.34, "square");
  }
  return { played: true, blockedByAutoplay: false };
}
