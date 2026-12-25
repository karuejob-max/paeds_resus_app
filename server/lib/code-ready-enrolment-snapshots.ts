import { eq } from "drizzle-orm";
import {
  codeReadyEnrolmentSnapshots,
  codeReadyEnrollments,
  codeReadyParticipantProfileRevisions,
} from "../../drizzle/schema";
import { getDb } from "../db";
import type { AffiliationStatus } from "./code-ready-participant-profile";

export type PaidSnapshotInput = {
  userId: number;
  codeReadyEnrollmentId: number;
  snapshotType: "initial_enrolment" | "profile_refresh" | "admin_correction";
  sourceRoute: "community_claim" | "direct_paid" | "returning_participant";
  sourceCommunityRegistrationId?: number | null;
  profileRevisionId?: number | null;
  cadre?: string | null;
  cadreOther?: string | null;
  cadreTaxonomyVersion?: string | null;
  county?: string | null;
  affiliationStatus: AffiliationStatus;
  affiliationLabel?: string | null;
  kmhflFacilityId?: number | null;
  facilityNameSnapshot?: string | null;
  facilityCodeSnapshot?: string | null;
  facilityCountySnapshot?: string | null;
  confirmedByUserId: number;
  confirmedAt?: Date;
};

function nullable(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed || null;
}

export function validatePaidSnapshotInput(input: PaidSnapshotInput) {
  const label = nullable(input.affiliationLabel);
  const facility = input.kmhflFacilityId ?? null;
  if (input.affiliationStatus === "not_provided" && (facility !== null || label !== null)) throw new Error("not_provided cannot include affiliation details");
  if (input.affiliationStatus === "not_affiliated" && (facility !== null || label !== null)) throw new Error("not_affiliated cannot include affiliation details");
  if (input.affiliationStatus === "self_declared" && facility === null && label === null) throw new Error("self_declared requires affiliation details");
  if (input.sourceRoute === "community_claim" && !input.sourceCommunityRegistrationId) throw new Error("community_claim requires sourceCommunityRegistrationId");
  return { ...input, affiliationLabel: label, kmhflFacilityId: facility };
}

/** Creates one immutable paid-entry snapshot; current enrolment payment state is never changed. */
export async function createPaidEnrolmentSnapshot(input: PaidSnapshotInput) {
  const database = await getDb();
  if (!database) throw new Error("Database unavailable");
  const next = validatePaidSnapshotInput(input);
  return database.transaction(async tx => {
    const [enrolment] = await tx.select({ id: codeReadyEnrollments.id, userId: codeReadyEnrollments.userId })
      .from(codeReadyEnrollments).where(eq(codeReadyEnrollments.id, input.codeReadyEnrollmentId)).limit(1);
    if (!enrolment || enrolment.userId !== input.userId) throw new Error("Paid enrolment does not belong to participant");
    if (input.profileRevisionId) {
      const [revision] = await tx.select({ id: codeReadyParticipantProfileRevisions.id, userId: codeReadyParticipantProfileRevisions.userId })
        .from(codeReadyParticipantProfileRevisions).where(eq(codeReadyParticipantProfileRevisions.id, input.profileRevisionId)).limit(1);
      if (!revision || revision.userId !== input.userId) throw new Error("Profile revision does not belong to participant");
    }
    const result = await tx.insert(codeReadyEnrolmentSnapshots).values({
      codeReadyEnrollmentId: input.codeReadyEnrollmentId, userId: input.userId, snapshotType: input.snapshotType,
      sourceRoute: input.sourceRoute, sourceCommunityRegistrationId: input.sourceCommunityRegistrationId ?? null,
      profileRevisionId: input.profileRevisionId ?? null, cadre: nullable(input.cadre), cadreOther: nullable(input.cadreOther),
      cadreTaxonomyVersion: nullable(input.cadreTaxonomyVersion), county: nullable(input.county), affiliationStatus: next.affiliationStatus,
      affiliationLabel: next.affiliationLabel, kmhflFacilityId: next.kmhflFacilityId,
      facilityNameSnapshot: nullable(input.facilityNameSnapshot), facilityCodeSnapshot: nullable(input.facilityCodeSnapshot),
      facilityCountySnapshot: nullable(input.facilityCountySnapshot), confirmedByUserId: input.confirmedByUserId,
      confirmedAt: input.confirmedAt ?? new Date(),
    });
    return Number((result as any)[0]?.insertId);
  });
}
