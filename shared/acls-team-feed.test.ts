import { describe, expect, it } from "vitest";
import { buildTeamFeed } from "./acls-team-feed";

const ev = (timestamp: number, type: string, code = type) => ({ timestamp, type, code, codes: [code], judgement: "ok", description: type, neutralText: type, correct: true }) as any;
const st = (events: any[], elapsed: number, cpr = true, phase = "cardiac_arrest") => ({ events, elapsedSeconds: elapsed, environment: { cprActive: cpr } as any, patient: { phase } as any });

describe("ACLS team feed", () => {
  it("reports actions in time order", () => {
    const f = buildTeamFeed(st([ev(10, "cpr"), ev(30, "defibrillation")], 40));
    expect(f.map((l) => l.who)).toEqual(["Compressor", "Defibrillator"]);
    expect(f[1].text).toContain("Shock 1");
  });
  it("scribe gives the epinephrine window and counts doses", () => {
    const f = buildTeamFeed(st([ev(10, "cpr"), ev(60, "medication", "medication.epinephrine")], 70));
    expect(f.find((l) => l.who === "Scribe")!.text).toContain("Next due 04:00 to 06:00");
    expect(f.find((l) => l.who === "IV/IO")!.text).toContain("dose 1");
  });
  it("calls the two-minute rhythm check while CPR runs, but not otherwise", () => {
    expect(buildTeamFeed(st([ev(5, "cpr")], 130)).some((l) => l.urgent && l.text.includes("Rhythm check is due"))).toBe(true);
    expect(buildTeamFeed(st([ev(5, "cpr")], 60)).some((l) => l.urgent)).toBe(false);
    expect(buildTeamFeed(st([ev(5, "cpr")], 300, false)).some((l) => l.urgent)).toBe(false);
  });
  it("never tells the leader which treatment to choose", () => {
    const text = buildTeamFeed(st([ev(5, "cpr"), ev(20, "defibrillation")], 200)).map((l) => l.text).join(" ").toLowerCase();
    expect(text).not.toMatch(/should (shock|give)|you need to|recommend/);
  });
});
