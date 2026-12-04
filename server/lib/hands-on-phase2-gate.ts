import { supportsAutomatedPhase3Gate } from "../../shared/phase2-automation";

/**
 * Owner policy: Phase 2 is complete before Phase 3 is booked, for every learner, not only cohort and IERP staff.
 * Returns the reason a hands-on booking must be refused, or null when it may go ahead.
 * Courses without an automated Phase 2 yet (PALS, NRP, Heartsaver) are not blocked here; instructor-recorded Phase 2 still counts.
 */
export function handsOnPhase2Block(input: {
  isHandsOn: boolean;
  programType: string;
  isAdmin: boolean;
  automatedMastery: boolean;
  recordedPhase2: boolean;
}): string | null {
  if (!input.isHandsOn || input.isAdmin) return null;
  if (!supportsAutomatedPhase3Gate(input.programType)) return null;
  if (input.automatedMastery || input.recordedPhase2) return null;
  const course = input.programType.toUpperCase();
  return `Complete your ${course} Phase 2 simulations before booking a hands-on session.`;
}
