import { describe, expect, it } from "vitest";
import { buildTeamSkills } from "./acls-team-skills";

const ev = (type: string, timestamp: number, extra: Record<string, unknown> = {}) => ({ type, timestamp, description: type, correct: true, ...extra }) as any;
const st = (events: any[], phase = "cardiac_arrest", criticalFailures: string[] = []) => ({ events, patient: { phase } as any, criticalFailures: criticalFailures as any });
const by = (s: ReturnType<typeof buildTeamSkills>, id: string) => s.find((x) => x.id === id)!;

describe("team skills", () => {
  it("rates a prompt, informed run as strong", () => {
    const s = buildTeamSkills(st([ev("assessment", 2), ev("cpr", 8), ev("cause_assessment", 20), ev("cause_treatment", 30), ev("reassessment", 40)]));
    expect(s.every((x) => x.rating === "strong")).toBe(true);
  });
  it("flags late CPR, blind cause treatment, repeated checks and critical errors", () => {
    const s = buildTeamSkills(st([ev("cause_treatment", 5), ev("reassessment", 10), ev("reassessment", 15), ev("reassessment", 20), ev("cpr", 60)], "cardiac_arrest", ["x"]));
    expect(by(s, "awareness").rating).toBe("needs_work");
    expect(by(s, "prioritising").rating).toBe("developing");
    expect(by(s, "decisiveness").rating).toBe("needs_work");
    expect(by(s, "safety").rating).toBe("needs_work");
  });
  it("omits prioritising when there was no arrest", () => {
    expect(buildTeamSkills(st([ev("assessment", 1), ev("oxygen", 5)], "stable")).some((x) => x.id === "prioritising")).toBe(false);
  });
  it("times CPR from the pulse check, not from the start of the case", () => {
    const s = buildTeamSkills(st([ev("assessment", 10, { code: "assessment.pulse" }), ev("cpr", 18)]));
    expect(by(s, "prioritising").rating).toBe("strong");
    expect(by(s, "prioritising").evidence).toContain("8s after the pulse check");
    const late = buildTeamSkills(st([ev("assessment", 10, { code: "assessment.pulse" }), ev("cpr", 40)]));
    expect(by(late, "prioritising").rating).toBe("developing");
  });
});

describe("listening to the team", () => {
  const ev = (type: string, code: string) => ({ timestamp: 5, type, code, codes: [code], judgement: "ok", description: "", neutralText: "", correct: true });
  const base = { events: [ev("assessment", "assessment.pulse")], patient: { phase: "stable" }, criticalFailures: [] } as never;
  it("adds nothing when nobody spoke up", () => {
    expect(buildTeamSkills(base, { voices: { heard: [], declined: [] } }).some((t) => t.id === "listening")).toBe(false);
    expect(buildTeamSkills(base).some((t) => t.id === "listening")).toBe(false);
  });
  it("is strong when the leader acted on every worry", () => {
    const l = buildTeamSkills(base, { voices: { heard: ["trachea"], declined: [] } }).find((t) => t.id === "listening")!;
    expect(l.rating).toBe("strong");
  });
  it("names the real finding that was set aside and never checked", () => {
    const l = buildTeamSkills(base, { voices: { heard: [], declined: ["trachea"] } }).find((t) => t.id === "listening")!;
    expect(l.rating).toBe("needs_work");
    expect(l.evidence).toContain("where the windpipe sits");
  });
  it("does not say a finding was missed when it was checked later", () => {
    const withLater = { ...(base as object), events: [ev("cause_assessment", "cause_assessment.trachea")] } as never;
    const l = buildTeamSkills(withLater, { voices: { heard: [], declined: ["trachea"] } }).find((t) => t.id === "listening")!;
    expect(l.evidence).not.toContain("never checked");
    expect(l.rating).toBe("needs_work");
  });

});
