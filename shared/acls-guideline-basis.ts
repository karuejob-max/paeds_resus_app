/** What the ACLS Hub teaches from, and what is still pending. Shown to learners so nothing is hidden. */
export const ACLS_GUIDELINE_BASIS = {
  source: "2025 American Heart Association Guidelines for CPR and ECC, Part 9 Adult Advanced Life Support (Circulation 2025;152 suppl 2), with the 2025 ILCOR consensus",
  publishedOn: "2025-10-22",
  contentReviewStatus: "clinical_review" as const,
  reviewedBy: null as string | null,
  /** Known places where the engine is deliberately simpler than the guideline. Each needs a reviewer decision. */
  knownSimplifications: [
    "Safe end-state uses SpO2 of at least 90 and systolic BP of at least 90; the 2025 post-arrest targets are SpO2 94 to 98 and MAP of at least 65.",
    "Epinephrine in shockable rhythms is scored as an optional step; 2025 says it is reasonable after initial defibrillation attempts have failed.",
    "Vector change and double sequential defibrillation are not taught (2025: usefulness not established).",
    "Special circumstances (pregnancy, hypothermia, drowning, anaphylaxis, poisoning, PE) are not yet cases.",
  ],
} as const;
