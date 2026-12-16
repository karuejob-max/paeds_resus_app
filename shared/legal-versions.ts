/**
 * Canonical legal document versions — keep in sync with docs/legal/ and counsel sign-off.
 */
export const LEGAL_DOCUMENT_VERSIONS = {
  privacyPolicy: "1.1.0",
  termsOfUse: "1.6.0",
  careSignalNotice: "1.1.0",
  codeSignalNotice: "1.0.0",
  cookieNotice: "1.0.0",
  clinicalIntendedUse: "1.0.0",
  institutionalB2bAddendum: "1.0.0",
  resusGpsDisclaimer: "1.0.0",
  safeTruthGuardian: "1.0.0",
} as const;

export const LEGAL_LAST_UPDATED = "2026-12-16";

/**
 * What changed in each `termsOfUse` version, for `LegalReconsentGate.tsx`.
 * Add one entry here on every future bump — the gate reads
 * `LEGAL_CHANGE_SUMMARY[LEGAL_DOCUMENT_VERSIONS.termsOfUse]` automatically,
 * so this is the only place that needs updating, instead of a hardcoded
 * sentence living in a different file that's easy to forget (see the
 * 2026-07-21 lesson: the 1.1.0 explanation was hardcoded directly into the
 * gate component and needed a manual fix the very next time this bumped).
 */
export const LEGAL_CHANGE_SUMMARY: Record<string, string> = {
  "1.1.0":
    "Our Terms of Use were updated to add payment terms for the Subsidised ACLS/BLS Cohort Program — cohort payments (including instalments) are non-refundable, and Phase 3 (hands-on assessment) requires payment in full.",
  "1.2.0":
    "Our Terms of Use were updated to clarify the Subsidised ACLS/BLS Cohort Program's payment rules by track: IERP (interns) and the Nurse Cohort Program now each have their own clearly labeled section, and the Nurse Cohort Program's KES 2,500/month payment requirement is now explicitly documented.",
  "1.3.0":
    "Our Terms of Use were updated to clarify IERP payment timing: August–November starters may use Phase 1 and Phase 2 before payment, but full payment is required from 1 December EAT onward and before Phase 3; December–July starters pay the full KES 15,000 before cognitive access. IERP is not a Lipa Mdogo Mdogo plan.",
  "1.6.0":
    "Our Terms of Use were updated to say how NERP and IERP learners move into Code Ready: payments already made are credited in full, stages already open stay open, the fee stays KES 15,000 with the AHA ACLS card, and a learner whose card is not yet bought may drop it and pay KES 7,000 in total, with anything paid above that kept as credit.",
  "1.5.0":
    "Our Terms of Use were updated so one IERP payment rule applies to every intern: your first confirmed payment (from KES 2,500) opens coursework and Phase 2 booking, you do not need to wait for letter verification, the programme runs for your internship year from the start date on your placement letter, and the full balance is still required before Phase 3.",
  "1.4.0":
    "Our Terms of Use were updated so IERP interns can pay in instalments (Lipa Mdogo Mdogo): the KES 15,000 fee can be paid in amounts of at least KES 2,500, and your first confirmed payment opens learning. The full balance is still required before Phase 3.",
};

export const LEGAL_CONTACT = {
  controllerName: "Paeds Resus Limited",
  dpoEmail: "privacy@paedsresus.com",
  supportEmail: "support@paedsresus.com",
  legalEmail: "legal@paedsresus.com",
  dataRequestsEmail: "privacy@paedsresus.com",
  registeredAddress: "Nairobi, Kenya",
  /** Leave empty until counsel confirms the real ODPC registration detail. */
  odpcRegistrationNumber: null as string | null,
} as const;

export type LegalDocumentKey = keyof typeof LEGAL_DOCUMENT_VERSIONS;

/** Returns true when user must re-accept terms/privacy before protected mutations. */
export function isTermsConsentStale(user: {
  termsAcceptedAt?: Date | string | null;
  termsVersion?: string | null;
  privacyAcceptedAt?: Date | string | null;
  privacyVersion?: string | null;
}): boolean {
  if (!user.termsAcceptedAt || !user.privacyAcceptedAt) return true;
  if (user.termsVersion !== LEGAL_DOCUMENT_VERSIONS.termsOfUse) return true;
  if (user.privacyVersion !== LEGAL_DOCUMENT_VERSIONS.privacyPolicy) return true;
  return false;
}

export function isResusGpsAckStale(user: { resusGpsAckVersion?: string | null }): boolean {
  return user.resusGpsAckVersion !== LEGAL_DOCUMENT_VERSIONS.resusGpsDisclaimer;
}
