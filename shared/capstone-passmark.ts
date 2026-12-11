/**
 * Pass mark for the ordered-response capstone simulations (BLS, ACLS, PALS, NRP, Heartsaver).
 * Set to 70% by the programme owner in December 2026. A phase also fails when any critical step is missing.
 */
export const CAPSTONE_PASS_PERCENT = 70;

export type CapstoneStepReview = {
  /** Critical interventions the learner left out. */
  missingCritical: string[];
  /** Interventions placed more than one position away from the correct order. */
  misplaced: string[];
};

/** Which steps a learner missed or put well out of order, for feedback and for "where learners struggle" tracking. */
export function reviewCapstoneOrder(
  correctOrder: readonly string[],
  criticalIds: readonly string[],
  userOrder: readonly string[],
): CapstoneStepReview {
  const missingCritical = criticalIds.filter((id) => !userOrder.includes(id));
  const misplaced = userOrder.filter((id, index) => {
    const correctIndex = correctOrder.indexOf(id);
    return correctIndex >= 0 && Math.abs(correctIndex - index) > 1;
  });
  return { missingCritical, misplaced };
}
