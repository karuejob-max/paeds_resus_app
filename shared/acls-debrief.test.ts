import { describe, expect, it } from "vitest";
import { buildDebrief } from "./acls-debrief";

const ev = (timestamp: number, type: string, o: Record<string, unknown> = {}) => ({ timestamp, type, code: type, codes: [type], judgement: "ok", description: type, neutralText: type, correct: true, ...o }) as any;
const base = { patient: {} as any, criticalFailures: [] as string[], elapsedSeconds: 60 };

describe("ACLS debrief", () => {
  it("praises a clean run and reports timings", () => {
    const d = buildDebrief({ state: { ...base, events: [ev(5, "assessment"), ev(20, "defibrillation"), ev(40, "reassessment")] }, breakdown: { assessment: true, indicatedAction: true, reassessment: true, safeEndState: true, score: 100 }, score: 100 });
    expect(d.headline).toMatch(/Textbook/);
    expect(d.timeToFirstAssessment).toBe(5); expect(d.timeToFirstTreatment).toBe(20);
    expect(d.checks.every((c) => c.met)).toBe(true); expect(d.nextTime).toEqual([]);
  });
  it("coaches when steps were missed", () => {
    const d = buildDebrief({ state: { ...base, events: [ev(10, "epinephrine", { judgement: "poor_choice", correct: false })] }, breakdown: { assessment: false, indicatedAction: false, reassessment: false, safeEndState: false, poorChoices: ["Epinephrine before assessment"], score: 30 }, score: 30 });
    expect(d.headline).toMatch(/Not cleared/);
    expect(d.nextTime.join(" ")).toMatch(/assessing rhythm/); expect(d.nextTime.join(" ")).toMatch(/Avoid: Epinephrine/);
    expect(d.moments[0].tone).toBe("warn");
  });
  it("handles patient death and critical errors", () => {
    const d = buildDebrief({ state: { ...base, criticalFailures: ["x"], events: [ev(30, "patient_death", { judgement: "critical", correct: false })] }, breakdown: {}, score: 20 });
    expect(d.headline).toMatch(/did not survive/);
    expect(d.checks.find((c) => c.id === "critical")!.met).toBe(false);
    expect(d.moments[0].tone).toBe("bad");
  });
  it("ignores clock-tick noise", () => {
    expect(buildDebrief({ state: { ...base, events: [ev(1, "time_advanced")] } }).moments).toEqual([]);
  });
});
