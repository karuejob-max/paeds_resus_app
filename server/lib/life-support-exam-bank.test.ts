import { describe, expect, it } from "vitest";
import { EXAM_COURSES, EXAM_QUESTIONS_PER_ATTEMPT, LIFE_SUPPORT_EXAM_BANK, drawQuestions, markAttempt } from "./life-support-exam-bank";

describe("life support exam banks", () => {
  it("has a full, well-formed bank for every course", () => {
    const ids = new Set<string>();
    for (const course of EXAM_COURSES) {
      const qs = LIFE_SUPPORT_EXAM_BANK.filter((q) => q.course === course);
      expect(qs.length, course).toBeGreaterThanOrEqual(EXAM_QUESTIONS_PER_ATTEMPT + 5);
      for (const q of qs) {
        expect(ids.has(q.id), q.id).toBe(false);
        ids.add(q.id);
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size, q.id).toBe(4);
        expect([0, 1, 2, 3]).toContain(q.answer);
        expect(q.stem.length).toBeGreaterThan(10);
        expect(q.explanation.length).toBeGreaterThan(10);
      }
    }
  });
  it("does not put every right answer in one position", () => {
    for (const course of ["pals", "nrp", "hs"] as const) {
      const positions = new Set(LIFE_SUPPORT_EXAM_BANK.filter((q) => q.course === course).map((q) => q.answer));
      expect(positions.size, course).toBe(4);
    }
  });
  it("draws only the asked course and marks a perfect attempt as passed", () => {
    for (const course of EXAM_COURSES) {
      const drawn = drawQuestions(course);
      expect(drawn).toHaveLength(EXAM_QUESTIONS_PER_ATTEMPT);
      expect(drawn.every((q) => q.course === course)).toBe(true);
      const answers = Object.fromEntries(drawn.map((q) => [q.id, q.answer]));
      expect(markAttempt(drawn.map((q) => q.id), answers).passed).toBe(true);
    }
  });
});
