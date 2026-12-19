import { describe, expect, it } from "vitest";
import { buildCourseJourney } from "../../shared/training-journey";
import { buildNextStepNudge, pickNextStep } from "./next-step-nudges";

const base = { proofVerified: false, proofSubmitted: false, blsCognitiveComplete: true, phase2Done: 0, phase2Total: 0, phase2Complete: false, phase3Complete: false, finalExamVerified: false };

describe("next-step nudges", () => {
  it("names the first unfinished course with a step the learner can take", () => {
    const bls = buildCourseJourney({ ...base, course: "bls", cognitiveComplete: false });
    const step = pickNextStep([bls]);
    expect(step?.label).toBe("Continue BLS coursework");
    expect(step?.destination).toBe("/micro-course/bls?programType=bls");
  });
  it("skips a course that is only waiting on verification, and a finished one", () => {
    const waiting = buildCourseJourney({ ...base, course: "acls", cognitiveComplete: true, proofSubmitted: true });
    expect(waiting.next).toBeNull();
    const done = buildCourseJourney({ ...base, course: "bls", cognitiveComplete: true, phase3Complete: true });
    expect(pickNextStep([waiting, done])).toBeNull();
  });
  it("falls through to the next course when the first has nothing to do", () => {
    const waiting = buildCourseJourney({ ...base, course: "acls", cognitiveComplete: true, proofSubmitted: true });
    const pals = buildCourseJourney({ ...base, course: "pals", cognitiveComplete: false });
    expect(pickNextStep([waiting, pals])?.journey.course).toBe("pals");
  });
  it("builds a warm message with an absolute link and no blame", () => {
    const j = buildCourseJourney({ ...base, course: "bls", cognitiveComplete: true, phase2Total: 3, phase2Done: 1 });
    const step = pickNextStep([j])!;
    const m = buildNextStepNudge("Jane Wanjiru", step, "https://www.paedsresus.com/");
    expect(m.link).toBe("https://www.paedsresus.com/bls-practice");
    expect(m.text).toContain("Hello Jane");
    expect(m.text).toContain("reply to this email");
    expect(m.subject).toContain("BLS");
  });
  it("tells a BLS learner they can say they did BLS elsewhere, with a link to the dashboard card", () => {
    const j = buildCourseJourney({ ...base, course: "bls", cognitiveComplete: false });
    const m = buildNextStepNudge("Jane Wanjiru", pickNextStep([j])!, "https://www.paedsresus.com/");
    expect(m.text).toContain("Already did BLS somewhere else?");
    expect(m.text).toContain("https://www.paedsresus.com/learner-dashboard#bls-done-elsewhere");
    expect(m.html).toContain('href="https://www.paedsresus.com/learner-dashboard#bls-done-elsewhere"');
    // It asks for no card or code.
    expect(m.text).not.toMatch(/card number|card code|send us your card/i);
  });
  it("leaves the option out of an ACLS reminder", () => {
    const j = buildCourseJourney({ ...base, course: "acls", cognitiveComplete: false });
    const m = buildNextStepNudge("Jane Wanjiru", pickNextStep([j])!, "https://www.paedsresus.com");
    expect(m.text).not.toContain("somewhere else");
    expect(m.html).not.toContain("bls-done-elsewhere");
  });
});
