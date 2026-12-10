/** What the ACLS Hub teaches from, and what is still pending. Shown to learners so nothing is hidden. */
export const ACLS_GUIDELINE_BASIS = {
  source: "2025 American Heart Association Guidelines for CPR and ECC, Part 9 Adult Advanced Life Support (Circulation 2025;152 suppl 2), with the 2025 ILCOR consensus",
  publishedOn: "2025-10-22",
  contentReviewStatus: "clinical_review" as const,
  reviewedBy: null as string | null,
  /** Known places where the engine is deliberately simpler than the guideline. Each needs a reviewer decision. */
  knownSimplifications: [
    "Safe end-state uses SpO2 of at least 90 and systolic BP of at least 90; the 2025 post-arrest targets are SpO2 90 to 98 and MAP of at least 65, with carbon dioxide 35 to 45 mmHg.",
    "In shockable rhythms, epinephrine before the first shock is scored as a poor choice (2025: reasonable after initial defibrillation attempts fail). Epinephrine after failed shocks is not yet a required step in the reference path.",
    "Vector change and double sequential defibrillation are not taught (2025: usefulness not established).",
    "Special circumstances: tamponade, hyperkalaemia, hypothermia and pulmonary embolism are cases, each teaching one cause-specific therapy. Pregnancy, drowning, anaphylaxis and poisoning/opioid overdose are not yet cases.",
    "Hypothermia: the reference path gives epinephrine as in the standard algorithm while rewarming (AHA wording); European guidance withholds epinephrine below 30 C. Reviewer to confirm which to teach.",
  ],
} as const;
