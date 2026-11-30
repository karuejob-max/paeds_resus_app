/**
 * The licence and life-support check for nurses at institutions that ask for it.
 * A nurse is "done" when each item is either on record (verified, or uploaded and waiting for review) or
 * honestly declared as not current. Silence is never counted as fine, and a declaration never counts as a certificate.
 */
export type LicenceState = "verified" | "pending" | "expired" | "rejected" | "none";

export interface CredentialCheckInput {
  licence: LicenceState;
  declaredLicenceNotCurrent: boolean;
  lifeSupport: { bls: boolean; acls: boolean; pending: boolean };
  declaredLifeSupportNotCurrent: boolean;
}

export interface CredentialCheckResult {
  licenceOk: boolean;
  lifeSupportOk: boolean;
  /** What the nurse sees for life support: a current record, one waiting for review, a declaration, or nothing yet. */
  lifeSupportState: "current" | "pending" | "declared_not_current" | "none";
  licenceDisplay: LicenceState | "declared_not_current";
  done: boolean;
}

export function evaluateCredentialCheck(i: CredentialCheckInput): CredentialCheckResult {
  const licenceOnRecord = i.licence === "verified" || i.licence === "pending";
  const licenceOk = licenceOnRecord || i.declaredLicenceNotCurrent;
  const lifeSupportState: CredentialCheckResult["lifeSupportState"] =
    i.lifeSupport.bls || i.lifeSupport.acls ? "current"
      : i.lifeSupport.pending ? "pending"
        : i.declaredLifeSupportNotCurrent ? "declared_not_current"
          : "none";
  const lifeSupportOk = lifeSupportState !== "none";
  return {
    licenceOk,
    lifeSupportOk,
    lifeSupportState,
    licenceDisplay: licenceOnRecord ? i.licence : i.declaredLicenceNotCurrent ? "declared_not_current" : i.licence,
    done: licenceOk && lifeSupportOk,
  };
}

/** Pages that must always stay open: emergency tools, sign-in, legal text, and the profile where credentials are added. */
export const ALWAYS_OPEN_PATHS = /^\/(login|register|forgot|reset|logout|terms|privacy|legal|resus|resusgps|join-cpr|cpr-monitoring|code-signal|provider-profile)(\/|$|\?)/;
