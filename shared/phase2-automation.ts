import { ADULT_ACLS_CHANGED_SINCE, ADULT_ACLS_COMPATIBLE_VERSIONS, ADULT_ACLS_SCENARIO_VERSION } from "./adult-acls-simulation-world";
import { BLS_WORLD_VERSION } from "./bls-simulation-world";
import { PALS_WORLD_VERSION } from "./pals-simulation-world";
import { NRP_SITUATIONS_VERSION } from "./nrp-situations";
import type { PracticeLabProgramType } from "./practice-lab-types";
import { MEGACODE_VERSION } from "./acls-megacode";

export type Phase2Attempt = {
  trackId: string;
  scenarioId: string;
  score: number;
  passed: boolean;
  scenarioVersion?: string;
  evidenceStatus?: "review_required" | "accepted" | "rejected" | "formative_only";
  criticalFailure?: boolean;
};

export type Phase2Requirement = {
  id: string;
  label: string;
  scenarioIds?: readonly string[];
  trackIds?: readonly string[];
  minimumScore: number;
  requiredAttempts: number;
  /**
   * The requirement-set number (the N in phase2-vN-...) that first asked for this. A learner whose Phase 2 was already
   * complete under an earlier set keeps it: the new requirement is not asked of them (owner policy: never send a learner back).
   */
  introducedIn?: number;
};

export type Phase2AutomationStatus = {
  programType: PracticeLabProgramType;
  requirementSetVersion: string;
  phase2Ready: boolean;
  phase3Eligible: boolean;
  authority: "automated_simulation_mastery";
  attempts: number;
  passedAttempts: number;
  bestScore: number;
  completedRequirements: number;
  totalRequirements: number;
  requirements: Array<Phase2Requirement & { attempts: number; bestScore: number; complete: boolean; exempt: boolean }>;
  /** True when Phase 2 is complete only because a requirement added later is not asked of this learner. */
  grandfathered: boolean;
  nextAction: string;
  governanceBoundary: "does_not_issue_credential";
};

export const PHASE2_REQUIREMENT_SET_VERSION = "phase2-v14-acls-megacode-2026-12-12";

/** The N in "phase2-vN-...", or 0 for a version this rule cannot read (treated as older than every numbered set). */
export function phase2SetNumber(version: string | null | undefined): number {
  const match = /^phase2-v(\d+)\b/.exec(String(version ?? ""));
  return match ? Number(match[1]) : 0;
}
/** True when stored evidence is on the current version, or on a compatible earlier version for a scenario that did not change since. */
export function isCurrentScenarioEvidence(trackId: string, scenarioId: string, scenarioVersion: string | undefined): boolean {
  const current = PHASE2_SCENARIO_VERSIONS[trackId];
  if (!current) return true;
  if (scenarioVersion === current) return true;
  return trackId === "adult_acls_world" && !!scenarioVersion && ADULT_ACLS_COMPATIBLE_VERSIONS.includes(scenarioVersion) && !(ADULT_ACLS_CHANGED_SINCE[scenarioVersion] ?? []).includes(scenarioId);
}
export const PHASE2_SCENARIO_VERSIONS: Record<string, string> = {
  // Derived from the engine so the two can never drift (a drift silently rejects every new attempt).
  adult_acls_world: ADULT_ACLS_SCENARIO_VERSION,
  bls_world: BLS_WORLD_VERSION,
  pals_world: PALS_WORLD_VERSION,
  nrp_situations: NRP_SITUATIONS_VERSION,
  acls_megacode: MEGACODE_VERSION,
};

/**
 * Automated Phase 2 evidence is deliberately narrower than the set of lanes
 * that can display a mastery card. Until NRP/PALS replay authority is signed
 * off, their saved practice evidence must not unlock a hands-on booking.
 */
export const AUTOMATED_PHASE3_PROGRAM_TYPES = ["acls", "bls", "pals", "nrp"] as const;

export type AutomatedPhase3ProgramType = (typeof AUTOMATED_PHASE3_PROGRAM_TYPES)[number];

export function supportsAutomatedPhase3Gate(programType: string): programType is AutomatedPhase3ProgramType {
  return (AUTOMATED_PHASE3_PROGRAM_TYPES as readonly string[]).includes(programType);
}

const COMMON_REQUIREMENTS: Record<string, Phase2Requirement[]> = {
  // BLS Phase 2 is live (owner decision 2026-12-04): all four groups must be cleared before hands-on booking.
  bls: [
    { id: "adult-arrest-aed", label: "Adult cardiac arrest with an AED", trackIds: ["bls_world"], scenarioIds: ["adult-witnessed-collapse"], minimumScore: 70, requiredAttempts: 1 },
    { id: "child-infant-arrest", label: "Child and infant cardiac arrest", trackIds: ["bls_world"], scenarioIds: ["child-two-rescuer-arrest", "infant-lone-rescuer-arrest"], minimumScore: 70, requiredAttempts: 2 },
    { id: "choking", label: "Choking in an adult and an infant", trackIds: ["bls_world"], scenarioIds: ["adult-choking", "infant-choking"], minimumScore: 70, requiredAttempts: 2 },
    { id: "special-situations", label: "Special situations (any two: pregnancy, opioid overdose, drowning)", trackIds: ["bls_world"], scenarioIds: ["pregnant-woman-arrest", "opioid-overdose", "drowning-child"], minimumScore: 70, requiredAttempts: 2 },
  ],
  // CPR-GPS currently submits a client event log without server receipts. Keep
  // Heartsaver closed rather than allow that log to satisfy an automated gate.
  heartsaver: [],
  // PALS Phase 2 is live (owner instruction 2026-12-05): every situation below must be cleared (70+, no harmful action).
  pals: [
    { id: "breathing-problems", label: "Breathing problems (severe wheeze, stridor)", trackIds: ["pals_world"], scenarioIds: ["severe-asthma", "croup-stridor"], minimumScore: 70, requiredAttempts: 2 },
    { id: "shock", label: "Shock (septic, fluid loss, heart failure, anaphylaxis)", trackIds: ["pals_world"], scenarioIds: ["septic-shock", "hypovolaemic-shock", "cardiogenic-shock", "anaphylaxis"], minimumScore: 70, requiredAttempts: 4 },
    { id: "rhythm-with-pulse", label: "Slow and fast heart rhythms with a pulse", trackIds: ["pals_world"], scenarioIds: ["bradycardia-poor-perfusion", "svt-stable", "svt-unstable"], minimumScore: 70, requiredAttempts: 3 },
    { id: "cardiac-arrest", label: "Cardiac arrest (shockable and non-shockable)", trackIds: ["pals_world"], scenarioIds: ["vf-pvt-arrest", "asystole-pea-arrest"], minimumScore: 70, requiredAttempts: 2 },
    { id: "after-arrest", label: "Care after the pulse returns", trackIds: ["pals_world"], scenarioIds: ["post-rosc-care"], minimumScore: 70, requiredAttempts: 1 },
  ],
  // Competency, not a count: every adult ACLS scenario must be cleared (70+, no critical error) in Standard mode.
  acls: [
    { id: "rhythm-action", label: "Rhythm and stability decisions (all 9 Rhythm Room scenarios)", trackIds: ["adult_acls_world"], scenarioIds: ["stable-narrow-tachycardia", "unstable-bradycardia", "high-grade-av-block", "bradycardia-no-pacer", "pacing-failure", "torsades-unstable", "unstable-tachycardia", "stable-wide-complex-tachycardia", "refractory-svt"], minimumScore: 70, requiredAttempts: 9 },
    { id: "arrest-sequence", label: "Cardiac arrest and reversible causes (all 4 Arrest Room scenarios)", trackIds: ["adult_acls_world"], scenarioIds: ["vf-pulseless-vt", "pea", "asystole", "reversible-cause-arrest"], minimumScore: 70, requiredAttempts: 4 },
    { id: "post-rosc", label: "After the arrest (ROSC, ACS to VF, hypoxia to arrest, opioid overdose)", trackIds: ["adult_acls_world"], scenarioIds: ["rosc-post-arrest", "acs-to-vf", "hypoxia-to-arrest", "opioid-overdose"], minimumScore: 70, requiredAttempts: 4 },
    { id: "special-circumstances", label: "Special circumstances (tamponade, hyperkalaemia, hypothermia, pulmonary embolism)", trackIds: ["adult_acls_world"], scenarioIds: ["tamponade-arrest", "hyperkalaemia-arrest", "hypothermia-arrest", "pulmonary-embolism-arrest"], minimumScore: 70, requiredAttempts: 4 },
    // One cleared drill in each of the six code-team roles. Synthetic attempts are built from acls_role_drills (scenarioId = role).
    { id: "team-roles", label: "Code-team roles (airway, two compressors, monitor/defibrillator, IV/IO meds, scribe)", trackIds: ["acls_role_drill"], minimumScore: 70, requiredAttempts: 6 },
    // Owner instruction 2026-12-12: the three-patient megacode counts, passed on a 70% average with no critical error.
    // One saved megacode (trackId acls_megacode) is written by practiceLab.submitAclsMegacode from three server-scored runs.
    { id: "megacode", label: "Megacode: three patients back to back (70% average, no critical error)", trackIds: ["acls_megacode"], scenarioIds: ["megacode"], minimumScore: 70, requiredAttempts: 1, introducedIn: 14 },
  ],
  // NRP Phase 2 is live (owner instruction 2026-12-05): every situation below must be cleared (70+, no harmful action).
  // The earlier command-based newborn rehearsals stay available as practice in the hub.
  nrp: [
    { id: "preparation-routine", label: "Preparing for a birth and routine newborn care", trackIds: ["nrp_situations"], scenarioIds: ["prebirth-high-risk", "term-vigorous-baby"], minimumScore: 70, requiredAttempts: 2 },
    { id: "ventilation", label: "First minute and ventilation (apnoea, corrective steps, meconium, preterm)", trackIds: ["nrp_situations"], scenarioIds: ["term-apnoeic-initial-steps", "ppv-not-working", "meconium-non-vigorous", "preterm-29-weeks"], minimumScore: 70, requiredAttempts: 4 },
    { id: "escalation", label: "Compressions, epinephrine and volume", trackIds: ["nrp_situations"], scenarioIds: ["brady-compressions", "epinephrine-case", "hypovolaemia-pale-baby"], minimumScore: 70, requiredAttempts: 3 },
    { id: "after-resuscitation", label: "Care after resuscitation", trackIds: ["nrp_situations"], scenarioIds: ["post-resuscitation-care"], minimumScore: 70, requiredAttempts: 1 },
  ],
};

export function getPhase2Requirements(programType: PracticeLabProgramType): Phase2Requirement[] {
  return (COMMON_REQUIREMENTS[programType] ?? []).map((requirement) => ({ ...requirement }));
}

/** True when one saved attempt counts towards one requirement (the single rule used by the gate and by admin views). */
export function isQualifyingPhase2Attempt(requirement: Phase2Requirement, attempt: Phase2Attempt): boolean {
  return attempt.evidenceStatus !== "rejected" &&
    attempt.evidenceStatus !== "formative_only" &&
    !attempt.criticalFailure &&
    isCurrentScenarioEvidence(attempt.trackId, attempt.scenarioId, attempt.scenarioVersion) &&
    (!requirement.trackIds || requirement.trackIds.includes(attempt.trackId)) &&
    (!requirement.scenarioIds || requirement.scenarioIds.includes(attempt.scenarioId)) &&
    attempt.passed && attempt.score >= requirement.minimumScore;
}

/**
 * options.completedUnderVersion: the requirement-set version of the learner's ACTIVE Phase 2 completion, if any.
 * Requirements introduced after that set are not asked of them (they are marked exempt and count as met).
 */
export function calculatePhase2AutomationStatus(programType: PracticeLabProgramType, attempts: readonly Phase2Attempt[], options: { completedUnderVersion?: string | null } = {}): Phase2AutomationStatus {
  const completedUnder = options.completedUnderVersion ? phase2SetNumber(options.completedUnderVersion) : null;
  const requirements = getPhase2Requirements(programType).map((requirement) => {
    const matching = attempts.filter((attempt) => isQualifyingPhase2Attempt(requirement, attempt));
    const distinctScenarioIds = new Set(matching.map((attempt) => attempt.scenarioId));
    const bestScore = matching.reduce((best, attempt) => Math.max(best, attempt.score), 0);
    const met = distinctScenarioIds.size >= requirement.requiredAttempts;
    const exempt = !met && completedUnder !== null && requirement.introducedIn !== undefined && completedUnder < requirement.introducedIn;
    return { ...requirement, attempts: distinctScenarioIds.size, bestScore, complete: met || exempt, exempt };
  });
  const grandfathered = requirements.some((requirement) => requirement.exempt);
  const completeCount = requirements.filter((requirement) => requirement.complete).length;
  const bestScore = attempts.reduce((best, attempt) => Math.max(best, attempt.score), 0);
  const next = requirements.find((requirement) => !requirement.complete);
  return {
    programType,
    requirementSetVersion: PHASE2_REQUIREMENT_SET_VERSION,
    phase2Ready: requirements.length > 0 && completeCount === requirements.length,
    phase3Eligible: supportsAutomatedPhase3Gate(programType) && requirements.length > 0 && completeCount === requirements.length,
    authority: "automated_simulation_mastery",
    attempts: attempts.length,
    passedAttempts: attempts.filter((attempt) => attempt.passed).length,
    bestScore,
    completedRequirements: completeCount,
    totalRequirements: requirements.length,
    requirements,
    nextAction: requirements.length === 0
      ? "Automated Phase 2 is not available for this pathway until an authoritative counted scenario is published."
      : next ? `Complete ${next.label} (${next.attempts}/${next.requiredAttempts} qualifying rehearsal${next.requiredAttempts === 1 ? "" : "s"}).`
        : supportsAutomatedPhase3Gate(programType)
          ? "Phase 2 simulation mastery requirements met. Proceed to the governed Phase 3 pathway."
          : "Phase 2 evidence is recorded, but this pathway is not yet eligible for automated Phase 3 booking.",
    governanceBoundary: "does_not_issue_credential",
    grandfathered,
  };
}

/** Dedicated-world evidence has no client-provided score; derive a conservative formative score. */
export function scoreDedicatedSimulation(competencies: Record<string, number>, criticalFailures: number): number {
  const values = Object.values(competencies).filter((value) => Number.isFinite(value));
  const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  return Math.max(0, Math.min(100, Math.round(average - criticalFailures * 10)));
}

/** Score formative event-log tracks without trusting client-supplied score fields. */
export function scoreFormativeEventLog(eventLog: readonly unknown[]): { score: number; passed: boolean } {
  const decisions = eventLog.filter((event): event is { correct?: boolean } => Boolean(event && typeof event === "object" && "correct" in event));
  if (!decisions.length) return { score: 0, passed: false };
  const correct = decisions.filter((event) => event.correct === true).length;
  const score = Math.round((correct / decisions.length) * 100);
  return { score, passed: score >= 70 };
}

const ABCDE_CORRECT_ACTIONS: Record<string, string> = {
  unstable_brady_infant: "epinephrine",
  complete_heart_block: "pacing",
  svt_unstable_narrow: "cardiovert",
  vt_unstable_wide: "cardiovert",
  adult_unstable_afib: "cardiovert",
};

const SHOCK_CORRECT_ACTIONS: Record<string, string> = {
  vf_witnessed_peds: "shock",
  pulseless_vt_peds: "shock",
  svt_unstable_peds: "cardiovert",
  pea_hypovolemia: "cpr",
  asystole_confirm: "cpr",
  afib_stable_adult: "treat",
  vt_unstable_adult: "cardiovert",
};

const RHYTHM_CORRECT_ANSWERS: Record<string, { rhythm: string; action?: string }> = {
  sinus_bradycardia: { rhythm: "Sinus Bradycardia", action: "Ensure oxygenation; epinephrine if HR <60 with poor perfusion" },
  heart_block_complete: { rhythm: "Complete Heart Block (3rd Degree AV Block)", action: "Transcutaneous pacing; epinephrine infusion" },
  junctional_brady: { rhythm: "Junctional Bradycardia", action: "Treat underlying cause; atropine or pacing if symptomatic" },
  svt: { rhythm: "Supraventricular Tachycardia (SVT)", action: "Vagal maneuvers if stable; adenosine or cardioversion if unstable" },
  sinus_tachycardia: { rhythm: "Sinus Tachycardia", action: "Identify and treat underlying cause — do NOT cardiovert" },
  vt_with_pulse: { rhythm: "Ventricular Tachycardia (with pulse)", action: "Amiodarone if stable; synchronized cardioversion if unstable" },
  atrial_flutter: { rhythm: "Atrial Flutter", action: "Rate control if stable; cardioversion if unstable" },
  vf: { rhythm: "Ventricular Fibrillation (VF)", action: "CPR + defibrillate 2 J/kg (peds) or 120-200 J (adult)" },
  pulseless_vt: { rhythm: "Pulseless Ventricular Tachycardia", action: "CPR + defibrillate" },
  asystole: { rhythm: "Asystole", action: "CPR + epinephrine — do NOT defibrillate" },
  pea: { rhythm: "Pulseless Electrical Activity (PEA)", action: "CPR + epinephrine + treat reversible causes" },
  torsades: { rhythm: "Torsades de Pointes", action: "Magnesium sulfate 25-50 mg/kg; defibrillate if pulseless" },
};

/** Score choice-based tracks from selected answers, never from client `correct` flags. */
export function scoreAuthoritativeChoiceAttempt(
  trackId: string,
  scenarioId: string,
  eventLog: readonly unknown[],
): { score: number; passed: boolean } {
  const descriptions = eventLog
    .filter((event): event is { type?: unknown; description?: unknown } => Boolean(event && typeof event === "object"))
    .map((event) => ({ type: String(event.type ?? ""), description: String(event.description ?? "") }));

  if (trackId === "abcde") {
    const selected = descriptions.find((event) => event.type === "abcde_action")?.description.match(/^Action:\s*(.+)$/)?.[1];
    const score = selected && ABCDE_CORRECT_ACTIONS[scenarioId] === selected ? 100 : 0;
    return { score, passed: score >= 70 };
  }

  if (trackId === "shock_no_shock") {
    const selected = descriptions.find((event) => event.type === "action")?.description.match(/^Selected:\s*(.+)$/)?.[1];
    const score = selected && SHOCK_CORRECT_ACTIONS[scenarioId] === selected ? 100 : 0;
    return { score, passed: score >= 70 };
  }

  if (trackId === "rhythm_recognition") {
    const baseScenarioId = scenarioId.replace(/_(identify_action|identify)$/, "");
    const expected = RHYTHM_CORRECT_ANSWERS[baseScenarioId];
    if (!expected) return { score: 0, passed: false };
    const selectedRhythm = descriptions.find((event) => event.type === "identify")?.description.match(/^(?:Identified|Rhythm):\s*(.+)$/)?.[1];
    const selectedAction = descriptions.find((event) => event.type === "action")?.description.match(/^Action:\s*(.+)$/)?.[1];
    const rhythmCorrect = selectedRhythm === expected.rhythm;
    const actionCorrect = scenarioId.endsWith("_identify_action") ? selectedAction === expected.action : true;
    const score = scenarioId.endsWith("_identify_action")
      ? (rhythmCorrect ? 50 : 0) + (actionCorrect ? 50 : 0)
      : rhythmCorrect ? 100 : 0;
    return { score, passed: score >= 70 };
  }

  return { score: 0, passed: false };
}

/**
 * CPR-GPS emits clinical action events rather than quiz-style correct flags.
 * Keep the rehearsal formative, but derive a conservative server score from
 * the observable terminal sequence when the course policy uses arrest evidence.
 */
export function scoreCardiacArrestEventLog(eventLog: readonly unknown[]): { score: number; passed: boolean } {
  const descriptions = eventLog
    .filter((event): event is { description?: unknown } => Boolean(event && typeof event === "object"))
    .map((event) => String(event.description ?? "").toLowerCase());
  const has = (pattern: RegExp) => descriptions.some((description) => pattern.test(description));
  const evidence = [
    has(/cardiac arrest recognized|cpr started/),
    has(/vf|pvt|pea|asystole/),
    has(/shock delivered|defibrillator charged|compressions/),
    has(/rosc achieved|code complete|outcome/),
  ];
  const score = Math.round((evidence.filter(Boolean).length / evidence.length) * 100);
  return { score, passed: score >= 70 };
}
