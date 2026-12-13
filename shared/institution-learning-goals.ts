export type LearningGoalPeriod = "monthly" | "quarterly" | "annual";
export type LearningTrend = "up" | "steady" | "down" | "no_history";

export type LearningActivitySnapshot = {
  attendedSessions: number;
  sessionsPresented: number;
  cpdPoints: number;
};

export type IndividualLearningGoal = {
  attendanceTarget: number;
  presentationTarget: number;
  pointsTarget: number;
  attendanceLabel: string;
  presentationLabel: string;
  pointsLabel: string;
  trend: LearningTrend;
  rationale: string;
};

/**
 * Generate a next-step goal from the person's own prior period.
 * This is a planning suggestion, not a competence score or an automatic appraisal decision.
 */
export function buildIndividualLearningGoal(
  current: LearningActivitySnapshot,
  previous: LearningActivitySnapshot,
  period: LearningGoalPeriod,
): IndividualLearningGoal {
  const hasHistory = previous.attendedSessions > 0 || previous.sessionsPresented > 0 || previous.cpdPoints > 0;
  const currentTotal = current.attendedSessions + current.sessionsPresented;
  const previousTotal = previous.attendedSessions + previous.sessionsPresented;
  const trend: LearningTrend = !hasHistory
    ? "no_history"
    : currentTotal > previousTotal || current.cpdPoints > previous.cpdPoints
      ? "up"
      : currentTotal < previousTotal || current.cpdPoints < previous.cpdPoints
        ? "down"
        : "steady";

  const attendanceTarget = Math.max(1, previous.attendedSessions + 1);
  const presentationTarget = Math.max(1, previous.sessionsPresented + 1);
  const pointsTarget = Math.max(1, Math.ceil(previous.cpdPoints + 1));
  const periodLabel = period === "monthly" ? "this month" : period === "quarterly" ? "this quarter" : "this year";

  return {
    attendanceTarget,
    presentationTarget,
    pointsTarget,
    attendanceLabel: `Attend at least ${attendanceTarget} verified session${attendanceTarget === 1 ? "" : "s"} ${periodLabel}`,
    presentationLabel: `Present or co-present at least ${presentationTarget} session${presentationTarget === 1 ? "" : "s"} ${periodLabel}`,
    pointsLabel: `Work toward ${pointsTarget} CPD point${pointsTarget === 1 ? "" : "s"} ${periodLabel}`,
    trend,
    rationale: hasHistory
      ? "Targets are one practical step above your own previous period, rather than a rank against colleagues."
      : "There is not enough prior activity to compare yet, so the first goal is a safe starting point of one learning action.",
  };
}
