/**
 * Preset reasons for declining a shift role, so the platform can see where the real challenges are.
 * Only a physical limitation is accepted without follow-up. A competency gap is accepted once, but the
 * nurse gets a skill follow-up due soon: declining must never become a way to avoid learning a skill.
 */
export interface DeclineCategory {
  key: string;
  label: string;
  /** Opens a skill follow-up the nurse must work on. */
  needsSkillFollowup: boolean;
  /** Accepted by the ERTL without an analysis report. */
  acceptedWithoutReview: boolean;
}

export const DECLINE_CATEGORIES: readonly DeclineCategory[] = [
  { key: "physical_limitation", label: "Physical limitation (injury, pregnancy, back or knee problem)", needsSkillFollowup: false, acceptedWithoutReview: true },
  { key: "competency_gap", label: "I am not yet confident in this skill", needsSkillFollowup: true, acceptedWithoutReview: false },
  { key: "other_duty", label: "Committed to another critical duty on this shift", needsSkillFollowup: false, acceptedWithoutReview: false },
  { key: "leave_or_unwell", label: "On leave or unwell", needsSkillFollowup: false, acceptedWithoutReview: false },
  { key: "other", label: "Other (explain)", needsSkillFollowup: false, acceptedWithoutReview: false },
];

/** Days a nurse has to work on a skill after declining a role for competency. */
export const SKILL_FOLLOWUP_DAYS = 14;

export function declineCategory(key: string | null | undefined): DeclineCategory | null {
  return DECLINE_CATEGORIES.find(c => c.key === key) ?? null;
}
