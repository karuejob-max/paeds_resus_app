import type { AdultAclsRhythm } from "./adult-acls-simulation-world";

/** Pure ECG model for the monitor display. Output is roughly -1..1; presentation only, never used for scoring. */
const g = (x: number, mu: number, sd: number, a: number) => a * Math.exp(-((x - mu) ** 2) / (2 * sd * sd));

/** One normal beat across phase 0..1: P wave, QRS, T wave. */
export function beat(phase: number, o: { p?: boolean; wide?: boolean } = {}): number {
  const qrsW = o.wide ? 0.035 : 0.012;
  return (o.p === false ? 0 : g(phase, 0.16, 0.025, 0.14)) - g(phase, 0.3 - qrsW, qrsW * 0.8, 0.12) + g(phase, 0.3, qrsW, 1) - g(phase, 0.3 + qrsW, qrsW * 0.8, 0.22) + g(phase, 0.55, o.wide ? 0.07 : 0.045, o.wide ? -0.35 : 0.28);
}

const noise = (t: number, seed: number) => (Math.sin(t * 91.3 + seed) + Math.sin(t * 57.7 + seed * 2) + Math.sin(t * 143.1 + seed * 3)) / 3;

export function isOrganised(rhythm: AdultAclsRhythm) { return !["ventricular_fibrillation", "asystole"].includes(rhythm); }

/** ECG value at time t (seconds) for a rhythm at a given rate (beats/min). */
export function ecgSample(rhythm: AdultAclsRhythm, t: number, hr: number): number {
  const rate = Math.max(20, Math.min(260, hr || 60));
  const period = 60 / rate;
  const phase = (t % period) / period;
  switch (rhythm) {
    case "asystole": return 0.02 * noise(t, 1);
    case "ventricular_fibrillation": return 0.55 * Math.sin(t * 2 * Math.PI * 4.3) * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 0.7)) + 0.25 * Math.sin(t * 2 * Math.PI * 7.1 + 1) + 0.03 * noise(t, 2);
    case "ventricular_tachycardia": return 0.9 * Math.sin(2 * Math.PI * (Math.max(rate, 150) / 60) * t) + 0.12 * Math.sin(2 * Math.PI * (Math.max(rate, 150) / 30) * t);
    case "polymorphic_vt": { const env = 0.35 + 0.65 * Math.abs(Math.sin(t * 2 * Math.PI * 0.45)); return env * Math.sin(2 * Math.PI * (Math.max(rate, 180) / 60) * t); }
    case "atrial_fibrillation": {
      // Irregular R-R: jitter the beat clock; no P wave, fibrillatory baseline.
      const k = Math.floor(t / period); const jitter = 0.35 * period * (Math.sin(k * 12.9898) * 0.5);
      const tt = t - jitter; const ph = ((tt % period) + period) % period / period;
      return beat(ph, { p: false }) + 0.05 * Math.sin(t * 2 * Math.PI * 6.2) + 0.02 * noise(t, 3);
    }
    case "atrial_flutter": { const saw = 1 - ((t * 5) % 1); return 0.18 * saw - 0.09 + (Math.floor(t * 2 * rate / 60 / 2) % 1 === 0 ? g(phase, 0.3, 0.012, 0.9) : 0); }
    case "complete_heart_block": {
      const pPhase = (t % (60 / 80)) / (60 / 80); const vRate = Math.min(rate, 45); const vp = (t % (60 / vRate)) / (60 / vRate);
      return g(pPhase, 0.5, 0.03, 0.14) + beat(vp, { p: false, wide: true });
    }
    case "supraventricular_tachycardia": return beat(phase, { p: false }) * 0.9;
    case "pulseless_electrical_activity": case "sinus_bradycardia": case "sinus_tachycardia": case "sinus_rhythm": default: return beat(phase);
  }
}

/** Alarm state for the monitor: red for arrest rhythms, amber for dangerous rates or low SpO2. */
export function alarmLevel(p: { rhythm: AdultAclsRhythm; heartRate: number; spo2: number; systolicBp: number }): "none" | "amber" | "red" {
  if (["ventricular_fibrillation", "asystole", "ventricular_tachycardia", "polymorphic_vt"].includes(p.rhythm)) return "red";
  if (p.spo2 < 90 || p.systolicBp < 90 || p.heartRate < 50 || p.heartRate > 150) return "amber";
  return "none";
}
