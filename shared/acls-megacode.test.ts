import { describe, expect, it } from "vitest";
import { ADULT_ACLS_SCENARIOS } from "./adult-acls-simulation-world";
import { buildMegacode, isMegacodeSequence, megacodeVerdict } from "./acls-megacode";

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
  it("passes on a 70% average with no critical error, so one weaker patient can be carried", () => {
    const r = (score: number, criticalFailures = 0) => ({ scenarioId: "x", score, criticalFailures });
    expect(megacodeVerdict([r(90), r(80), r(100)]).passed).toBe(true);
    // 100, 100, 60 averages 87: passes under the average rule (it failed under the old per-patient floor).
    expect(megacodeVerdict([r(100), r(100), r(60)])).toMatchObject({ passed: true, average: 87 });
    expect(megacodeVerdict([r(70), r(70), r(70)]).passed).toBe(true);
    expect(megacodeVerdict([r(80), r(70), r(55)])).toMatchObject({ passed: false, average: 68 });
    expect(megacodeVerdict([r(100), r(100, 1), r(100)]).passed).toBe(false);
    expect(megacodeVerdict([r(100)]).passed).toBe(false);
  });
  it("recognises only sequences the megacode can produce", () => {
    for (let seed = 1; seed < 100; seed++) expect(isMegacodeSequence(buildMegacode(seed))).toBe(true);
    expect(isMegacodeSequence(["vf-pulseless-vt", "pea", "tamponade-arrest"])).toBe(false);
    expect(isMegacodeSequence(["unstable-bradycardia", "pea"])).toBe(false);
    expect(isMegacodeSequence(["tamponade-arrest", "pea", "unstable-bradycardia"])).toBe(false);
  });
});
