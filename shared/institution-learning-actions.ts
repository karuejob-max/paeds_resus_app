export type InstitutionLearningActionKind =
  | "schedule_session"
  | "presenter_rotation"
  | "support_follow_up"
  | "complete_teaching_record"
  | "review_goals";

export type InstitutionLearningAction = {
  key: string;
  kind: InstitutionLearningActionKind;
  title: string;
  detail: string;
  priority: "high" | "medium" | "next";
  count?: number;
};

export type InstitutionLearningActionInput = {
  sessions: number;
  missingTeachingDetails: number;
  notYetPresented: number;
  supportNeeded: number;
};

/**
 * Converts administrative learning signals into planning actions.
 * These are workflow suggestions, not competence, ranking, or disciplinary judgements.
 */
export function buildInstitutionLearningActions(input: InstitutionLearningActionInput): InstitutionLearningAction[] {
  const actions: InstitutionLearningAction[] = [];

  if (input.sessions === 0) {
    actions.push({
      key: "schedule-baseline-session",
      kind: "schedule_session",
      title: "Schedule a baseline learning session",
      detail: "No departmental CPD session is recorded in this period. Create one around the most important current learning need.",
      priority: "high",
    });
  }

  if (input.notYetPresented > 0) {
    actions.push({
      key: "plan-presenter-rotation",
      kind: "presenter_rotation",
      title: "Plan the presenter rotation",
      detail: `${input.notYetPresented} staff member${input.notYetPresented === 1 ? " has" : "s have"} not presented or co-presented in this period. Invite the next person rather than repeatedly using the same presenters.`,
      priority: "medium",
      count: input.notYetPresented,
    });
  }

  if (input.supportNeeded > 0) {
    actions.push({
      key: "follow-up-participation",
      kind: "support_follow_up",
      title: "Review participation support",
      detail: `${input.supportNeeded} participation signal${input.supportNeeded === 1 ? " needs" : "s need"} a human follow-up. Confirm workload, leave, shifts, access, and record linkage before acting.`,
      priority: "high",
      count: input.supportNeeded,
    });
  }

  if (input.missingTeachingDetails > 0) {
    actions.push({
      key: "complete-teaching-record",
      kind: "complete_teaching_record",
      title: "Complete the teaching record",
      detail: `${input.missingTeachingDetails} session${input.missingTeachingDetails === 1 ? " is" : "s are"} missing an outcome or learning objectives. Complete the record before drawing conclusions from the teaching trend.`,
      priority: "medium",
      count: input.missingTeachingDetails,
    });
  }

  actions.push({
    key: "review-next-goals",
    kind: "review_goals",
    title: "Review the next personal goals",
    detail: "Use each person’s own previous period as the baseline. Goals support an upward trend; they are not a leaderboard or competence rating.",
    priority: "next",
  });

  return actions;
}
