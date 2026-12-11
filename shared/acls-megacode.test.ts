import { describe, expect, it } from "vitest";
import { ADULT_ACLS_SCENARIOS } from "./adult-acls-simulation-world";
import { buildMegacode, megacodeVerdict } from "./acls-megacode";

describe("ACLS megacode", () => {
  it("always picks three real, different patients, reproducibly", () => {
    const ids = new Set(ADULT_ACLS_SCENARIOS.map((s) => s.id as string));
    for (let seed = 1; seed < 200; seed++) {
      const m = buildMegacode(seed);
      expect(m).toHaveLength(3);
      expect(new Set(m).size).toBe(3);
      m.forEach((id) => expect(ids.has(id)).toBe(true));
      expect(buildMegacode(seed)).toEqual(m);
    }
  });
  it("covers a variety of sequences", () => {
    const seen = new Set(Array.from({ length: 200 }, (_, i) => buildMegacode(i).join()));
    expect(seen.size).toBeGreaterThan(30);
  });
  it("passes only when every patient reaches the mark, with no critical error", () => {
    expect(megacodeVerdict([{ scenarioId: "a", score: 90, criticalFailures: 0 }, { scenarioId: "b", score: 80, criticalFailures: 0 }, { scenarioId: "c", score: 100, criticalFailures: 0 }]).passed).toBe(true);
    expect(megacodeVerdict([{ scenarioId: "a", score: 100, criticalFailures: 0 }, { scenarioId: "b", score: 100, criticalFailures: 1 }, { scenarioId: "c", score: 100, criticalFailures: 0 }]).passed).toBe(false);
    expect(megacodeVerdict([{ scenarioId: "a", score: 100, criticalFailures: 0 }, { scenarioId: "b", score: 100, criticalFailures: 0 }, { scenarioId: "c", score: 60, criticalFailures: 0 }]).passed).toBe(false);
    expect(megacodeVerdict([{ scenarioId: "a", score: 100, criticalFailures: 0 }]).passed).toBe(false);
  });
});
