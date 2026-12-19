import { getProviderCourseDestination } from "./provider-course-routes";
/** One learner's route through one life support course: Phase 1, Phase 2, Phase 3 and the optional final exam. */
export type JourneyCourse = "bls" | "acls" | "pals" | "nrp";

export type CourseJourneyInput = {
  course: JourneyCourse;
  cognitiveComplete: boolean;
  /** ACLS/PALS/NRP only: AHA eLearning certificates verified by an admin. */
  proofVerified: boolean;
  proofSubmitted: boolean;
  /** Prerequisite for ACLS/PALS/NRP: the BLS cognitive coursework. */
  blsCognitiveComplete: boolean;
  phase2Done: number;
  phase2Total: number;
  phase2Complete: boolean;
  phase3Complete: boolean;
  finalExamVerified: boolean;
  /** ACLS/PALS only: BLS Phase 2 is done. Phase 3 booking needs it first. Leave out when unknown. */
  blsPhase2Complete?: boolean;
  /** Which final exam the learner takes: the AHA online exam, or the Paeds Resus Life Support exam (ILSP, BLS and ACLS). */
  examTrack?: "aha" | "paeds_resus";
};

export type JourneyStep = {
  key: "phase_1" | "phase_2" | "phase_3" | "final_exam";
  label: string;
  status: "complete" | "current" | "locked" | "optional";
  detail: string;
};

export type CourseJourney = {
  course: JourneyCourse;
  title: string;
  percentComplete: number;
  steps: JourneyStep[];
  next: { label: string; destination: string } | null;
  leftToDo: string[];
};

const TITLES: Record<JourneyCourse, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };

/**
 * Weights: Phase 1 30%, Phase 2 40%, Phase 3 30%. The final exam is not in the percentage because a learner can
 * be certified on the instructor's megacode score alone. A course with no Phase 2 requirements moves that weight to Phase 1 (60%) and Phase 3 (40%).
 */
export function buildCourseJourney(input: CourseJourneyInput): CourseJourney {
  const { course } = input;
  const hasPhase2 = input.phase2Total > 0;
  const needsProof = course !== "bls";
  const paedsResusExam = input.examTrack === "paeds_resus" && (course === "bls" || course === "acls");
  const phase1Done = input.cognitiveComplete && (!needsProof || input.proofVerified);
  const phase1Share = needsProof ? (input.cognitiveComplete ? 0.5 : 0) + (input.proofVerified ? 0.5 : 0) : input.cognitiveComplete ? 1 : 0;
  const p2Share = input.phase2Complete ? 1 : input.phase2Total > 0 ? input.phase2Done / input.phase2Total : 0;
  const w = hasPhase2 ? { p1: 30, p2: 40, p3: 30 } : { p1: 60, p2: 0, p3: 40 };
  const raw = phase1Share * w.p1 + (hasPhase2 ? p2Share * w.p2 : 0) + (input.phase3Complete ? w.p3 : 0);
  const percentComplete = input.phase3Complete && (!hasPhase2 || input.phase2Complete) && phase1Done ? 100 : Math.min(99, Math.round(raw));

  const phase1Detail = !input.cognitiveComplete
    ? "Finish the online coursework"
    : needsProof && !input.proofVerified
      ? input.proofSubmitted ? "AHA eLearning certificates are being verified" : "Upload your AHA eLearning certificates"
      : "Done";
  const steps: JourneyStep[] = [
    { key: "phase_1", label: "Phase 1: Learn", status: phase1Done ? "complete" : "current", detail: phase1Detail },
  ];
  if (hasPhase2) {
    steps.push({
      key: "phase_2", label: "Phase 2: Online simulations",
      status: input.phase2Complete ? "complete" : phase1Done ? "current" : "locked",
      detail: input.phase2Complete ? "Done" : phase1Done ? `${input.phase2Done} of ${input.phase2Total} sets cleared` : "Opens when Phase 1 is complete",
    });
  }
  const waitsOnBls = (course === "acls" || course === "pals") && input.blsPhase2Complete === false && !input.phase3Complete;
  const before3 = phase1Done && (!hasPhase2 || input.phase2Complete) && !waitsOnBls;
  steps.push({
    key: "phase_3", label: "Phase 3: Hands-on assessment",
    status: input.phase3Complete ? "complete" : before3 ? "current" : "locked",
    detail: input.phase3Complete ? "Done" : before3 ? "Book your hands-on session" : waitsOnBls && phase1Done && (!hasPhase2 || input.phase2Complete) ? "Opens when your BLS Phase 2 is complete" : "Opens when the earlier phases are complete",
  });
  if (needsProof || paedsResusExam) {
    steps.push({
      key: "final_exam", label: paedsResusExam ? "Life Support final exam" : "AHA final online exam",
      status: input.finalExamVerified ? "complete" : hasPhase2 && !input.phase2Complete ? "locked" : "optional",
      detail: input.finalExamVerified ? (paedsResusExam ? "Passed" : "Verified") : hasPhase2 && !input.phase2Complete ? "Opens after Phase 2" : paedsResusExam ? "Take it online any time after Phase 2." : "Record your score. Optional if your instructor records your megacode score.",
    });
  }

  let next: CourseJourney["next"] = null;
  const lower = course;
  if (!input.cognitiveComplete) next = { label: `Continue ${TITLES[course]} coursework`, destination: getProviderCourseDestination(course, undefined, "/aha-courses") };
  else if (needsProof && !input.proofVerified && !input.proofSubmitted) next = { label: "Upload AHA eLearning certificates", destination: `/aha-courses#aha-prework-${lower}` };
  else if (needsProof && !input.proofVerified) next = null; // waiting on an admin; nothing for the learner to do
  else if (hasPhase2 && !input.phase2Complete) next = { label: `Start ${TITLES[course]} simulations`, destination: course === "bls" ? "/bls-practice" : course === "pals" ? "/pals-practice" : course === "nrp" ? "/nrp-practice" : `/simulation-hub?pathway=${lower}` };
  else if (!input.phase3Complete && waitsOnBls) next = { label: "Finish BLS simulations first", destination: "/bls-practice" };
  else if (!input.phase3Complete) next = { label: "Book hands-on session", destination: "/aha-book-session" };
  else if (paedsResusExam && !input.finalExamVerified) next = { label: "Take the Life Support final exam", destination: `/life-support-exam/${lower}` };
  else if (needsProof && !input.finalExamVerified) next = { label: "Record final exam score", destination: `/aha-courses#final-exam-${lower}` };

  const leftToDo = steps.filter(s => s.status === "current" || s.status === "locked").map(s => s.label);
  return { course, title: TITLES[course], percentComplete, steps, next, leftToDo };
}
