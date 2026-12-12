import { describe, expect, it } from "vitest";
import { buildCourseJourney, type CourseJourneyInput } from "./training-journey";
import { buildStageEmail, completedStagesFromJourneys, overallNextStep, whereYouAre } from "./life-support-milestones";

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
  it("names only the finished course and never pushes a BLS-only buyer on to ACLS", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true, phase2Done: 4, phase2Complete: true, phase3Complete: true });
    const msg = buildStageEmail({ name: "B", journeys: [bls], kind: "catchup", newlyCompleted: [], baseUrl: "https://x.test", programme: "aha_direct", completed: [{ course: "bls", stage: "phase_3", completedAt: null }] });
    expect(msg.text).toContain("You have finished every stage of BLS. Your certificate is in My credentials.");
    expect(msg.text).not.toContain("every stage of your Life Support training");
    expect(msg.text).not.toContain("ACLS");
  });
  it("sends an AHA Direct BLS learner from Phase 2 straight to Phase 3 days, with the single-course order", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true, phase2Done: 4, phase2Complete: true });
    const msg = buildStageEmail({ name: "B", journeys: [bls], kind: "catchup", newlyCompleted: [], baseUrl: "https://x.test", programme: "aha_direct", completed: [{ course: "bls", stage: "phase_2", completedAt: null }] });
    expect(msg.nextLink).toBe("https://x.test/aha-book-session#availability");
    expect(msg.text).toContain("Your BLS course goes in this order: Phase 1 and 2 online, then the hands-on Phase 3");
    expect(msg.text).not.toContain("ACLS");
  });
  it("gives NERP and IERP learners the BLS then ACLS order and the colleague bonus with their own links", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true });
    const acls = buildCourseJourney({ ...base, course: "acls", phase2Total: 5, blsPhase2Complete: false });
    const msg = buildStageEmail({ name: "N", journeys: [bls, acls], kind: "catchup", newlyCompleted: [], baseUrl: "https://x.test", programme: "nerp", referral: { code: "abc12", count: 1 }, completed: [{ course: "bls", stage: "phase_1", completedAt: null }] });
    expect(msg.text).toContain("Your NERP training goes in this order: BLS Phase 1 and 2, then ACLS Phase 1 and 2");
    expect(msg.text).toContain("PALS and NRP Phase 1 and 2 are free for you");
    expect(msg.text).toContain("You have 1 of 5 so far.");
    expect(msg.text).toContain("https://x.test/programs/nerp-acls?ref=abc12");
    const done = buildStageEmail({ name: "N", journeys: [bls], kind: "catchup", newlyCompleted: [], baseUrl: "https://x.test", programme: "ierp", referral: { code: "abc12", count: 5 }, completed: [] });
    expect(done.text).not.toContain("free for you");
    const direct = buildStageEmail({ name: "D", journeys: [bls], kind: "catchup", newlyCompleted: [], baseUrl: "https://x.test", programme: "aha_direct", referral: { code: "abc12", count: 0 }, completed: [] });
    expect(direct.text).not.toContain("free for you");
  });
  it("gives ILSP learners the Life Support final exam in their order", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true });
    const msg = buildStageEmail({ name: "I", journeys: [bls], kind: "catchup", newlyCompleted: [], baseUrl: "https://x.test", programme: "ilsp", completed: [] });
    expect(msg.text).toContain("Your Life Support Programme goes in this order: BLS Phase 1 and 2, then ACLS Phase 1 and 2, then the hands-on Phase 3 and the Life Support final exam.");
  });
  it("sends a learner who finished BLS but not ACLS to ACLS, not to My credentials", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true, phase2Done: 4, phase2Complete: true, phase3Complete: true });
    const acls = buildCourseJourney({ ...base, course: "acls", phase2Total: 5, blsPhase2Complete: true });
    const msg = buildStageEmail({ name: "B", journeys: [bls, acls], kind: "catchup", newlyCompleted: [], baseUrl: "https://x.test", completed: [{ course: "bls", stage: "phase_3", completedAt: null }] });
    expect(msg.text).not.toContain("every stage");
    expect(msg.nextLink).not.toBeNull();
    expect(msg.nextLink).not.toContain("my-credentials");
  });
  it("lists untouched enrolments as not started instead of 0%", () => {
    const bls = buildCourseJourney({ ...base, cognitiveComplete: true });
    const nrp = buildCourseJourney({ ...base, course: "nrp", phase2Total: 10 });
    expect(nrp.percentComplete).toBe(0);
    const line = whereYouAre([bls, nrp], "bls");
    expect(line).toMatch(/^Where you are now: BLS \d+% complete; NRP not started yet\.$/);
    expect(line).not.toContain("NRP 0%");
  });
});

