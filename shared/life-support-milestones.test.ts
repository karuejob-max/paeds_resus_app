import { describe, expect, it } from "vitest";
import { buildCourseJourney, type CourseJourneyInput } from "./training-journey";
import { buildStageEmail, completedStagesFromJourneys, overallNextStep } from "./life-support-milestones";

const base: CourseJourneyInput = { course: "bls", cognitiveComplete: false, proofVerified: false, proofSubmitted: false, blsCognitiveComplete: true, phase2Done: 0, phase2Total: 4, phase2Complete: false, phase3Complete: false, finalExamVerified: false };
const d = (s: string) => new Date(`${s}T09:00:00+03:00`);

describe("stage emails", () => {
  it("lists completed stages with dates and links to BLS simulations before anything in ACLS", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true });
    const acls = buildCourseJourney({ ...base, course: "acls", cognitiveComplete: true, proofVerified: true, phase2Total: 5, blsPhase2Complete: false });
    expect(completedStagesFromJourneys([acls, bls])).toEqual([{ course: "bls", stage: "phase_1" }, { course: "acls", stage: "phase_1" }]);
    const msg = buildStageEmail({
      name: "Grace Wanjiru", journeys: [bls, acls], kind: "catchup", newlyCompleted: [], baseUrl: "https://www.paedsresus.com/",
      completed: [{ course: "bls", stage: "phase_1", completedAt: d("2026-11-03") }, { course: "acls", stage: "phase_1", completedAt: null }],
    });
    expect(msg.text).toContain("Hello Grace,");
    expect(msg.text).toContain("Phase 1: online coursework: completed 3 Nov 2026");
    expect(msg.text).toContain("completed earlier");
    expect(msg.nextLink).toBe("https://www.paedsresus.com/bls-practice");
    expect(msg.text).toContain("BLS Phase 1 and 2, then ACLS Phase 1 and 2");
    expect(msg.html).not.toContain("<script");
  });
  it("sends a learner ready for Phase 3 to choose their days, and congratulates the new stage in the subject", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true, phase2Done: 4, phase2Complete: true });
    expect(overallNextStep([bls])?.isPhase3).toBe(true);
    const msg = buildStageEmail({
      name: "", journeys: [bls], kind: "stage", newlyCompleted: [{ course: "bls", stage: "phase_2" }], baseUrl: "https://x.test",
      completed: [{ course: "bls", stage: "phase_1", completedAt: d("2026-11-03") }, { course: "bls", stage: "phase_2", completedAt: d("2026-12-10") }],
    });
    expect(msg.subject).toBe("Well done: you have finished BLS Phase 2");
    expect(msg.nextLink).toBe("https://x.test/aha-book-session#availability");
    expect(msg.text).toContain("Hello there,");
    expect(msg.text).toContain("several days");
  });
  it("says when we are checking certificates instead of giving a link", () => {
    const acls = buildCourseJourney({ ...base, course: "acls", cognitiveComplete: true, proofSubmitted: true, phase2Total: 5 });
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true, phase2Done: 4, phase2Complete: true, phase3Complete: true });
    const msg = buildStageEmail({ name: "A", journeys: [bls, acls], kind: "catchup", newlyCompleted: [], baseUrl: "https://x.test", completed: [{ course: "bls", stage: "phase_3", completedAt: null }] });
    expect(msg.nextLink).toBeNull();
    expect(msg.text).toContain("with us for checking");
  });
  it("offers the Life Support final exam to ILSP learners after Phase 2", () => {
    const acls = buildCourseJourney({ ...base, course: "acls", cognitiveComplete: true, proofVerified: true, phase2Total: 5, phase2Done: 5, phase2Complete: true, phase3Complete: true, examTrack: "paeds_resus" });
    expect(acls.steps.find(s => s.key === "final_exam")?.label).toBe("Life Support final exam");
    expect(acls.next?.destination).toBe("/life-support-exam/acls");
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true, phase2Done: 4, phase2Complete: true, phase3Complete: true, examTrack: "paeds_resus" });
    expect(bls.next?.destination).toBe("/life-support-exam/bls");
    expect(buildCourseJourney({ ...base, cognitiveComplete: true, phase2Done: 4, phase2Complete: true, phase3Complete: true }).next).toBeNull();
  });
  it("asks for ACLS Phase 2 before the hands-on Phase 3 days", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true, phase2Done: 4, phase2Complete: true });
    const acls = buildCourseJourney({ ...base, course: "acls", cognitiveComplete: true, proofVerified: true, phase2Total: 5, phase2Done: 1, blsPhase2Complete: true });
    const next = overallNextStep([bls, acls]);
    expect(next?.course).toBe("acls");
    expect(next?.isPhase3).toBe(false);
    expect(overallNextStep([bls])?.isPhase3).toBe(true);
  });
});
