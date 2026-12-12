import { describe, expect, it } from "vitest";
import { buildCourseJourney, type CourseJourneyInput } from "./training-journey";

const base: CourseJourneyInput = { course: "acls", cognitiveComplete: false, proofVerified: false, proofSubmitted: false, blsCognitiveComplete: true, phase2Done: 0, phase2Total: 5, phase2Complete: false, phase3Complete: false, finalExamVerified: false };

describe("buildCourseJourney", () => {
  it("starts with the coursework", () => {
    const j = buildCourseJourney(base);
    expect(j.percentComplete).toBe(0);
    expect(j.next?.destination).toBe("/micro-course/acls?programType=acls");
    expect(j.steps.find(s => s.key === "phase_2")?.status).toBe("locked");
  });
  it("asks for the AHA certificates, then waits for verification", () => {
    const j = buildCourseJourney({ ...base, cognitiveComplete: true });
    expect(j.next?.destination).toBe("/aha-courses#aha-prework-acls");
    expect(j.steps.find(s => s.key === "phase_2")?.status).toBe("locked");
    expect(buildCourseJourney({ ...base, cognitiveComplete: true, proofSubmitted: true }).next).toBeNull();
  });
  it("sends a Phase 1 graduate to their own course's simulations, not the hub", () => {
    const j = buildCourseJourney({ ...base, cognitiveComplete: true, proofVerified: true, phase2Done: 2 });
    expect(j.next?.destination).toBe("/simulation-hub?pathway=acls");
    expect(j.percentComplete).toBe(30 + 16);
  });
  it("opens booking only after Phase 2, and the exam too", () => {
    const j = buildCourseJourney({ ...base, cognitiveComplete: true, proofVerified: true, phase2Done: 5, phase2Complete: true });
    expect(j.next?.destination).toBe("/aha-book-session");
    expect(j.steps.find(s => s.key === "final_exam")?.status).toBe("optional");
    const early = buildCourseJourney({ ...base, cognitiveComplete: true, proofVerified: true });
    expect(early.steps.find(s => s.key === "final_exam")?.status).toBe("locked");
  });
  it("reaches 100% on Phase 3 without the AHA exam", () => {
    const j = buildCourseJourney({ ...base, cognitiveComplete: true, proofVerified: true, phase2Done: 5, phase2Complete: true, phase3Complete: true });
    expect(j.percentComplete).toBe(100);
  });
  it("BLS has no AHA certificates but now has Phase 2, which points to the BLS simulations", () => {
    const j = buildCourseJourney({ ...base, course: "bls", phase2Total: 4, cognitiveComplete: true });
    expect(j.steps.map(s => s.key)).toEqual(["phase_1", "phase_2", "phase_3"]);
    expect(j.next?.destination).toBe("/bls-practice");
    const done = buildCourseJourney({ ...base, course: "bls", phase2Total: 4, phase2Done: 4, phase2Complete: true, cognitiveComplete: true });
    expect(done.next?.destination).toBe("/aha-book-session");
  });
  it("holds ACLS or PALS booking until BLS Phase 2 is done", () => {
    const ready = { ...base, cognitiveComplete: true, proofVerified: true, phase2Done: 5, phase2Complete: true };
    const waiting = buildCourseJourney({ ...ready, blsPhase2Complete: false });
    expect(waiting.next?.destination).toBe("/bls-practice");
    expect(waiting.steps.find(s => s.key === "phase_3")?.status).toBe("locked");
    expect(waiting.steps.find(s => s.key === "phase_3")?.detail).toContain("BLS Phase 2");
    expect(buildCourseJourney({ ...ready, blsPhase2Complete: true }).next?.destination).toBe("/aha-book-session");
    expect(buildCourseJourney({ ...ready, course: "pals", blsPhase2Complete: false }).next?.destination).toBe("/bls-practice");
    // Unknown (left out) behaves as before, and a learner already signed off for Phase 3 is never sent back.
    expect(buildCourseJourney(ready).next?.destination).toBe("/aha-book-session");
    expect(buildCourseJourney({ ...ready, phase3Complete: true, blsPhase2Complete: false }).steps.find(s => s.key === "phase_3")?.status).toBe("complete");
  });
});
