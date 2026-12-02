import { describe, expect, it } from "vitest";
import { alarmLevel, ecgSample } from "./acls-ecg";

const range = (rhythm: any, hr: number, secs = 6) => { let min = 9, max = -9; for (let t = 0; t < secs; t += 0.01) { const v = ecgSample(rhythm, t, hr); min = Math.min(min, v); max = Math.max(max, v); } return { min, max, amp: max - min }; };
const peaks = (rhythm: any, hr: number, secs = 10) => { let n = 0, prev = 0, up = false; for (let t = 0; t < secs; t += 0.005) { const v = ecgSample(rhythm, t, hr); if (v > 0.7 && !up) { n++; up = true; } if (v < 0.4) up = false; prev = v; } return n; };

describe("ACLS ECG model", () => {
  it("is deterministic", () => { expect(ecgSample("sinus_rhythm", 1.234, 80)).toBe(ecgSample("sinus_rhythm", 1.234, 80)); });
  it("draws asystole as near-flat and VF as chaotic with real amplitude", () => {
    expect(range("asystole", 0).amp).toBeLessThan(0.1);
    expect(range("ventricular_fibrillation", 0).amp).toBeGreaterThan(0.6);
  });
  it("shows QRS peaks at about the heart rate", () => {
    expect(peaks("sinus_rhythm", 60)).toBeGreaterThanOrEqual(9);
    expect(peaks("sinus_rhythm", 60)).toBeLessThanOrEqual(11);
    expect(peaks("sinus_tachycardia", 120)).toBeGreaterThan(peaks("sinus_rhythm", 60) * 1.7);
  });
  it("keeps every rhythm bounded", () => {
    for (const r of ["sinus_rhythm", "sinus_bradycardia", "sinus_tachycardia", "complete_heart_block", "supraventricular_tachycardia", "atrial_fibrillation", "atrial_flutter", "ventricular_tachycardia", "ventricular_fibrillation", "pulseless_electrical_activity", "asystole"]) {
      const { min, max } = range(r, 90); expect(min).toBeGreaterThan(-2); expect(max).toBeLessThan(2);
    }
  });
  it("alarms red for arrest rhythms and amber for low saturation", () => {
    expect(alarmLevel({ rhythm: "asystole", heartRate: 0, spo2: 0, systolicBp: 0 })).toBe("red");
    expect(alarmLevel({ rhythm: "sinus_rhythm", heartRate: 80, spo2: 85, systolicBp: 120 })).toBe("amber");
    expect(alarmLevel({ rhythm: "sinus_rhythm", heartRate: 80, spo2: 97, systolicBp: 120 })).toBe("none");
  });
});
