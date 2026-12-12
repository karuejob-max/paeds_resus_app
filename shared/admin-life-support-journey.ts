import { ACLS_DRILL_ROLES } from "./acls-role-drills";
import {
  calculatePhase2AutomationStatus,
  isQualifyingPhase2Attempt,
  type Phase2Attempt,
} from "./phase2-automation";
import { buildCourseJourney, type JourneyCourse, type JourneyStep } from "./training-journey";

/**
 * Platform Admin view of one learner's life support journey for one course.
 * Pure and read-only: it mirrors the Phase 2 rules in phase2-automation.ts and the
 * Phase 3 booking checks, so an admin sees exactly what the learner's own screens and
 * the booking gate would decide, plus the evidence behind each answer.
 */
export type AdminJourneyAttempt = Phase2Attempt & { createdAt?: Date | string | null };

export type AdminJourneyProgramme =
  | { kind: "ierp"; paidKes: number; totalKes: number; paidInFull: boolean; phase1Verified: boolean; profileReady: boolean }
  | { kind: "nerp"; paidKes: number; totalKes: number; paidInFull: boolean }
  | { kind: "none" };

export type AdminJourneyWaiver = { benefitType: string; discountPercent: number | null; reason: string; redeemedAt: Date | string | null };

export type AdminCourseJourneyInput = {
  course: JourneyCourse;
  enrollmentId: number;
  cognitiveComplete: boolean;
  proofSubmittedAt: Date | string | null;
  proofVerifiedAt: Date | string | null;
  proofRejectedAt: Date | string | null;
  proofRejectionReason: string | null;
  blsCognitiveComplete: boolean;
  /** Whether the learner's BLS Phase 2 is complete (the programme order is BLS Phase 2, then ACLS/PALS/NRP Phase 2). */
  blsPhase2Complete: boolean;
  attempts: readonly AdminJourneyAttempt[];
  /** ACLS only: code-team roles cleared in role drills. */
  rolesPassed: readonly string[];
  externalPhase2: boolean;
  externalPhase3: boolean;
  signedOff: boolean;
  masteryRecord: { completedAt: Date | string | null; active: boolean; requirementSetVersion?: string | null } | null;
  paymentStatus: string | null;
  amountPaidKes: number;
  waivers: readonly AdminJourneyWaiver[];
  programme: AdminJourneyProgramme;
  finalExam: { status: string; score: number | null } | null;
};

export type AdminRequirementView = {
  id: string;
  label: string;
  done: number;
  required: number;
  bestScore: number;
  complete: boolean;
  /** Not asked of this learner: their Phase 2 was complete before this requirement was added. */
  exempt: boolean;
  /** Situations or roles still to clear, in plain words. */
  missing: string[];
};

export type AdminPhase3Check = { key: string; label: string; met: boolean; detail: string; enforcedAtBooking: boolean };

export type AdminCourseJourneyView = {
  course: JourneyCourse;
  title: string;
  enrollmentId: number;
  percentComplete: number;
  steps: JourneyStep[];
  phase2: {
    complete: boolean;
    source: "simulations" | "recorded_by_instructor" | "signed_off_before_phase2" | null;
    requirements: AdminRequirementView[];
    recordSavedAt: string | null;
  };
  simulations: { runs: number; passedRuns: number; lastRunAt: string | null; rolesPassed: number; rolesRequired: number };
  phase3Checks: AdminPhase3Check[];
  phase3Ready: boolean;
  phase3Complete: boolean;
  access: { label: string; detail: string };
  finalExam: { label: string; detail: string };
};

const TITLES: Record<JourneyCourse, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };

function plain(id: string): string {
  return id.replace(/[-_]+/g, " ").replace(/\b(av|svt|vf|pvt|pea|rosc|acs|iv|io)\b/gi, (m) => m.toUpperCase()).replace(/\bdefib\b/i, "defibrillator");
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function kes(value: number): string {
  return `KES ${Math.round(value).toLocaleString("en-KE")}`;
}

export function buildAdminCourseJourney(input: AdminCourseJourneyInput): AdminCourseJourneyView {
  const { course } = input;
  const needsProof = course !== "bls";
  const roleAttempts: Phase2Attempt[] = course === "acls"
    ? input.rolesPassed.map((role) => ({ trackId: "acls_role_drill", scenarioId: role, score: 100, passed: true, evidenceStatus: "accepted", criticalFailure: false, scenarioVersion: "drill" }))
    : [];
  const allAttempts: Phase2Attempt[] = [...input.attempts, ...roleAttempts];

  // Same evaluation as the gate, including the exemption for a learner whose Phase 2 was complete before a requirement was added.
  const status = calculatePhase2AutomationStatus(course, allAttempts, { completedUnderVersion: input.masteryRecord?.active ? input.masteryRecord.requirementSetVersion ?? null : null });
  const requirements: AdminRequirementView[] = status.requirements.map((requirement) => {
    const qualifying = allAttempts.filter((attempt) => isQualifyingPhase2Attempt(requirement, attempt));
    const cleared = new Set(qualifying.map((attempt) => attempt.scenarioId));
    const pool = requirement.trackIds?.includes("acls_megacode") ? [] : requirement.scenarioIds ?? (requirement.trackIds?.includes("acls_role_drill") ? ACLS_DRILL_ROLES : []);
    // A "pick any two of three" group is complete without the third, so only list what is still missing when it is not.
    const missing = requirement.complete ? [] : requirement.trackIds?.includes("acls_megacode") ? ["one passed megacode"] : pool.filter((id) => !cleared.has(id)).map(plain);
    return { id: requirement.id, label: requirement.label, done: Math.min(cleared.size, requirement.requiredAttempts), required: requirement.requiredAttempts, bestScore: requirement.bestScore, complete: requirement.complete, exempt: requirement.exempt, missing };
  });

  const computedReady = requirements.length > 0 && requirements.every((requirement) => requirement.complete);
  const legacySignOff = course !== "acls" && (input.signedOff || input.externalPhase3);
  const phase2Complete = computedReady || input.externalPhase2 || legacySignOff;
  const phase2Source: AdminCourseJourneyView["phase2"]["source"] = computedReady
    ? "simulations"
    : input.externalPhase2
      ? "recorded_by_instructor"
      : legacySignOff
        ? "signed_off_before_phase2"
        : null;

  const phase3Complete = input.signedOff || input.externalPhase3;
  const phase2Done = phase2Complete ? requirements.length : requirements.filter((requirement) => requirement.complete).length;
  const journey = buildCourseJourney({
    course,
    cognitiveComplete: input.cognitiveComplete,
    proofVerified: Boolean(input.proofVerifiedAt),
    proofSubmitted: Boolean(input.proofSubmittedAt),
    blsCognitiveComplete: input.blsCognitiveComplete,
    phase2Done,
    phase2Total: requirements.length || (phase2Complete ? 1 : 0),
    phase2Complete,
    phase3Complete,
    finalExamVerified: input.finalExam?.status === "verified",
  });

  const checks: AdminPhase3Check[] = [
    { key: "coursework", label: `${TITLES[course]} online coursework`, met: input.cognitiveComplete, detail: input.cognitiveComplete ? "Done" : "Not finished", enforcedAtBooking: course === "acls" || course === "pals" },
  ];
  if (needsProof) {
    const proofDetail = input.proofVerifiedAt
      ? "Verified"
      : input.proofRejectedAt
        ? `Rejected${input.proofRejectionReason ? `: ${input.proofRejectionReason}` : ""}`
        : input.proofSubmittedAt ? "Submitted, waiting for review" : "Not submitted";
    checks.push({ key: "elearning", label: "AHA eLearning certificates", met: Boolean(input.proofVerifiedAt), detail: proofDetail, enforcedAtBooking: course === "acls" || course === "pals" });
    checks.push({ key: "bls_coursework", label: "BLS coursework", met: input.blsCognitiveComplete, detail: input.blsCognitiveComplete ? "Done" : "Not finished", enforcedAtBooking: course === "acls" || course === "pals" });
    if (course === "acls" || course === "pals") checks.push({ key: "bls_phase2", label: "BLS Phase 2 done first", met: input.blsPhase2Complete, detail: input.blsPhase2Complete ? "Done" : "Not complete", enforcedAtBooking: true });
  }
  const done = requirements.filter((requirement) => requirement.complete).length;
  checks.push({
    key: "phase2",
    label: `${TITLES[course]} Phase 2 simulations`,
    met: phase2Complete,
    detail: phase2Complete
      ? phase2Source === "simulations" ? `All ${requirements.length} requirement sets cleared` : phase2Source === "recorded_by_instructor" ? "Recorded by an instructor" : "Signed off before Phase 2 went live"
      : `${done} of ${requirements.length} requirement sets cleared`,
    enforcedAtBooking: true,
  });
  if (input.programme.kind === "ierp") {
    checks.push({ key: "ierp_phase1", label: "IERP Phase 1 and intern profile", met: input.programme.phase1Verified && input.programme.profileReady, detail: !input.programme.profileReady ? "Intern profile or posting letter not ready" : input.programme.phase1Verified ? "Verified" : "Phase 1 not verified yet", enforcedAtBooking: true });
    checks.push({ key: "fee", label: "IERP fee paid in full", met: input.programme.paidInFull, detail: `${kes(input.programme.paidKes)} of ${kes(input.programme.totalKes)}`, enforcedAtBooking: true });
  } else if (input.programme.kind === "nerp") {
    checks.push({ key: "fee", label: "NERP fee paid in full", met: input.programme.paidInFull, detail: `${kes(input.programme.paidKes)} of ${kes(input.programme.totalKes)}`, enforcedAtBooking: false });
  } else {
    const paid = input.paymentStatus === "completed";
    checks.push({ key: "fee", label: "Course access paid", met: paid, detail: paid ? input.amountPaidKes > 0 ? `${kes(input.amountPaidKes)} paid` : input.waivers.length ? "Fee waived by an admin access code" : "Paid" : `Payment ${input.paymentStatus ?? "not recorded"}`, enforcedAtBooking: false });
  }

  const waiver = input.waivers[0];
  const access = input.programme.kind === "ierp"
    ? { label: "IERP", detail: `${kes(input.programme.paidKes)} paid of ${kes(input.programme.totalKes)}` }
    : input.programme.kind === "nerp"
      ? { label: "NERP", detail: `${kes(input.programme.paidKes)} paid of ${kes(input.programme.totalKes)}` }
      : waiver
        ? { label: "AHA Direct, fee waived", detail: `${waiver.benefitType === "free" ? "Full waiver" : `${waiver.discountPercent ?? 0}% discount`} · ${waiver.reason}` }
        : { label: "AHA Direct", detail: input.amountPaidKes > 0 ? `${kes(input.amountPaidKes)} paid` : `Payment ${input.paymentStatus ?? "not recorded"}` };

  const finalExam = !needsProof
    ? { label: "Not part of BLS", detail: "" }
    : !input.finalExam
      ? { label: "Not recorded", detail: phase2Complete ? "Open to the learner now. Optional if the instructor records the megacode score." : "Opens after Phase 2" }
      : { label: input.finalExam.status === "verified" ? "Verified" : input.finalExam.status === "rejected" ? "Rejected" : "Waiting for review", detail: input.finalExam.score != null ? `Score ${input.finalExam.score}%` : "" };

  const passedRuns = input.attempts.filter((attempt) => attempt.passed && !attempt.criticalFailure).length;
  const lastRunAt = input.attempts.reduce<string | null>((latest, attempt) => {
    const at = iso(attempt.createdAt ?? null);
    return at && (!latest || at > latest) ? at : latest;
  }, null);

  return {
    course,
    title: TITLES[course],
    enrollmentId: input.enrollmentId,
    percentComplete: journey.percentComplete,
    steps: journey.steps,
    phase2: { complete: phase2Complete, source: phase2Source, requirements, recordSavedAt: input.masteryRecord?.active ? iso(input.masteryRecord.completedAt) : null },
    simulations: { runs: input.attempts.length, passedRuns, lastRunAt, rolesPassed: course === "acls" ? new Set(input.rolesPassed).size : 0, rolesRequired: course === "acls" ? ACLS_DRILL_ROLES.length : 0 },
    phase3Checks: checks,
    phase3Ready: !phase3Complete && checks.every((check) => check.met),
    phase3Complete,
    access,
    finalExam,
  };
}

/** Whether a course's Phase 2 is complete, used to feed the BLS-first check into the other courses. */
export function isAdminPhase2Complete(view: AdminCourseJourneyView): boolean {
  return view.phase2.complete;
}
