import { describe, expect, it } from "vitest";
import { NRP_MODULES, NRP_CONTENT_VERSION } from "./nrp-modules-data";
import { PALS_MODULES, PALS_CONTENT_VERSION } from "./pals-modules-data";
import { NRP_SUMMATIVE_QUESTIONS } from "./nrp-summative-bank";
import { PALS_2025_SUMMATIVE_QUESTIONS } from "./pals-2025-summative-bank";

const flat = (mods: readonly any[]) =>
  mods
    .flatMap((m) => [m.title, m.description, m.content, ...m.sections.map((s: any) => s.content)])
    .join("\n");

describe("course content structure", () => {
  for (const [name, mods] of [
    ["NRP", NRP_MODULES],
    ["PALS", PALS_MODULES],
  ] as const) {
    it(`${name}: module and section orders are contiguous and every correct answer is one of the options`, () => {
      mods.forEach((m: any, i: number) => {
        expect(m.order).toBe(i + 1);
        m.sections.forEach((s: any, j: number) => {
          expect(s.order).toBe(j + 1);
          expect(s.content.length).toBeGreaterThan(80);
        });
        m.quiz.questions.forEach((q: any, k: number) => {
          expect(q.order).toBe(k + 1);
          const opts = JSON.parse(q.options) as string[];
          expect(opts).toContain(q.correctAnswer);
          expect(new Set(opts).size).toBe(opts.length);
          expect(q.explanation.length).toBeGreaterThan(10);
        });
        expect(m.quiz.questions.length).toBeGreaterThanOrEqual(3);
      });
    });
  }
  it("versions are set", () => {
    expect(NRP_CONTENT_VERSION).toBe("2025-aha-aap-v2");
    expect(PALS_CONTENT_VERSION).toBe("2025-aha-aap-v2");
  });
});

describe("NRP content matches the 2025 AHA/AAP neonatal guideline", () => {
  const text = flat(NRP_MODULES);
  const exam = JSON.stringify(NRP_SUMMATIVE_QUESTIONS);
  it("teaches the 20-minute redirection, 60-second cord, 30-100% oxygen start and 3 mL flush", () => {
    expect(text).toContain("20 minutes");
    expect(text).toMatch(/60 seconds/);
    expect(text).toMatch(/30% to 100%|30 to 100%/);
    expect(text).toContain("3 mL");
  });
  it("does not teach superseded points", () => {
    expect(text).not.toMatch(/10 minutes of (resuscitation|absent)/i);
    expect(text).not.toMatch(/40 to 60 breaths|40-60 breaths/i);
    expect(exam).not.toMatch(/10 minutes of (absent|asystole)|discontinu\w* (at|after) 10 minutes/i);
  });
});

describe("PALS content matches the 2025 AHA/AAP paediatric guideline", () => {
  const text = flat(PALS_MODULES);
  const exam = JSON.stringify(PALS_2025_SUMMATIVE_QUESTIONS);
  it("teaches the corrected points", () => {
    expect(text).toMatch(/10 or 20 mL\/kg/);
    expect(text).toMatch(/5 back blows/);
    expect(text).toMatch(/0\.5 to 1 J\/kg/);
    expect(text).toMatch(/94% to 99%/);
    expect(text).toMatch(/continuous EEG/i);
    expect(text).toMatch(/epinephrine or norepinephrine/i);
  });
  it("does not teach superseded or incorrect points", () => {
    expect(text).not.toMatch(/introduced (as a sixth link )?in 2025/i);
    expect(text).not.toMatch(/two-finger technique is (used|recommended for infants)/i);
    expect(text).not.toMatch(/1 to 2 J\/kg/);
    expect(exam).not.toMatch(/20 mL\/kg is the standard/i);
    expect(exam).not.toMatch(/Rule of 60/);
  });
});
