import { describe, expect, it } from "vitest";
import { ACLS_DRILL_BANK, ACLS_DRILL_QUESTIONS_PER_RUN, ACLS_DRILL_ROLES, drillBankByRole, pickDrillQuestions, scoreDrill } from "./acls-role-drills";
import { SIMULATION_WORLD_ROLES } from "./simulation-world";

describe("ACLS role drills", () => {
  it("covers every non-leader simulation role", () => {
    expect([...ACLS_DRILL_ROLES].sort()).toEqual(SIMULATION_WORLD_ROLES.filter((r) => r !== "team_leader").sort());
  });
  it("has a valid, well-formed bank", () => {
    const ids = new Set<string>();
    for (const item of ACLS_DRILL_BANK) {
      expect(ids.has(item.id)).toBe(false); ids.add(item.id);
      expect(item.options.length).toBeGreaterThanOrEqual(3);
      expect(item.correct).toBeGreaterThanOrEqual(0); expect(item.correct).toBeLessThan(item.options.length);
      expect(item.why.length).toBeGreaterThan(10);
    }
    for (const role of ACLS_DRILL_ROLES) expect(drillBankByRole(role).length).toBeGreaterThanOrEqual(ACLS_DRILL_QUESTIONS_PER_RUN);
  });
  it("picks the same questions for the same seed and varies by seed", () => {
    const a = pickDrillQuestions("scribe", 7).map((x) => x.id), b = pickDrillQuestions("scribe", 7).map((x) => x.id);
    expect(a).toEqual(b); expect(a).toHaveLength(ACLS_DRILL_QUESTIONS_PER_RUN);
    expect(new Set(a).size).toBe(a.length);
    expect([1, 2, 3, 4, 5].some((s) => pickDrillQuestions("scribe", s).map((x) => x.id).join() !== a.join())).toBe(true);
  });
  it("shuffles options but keeps the right answer text correct", () => {
    for (const seed of [1, 2, 3]) for (const item of pickDrillQuestions("compressor_1", seed)) {
      const original = ACLS_DRILL_BANK.find((x) => x.id === item.id)!;
      expect(item.options[item.correct]).toBe(original.options[original.correct]);
      expect([...item.options].sort()).toEqual([...original.options].sort());
    }
  });
  it("scores and passes at 5 of 6", () => {
    const qs = pickDrillQuestions("iv_io_meds", 3);
    const all = Object.fromEntries(qs.map((x) => [x.id, x.correct]));
    expect(scoreDrill(qs, all).passed).toBe(true);
    const one = { ...all, [qs[0].id]: (qs[0].correct + 1) % qs[0].options.length };
    expect(scoreDrill(qs, one)).toMatchObject({ correct: 5, passed: true });
    const two = { ...one, [qs[1].id]: (qs[1].correct + 1) % qs[1].options.length };
    expect(scoreDrill(qs, two).passed).toBe(false);
  });
});
