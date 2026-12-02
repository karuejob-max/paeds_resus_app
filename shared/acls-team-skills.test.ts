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
});
