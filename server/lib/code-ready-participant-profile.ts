import { and, desc, eq } from "drizzle-orm";
import {
  codeReadyParticipantProfiles,
  codeReadyParticipantProfileRevisions,
  users,
} from "../../drizzle/schema";
import { getDb } from "../db";
import type { DbClient } from "../db";

export type AffiliationStatus = "not_provided" | "not_affiliated" | "self_declared";
export type ProfileChangeSource = "community_claim" | "paid_enrolment" | "profile_edit" | "admin_correction";

export type ParticipantProfileInput = {
  cadre?: string | null;
  cadreOther?: string | null;
  cadreTaxonomyVersion?: string | null;
  county?: string | null;
  affiliationStatus?: AffiliationStatus;
  kmhflFacilityId?: number | null;
  affiliationLabel?: string | null;
};

export type UpdateParticipantProfileInput = ParticipantProfileInput & {
  userId: number;
  actorUserId: number;
  changeSource: ProfileChangeSource;
  changeReason?: string | null;
  expectedProfileVersion?: number;
  idempotencyKey?: string | null;
  confirmedAt?: Date;
};

type ProfileQueryDb = Pick<DbClient, "select" | "insert" | "update">;

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function validateParticipantProfileInput(input: ParticipantProfileInput): Required<Pick<ParticipantProfileInput, "affiliationStatus">> & ParticipantProfileInput {
  const affiliationStatus = input.affiliationStatus ?? "not_provided";
  const facilityId = input.kmhflFacilityId ?? null;
  const label = clean(input.affiliationLabel);
  if (affiliationStatus === "not_provided" && (facilityId !== null || label !== null)) {
    throw new Error("not_provided cannot include affiliation details");
  }
  if (affiliationStatus === "not_affiliated" && (facilityId !== null || label !== null)) {
    throw new Error("not_affiliated cannot include a facility or affiliation label");
  }
  if (affiliationStatus === "self_declared" && facilityId === null && label === null) {
    throw new Error("self_declared requires a facility or affiliation label");
  }
  return { ...input, affiliationStatus, affiliationLabel: label, kmhflFacilityId: facilityId };
}

export async function getParticipantProfile(userId: number) {
  const database = await getDb();
  if (!database) throw new Error("Database unavailable");
  const [profile] = await database.select().from(codeReadyParticipantProfiles).where(eq(codeReadyParticipantProfiles.userId, userId)).limit(1);
  return profile ?? null;
}

/**
 * Creates or updates the current profile and appends one complete-state revision
 * in the same transaction. It never updates or deletes a prior revision.
 */
export async function updateParticipantProfile(input: UpdateParticipantProfileInput) {
  const database = await getDb();
  if (!database) throw new Error("Database unavailable");
  return database.transaction(tx => updateParticipantProfileOnDb(tx, input));
}

/** Transaction-safe implementation for routes that must atomically link another record. */
export async function updateParticipantProfileOnDb(database: ProfileQueryDb, input: UpdateParticipantProfileInput) {
  const next = validateParticipantProfileInput(input);
  const confirmedAt = input.confirmedAt ?? new Date();
  const tx = database;

  if (input.idempotencyKey) {
      const [existing] = await tx.select().from(codeReadyParticipantProfileRevisions)
        .where(eq(codeReadyParticipantProfileRevisions.idempotencyKey, input.idempotencyKey)).limit(1);
      if (existing) return { profileId: existing.profileId, revision: existing, idempotentReplay: true };
    }

    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).limit(1);
    if (!user) throw new Error("Participant user not found");
    const [current] = await tx.select().from(codeReadyParticipantProfiles)
      .where(eq(codeReadyParticipantProfiles.userId, input.userId)).limit(1);
    if (input.expectedProfileVersion !== undefined && current && current.profileVersion !== input.expectedProfileVersion) {
      throw new Error("Participant profile changed; reload before saving");
    }

    const profileVersion = (current?.profileVersion ?? 0) + 1;
    let profileId = current?.id;
    if (current) {
      await tx.update(codeReadyParticipantProfiles).set({
        cadre: clean(next.cadre), cadreOther: clean(next.cadreOther), cadreTaxonomyVersion: clean(next.cadreTaxonomyVersion),
        county: clean(next.county), affiliationStatus: next.affiliationStatus, kmhflFacilityId: next.kmhflFacilityId,
        affiliationLabel: next.affiliationLabel, profileVersion, lastConfirmedAt: confirmedAt,
      }).where(eq(codeReadyParticipantProfiles.id, current.id));
    } else {
      const inserted = await tx.insert(codeReadyParticipantProfiles).values({
        userId: input.userId, cadre: clean(next.cadre), cadreOther: clean(next.cadreOther), cadreTaxonomyVersion: clean(next.cadreTaxonomyVersion),
        county: clean(next.county), affiliationStatus: next.affiliationStatus, kmhflFacilityId: next.kmhflFacilityId,
        affiliationLabel: next.affiliationLabel, profileVersion: 1, lastConfirmedAt: confirmedAt,
      });
      profileId = Number((inserted as any)[0]?.insertId);
    }
    if (!profileId) throw new Error("Could not create participant profile");

    const previousRevision = await tx.select({ id: codeReadyParticipantProfileRevisions.id })
      .from(codeReadyParticipantProfileRevisions)
      .where(eq(codeReadyParticipantProfileRevisions.profileId, profileId))
      .orderBy(desc(codeReadyParticipantProfileRevisions.revisionNumber)).limit(1);
    const revisionNumber = profileVersion;
    const insertedRevision = await tx.insert(codeReadyParticipantProfileRevisions).values({
      profileId, userId: input.userId, revisionNumber, changeSource: input.changeSource, actorUserId: input.actorUserId,
      cadre: clean(next.cadre), cadreOther: clean(next.cadreOther), cadreTaxonomyVersion: clean(next.cadreTaxonomyVersion), county: clean(next.county),
      affiliationStatus: next.affiliationStatus, kmhflFacilityId: next.kmhflFacilityId, affiliationLabel: next.affiliationLabel,
      previousRevisionId: previousRevision[0]?.id ?? null, changeReason: clean(input.changeReason), confirmedAt, idempotencyKey: input.idempotencyKey ?? null,
    });

    await tx.update(users).set({ cadre: clean(next.cadre), cadreOther: clean(next.cadreOther) }).where(eq(users.id, input.userId));
    const revisionId = Number((insertedRevision as any)[0]?.insertId);
    const [revision] = await tx.select().from(codeReadyParticipantProfileRevisions).where(eq(codeReadyParticipantProfileRevisions.id, revisionId)).limit(1);
  return { profileId, revision, idempotentReplay: false };
}
