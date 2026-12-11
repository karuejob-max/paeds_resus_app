import { describe, expect, it } from "vitest";
import {
  buildDebriefActions,
  computeResponseTiming,
  describeTiming,
  earliestDate,
  formatDebriefEvidence,
  namedDebriefOwners,
  structuredDebriefSchema,
} from "./iers-debrief";

const t0 = new Date("2026-12-10T10:00:00Z");
const at = (seconds: number) => new Date(t0.getTime() + seconds * 1000);
const base = {
  institutionId: 7,
  sourceType: "drill" as const,
  sourceId: 3,
  sourceLabel: 'drill "Night code"',
  ownerUserId: 11,
  createdByUserId: 11,
  now: t0,
};

describe("computeResponseTiming", () => {
  it("meets the target at exactly the target", () => {
    expect(computeResponseTiming(t0, at(180), 180)).toEqual({ targetSeconds: 180, responseSeconds: 180, metTarget: true });
  });
  it("misses the target when slower", () => {
    expect(computeResponseTiming(t0, at(241), 180).metTarget).toBe(false);
  });
  it("cannot judge without an arrival", () => {
    expect(computeResponseTiming(t0, null, 180)).toEqual({ targetSeconds: 180, responseSeconds: null, metTarget: null });
  });
  it("never reports a negative time", () => {
    expect(computeResponseTiming(t0, at(-30)).responseSeconds).toBe(0);
  });
});

describe("earliestDate", () => {
  it("ignores nulls and picks the earliest", () => {
    expect(earliestDate([null, at(90), at(30), undefined])).toEqual(at(30));
    expect(earliestDate([null])).toBeNull();
  });
});

describe("describeTiming", () => {
  it("reads in minutes and seconds", () => {
    expect(describeTiming(computeResponseTiming(t0, at(150)))).toBe("First responder in 2 min 30 s, within the 3 min target.");
    expect(describeTiming(computeResponseTiming(t0, at(300)))).toBe("First responder in 5 min, missed the 3 min target.");
  });
});

describe("buildDebriefActions", () => {
  const debrief = structuredDebriefSchema.parse({
    wentWell: ["CPR started fast"],
    improvements: [
      { title: "Restock infant BVM on Ward B", priority: "critical" },
      { title: "Label the oxygen key", detail: "Key not found for 2 minutes" },
    ],
  });

  it("creates one owned action per fix, due by priority", () => {
    const rows = buildDebriefActions({ ...base, debrief, timing: computeResponseTiming(t0, at(60)) });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ title: "Restock infant BVM on Ward B", priority: "critical", ownerUserId: 11, sourceType: "drill", sourceId: 3 });
    expect(rows[0].dueDate).toEqual(new Date("2026-12-17T10:00:00Z"));
    expect(rows[1].priority).toBe("medium");
    expect(rows[1].dueDate).toEqual(new Date("2027-01-09T10:00:00Z"));
    expect(rows[1].gapDescription).toContain("Key not found for 2 minutes");
  });

  it("adds a high-priority timing action when the target was missed", () => {
    const rows = buildDebriefActions({ ...base, debrief: structuredDebriefSchema.parse({}), timing: computeResponseTiming(t0, at(400)) });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ priority: "high", title: 'Response time over target in drill "Night code"' });
  });

  it("adds a timing action when no arrival was recorded", () => {
    const rows = buildDebriefActions({ ...base, debrief: structuredDebriefSchema.parse({}), timing: computeResponseTiming(t0, null) });
    expect(rows[0].title).toContain("not recorded");
  });

  it("gives each fix its named owner and the rest to the person closing", () => {
    const debrief = structuredDebriefSchema.parse({ improvements: [{ title: "Restock BVM", ownerUserId: 42 }, { title: "Fix pager" }] });
    const rows = buildDebriefActions({ ...base, debrief, timing: computeResponseTiming(t0, at(400)) });
    expect(rows.map(row => row.ownerUserId)).toEqual([42, 11, 11]);
  });

  it("creates nothing when on time and nothing to fix", () => {
    expect(buildDebriefActions({ ...base, debrief: structuredDebriefSchema.parse({}), timing: computeResponseTiming(t0, at(90)) })).toEqual([]);
  });
});

describe("formatDebriefEvidence", () => {
  it("includes timing, went well, fixes and action count", () => {
    const debrief = structuredDebriefSchema.parse({ wentWell: ["Clear leader"], improvements: [{ title: "Move the defibrillator" }] });
    const text = formatDebriefEvidence({ summary: "Ran well overall.", lessonsLearned: "Practise night calls.", timing: computeResponseTiming(t0, at(100)), debrief, actionCount: 1 });
    expect(text).toBe("Ran well overall. First responder in 1 min 40 s, within the 3 min target. Lessons learned: Practise night calls. Went well: Clear leader. To fix: Move the defibrillator. 1 action item created.");
  });
});

describe("namedDebriefOwners", () => {
  it("lists each other owner once", () => {
    const debrief = structuredDebriefSchema.parse({ improvements: [{ title: "One", ownerUserId: 42 }, { title: "Two", ownerUserId: 42 }, { title: "Three", ownerUserId: 11 }, { title: "Four" }] });
    expect(namedDebriefOwners(debrief, 11)).toEqual([42]);
  });
});
