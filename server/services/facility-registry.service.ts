/**
 * Canonical facility registry — search, resolve merges, sync institutions, geographic rollups.
 */
import { countyKey } from "../../shared/code-ready-team-form";
import { and, desc, eq, gte, inArray, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  careFacilities,
  careSignalEvents,
  providerProfiles,
  institutionalAccounts,
  accreditedFacilities,
  facilities,
  users,
  institutionalStaffMembers,
  institutionMemberships,
  facilityDepartments,
  cpdAttendees,
  facilityMembershipRequests,
  institutionalAccountAdmins,
  inAppNotifications,
  kmhflFacilities,
  codeSignalEvents,
} from "../../drizzle/schema";
import { inferDesignationFromCadre } from "../../shared/cadre-designation-mapping";
import { isRegisteredRnProfile } from "../lib/iers-provider-eligibility";
import { DEFAULT_FACILITY_COUNTRY } from "../../shared/kenya-counties";
import { DEPARTMENT_ALIASES, canonicalizeDepartmentLabel, departmentLabelsMatch } from "../../shared/clinical-departments";
import { isInstitutionVerified, isOfficialMflCode } from "../lib/institution-verification";

export type FacilitySearchResult = {
  id: number;
  name: string;
  county: string | null;
  country: string;
  institutionalAccountId: number | null;
  badge: string;
  /**
   * Enrichment from the unified `facilities` table (migration 0059 + 0060
   * backfill), joined via legacy_care_facility_id. Null until that facility
   * has been bridged (see scripts/apply-0060-facilities-backfill.mjs) — most
   * commonly because its country isn't yet ISO2-mapped, or Phase 2/3 syncs
   * (healthsites.io / KMHFL) haven't run. Never guessed; genuinely unknown
   * until then.
   */
  facilityOwnership: "GOVERNMENT" | "FAITH_BASED" | "PRIVATE_FOR_PROFIT" | "PRIVATE_NOT_FOR_PROFIT" | "MILITARY" | "OTHER" | null;
  countryCode: string | null;
  facilityLevelWho: string | null;
  /**
   * Locality-level geography (sub-county / district / area), per the CEO's
   * "global from day 1" instruction (gap-analysis #11, 2026-07-16). Sourced
   * from careFacilities.subCounty where the unified `facilities` bridge
   * hasn't populated adminLevel2 yet — prefer facilities.adminLevel2 when
   * present since it's the more consistently-maintained, country-agnostic
   * field going forward.
   */
  adminLevel2: string | null;
  /** Official Ministry of Health MFL code, when the facility is a registry facility. */
  mflCode: string | null;
  /** Added by a reporter and not yet checked against the registry. */
  needsReview: boolean;
};

const OUTREACH_SLUG = "outreach-mobile";

/** Follow merge chain to canonical facility id. */
export async function resolveCanonicalFacilityId(facilityId: number): Promise<number> {
  const db = await getDb();
  if (!db) return facilityId;

  let current = facilityId;
  for (let i = 0; i < 10; i++) {
    const [row] = await db
      .select({ mergedIntoId: careFacilities.mergedIntoId })
      .from(careFacilities)
      .where(eq(careFacilities.id, current))
      .limit(1);
    if (!row?.mergedIntoId) return current;
    current = row.mergedIntoId;
  }
  return current;
}

export async function getFacilityById(facilityId: number) {
  const db = await getDb();
  if (!db) return null;
  const canonicalId = await resolveCanonicalFacilityId(facilityId);
  const [row] = await db
    .select({
      id: careFacilities.id,
      name: careFacilities.name,
      county: careFacilities.county,
      country: careFacilities.country,
      subCounty: careFacilities.subCounty,
      facilityType: careFacilities.facilityType,
      institutionalAccountId: careFacilities.institutionalAccountId,
      isSystem: careFacilities.isSystem,
      systemSlug: careFacilities.systemSlug,
      facilityOwnership: facilities.facilityOwnership,
      countryCode: facilities.countryCode,
      facilityLevelWho: facilities.facilityLevelWho,
      adminLevel2: facilities.adminLevel2,
    })
    .from(careFacilities)
    .leftJoin(facilities, eq(facilities.legacyCareFacilityId, careFacilities.id))
    .where(eq(careFacilities.id, canonicalId))
    .limit(1);
  return row ? { ...row, adminLevel2: row.adminLevel2 ?? row.subCounty ?? null } : null;
}

const OFFICIAL_CODE_SQL = sql`REGEXP '^[0-9]{4,6}$'`;

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** What a reporter sees next to a facility so similarly named ones can be told apart. */
export function facilityBadge(input: {
  isSystem: boolean;
  institutionalAccountId: number | null;
  institutionVerificationStatus?: string | null;
  mflCode: string | null;
  needsReview: boolean;
}): string {
  if (input.isSystem) return "System";
  if (input.institutionalAccountId && input.institutionVerificationStatus === "verified") return "Verified institution";
  if (isOfficialMflCode(input.mflCode)) return "Registry facility";
  if (input.needsReview) return "Not in registry (under review)";
  return "Community";
}

/**
 * Turn an official registry row into the one care facility for its MFL code. If a care facility with
 * the same name already exists without a code (older data), it is adopted instead of duplicated.
 * Only official registry rows are ever matched by name, so a typed name can never hijack a facility.
 */
export async function materializeRegistryFacility(
  db: Db,
  registry: { name: string; code: string | null; county: string | null },
): Promise<number | null> {
  if (!isOfficialMflCode(registry.code)) return null;
  const code = registry.code!.trim();
  const [byCode] = await db
    .select({ id: careFacilities.id })
    .from(careFacilities)
    .where(and(eq(careFacilities.mflCode, code), isNull(careFacilities.mergedIntoId)))
    .limit(1);
  if (byCode) return byCode.id;

  const [byName] = await db
    .select({ id: careFacilities.id, county: careFacilities.county })
    .from(careFacilities)
    .where(
      and(
        sql`LOWER(${careFacilities.name}) = LOWER(${registry.name})`,
        isNull(careFacilities.mflCode),
        isNull(careFacilities.mergedIntoId),
        eq(careFacilities.isSystem, false),
      ),
    )
    .limit(1);
  if (byName && (!byName.county || !registry.county || byName.county.toLowerCase() === registry.county.toLowerCase())) {
    await db
      .update(careFacilities)
      .set({ mflCode: code, needsReview: false, county: byName.county ?? registry.county, updatedAt: new Date() })
      .where(eq(careFacilities.id, byName.id));
    return byName.id;
  }

  const insertResult = await db.insert(careFacilities).values({
    name: registry.name.trim(),
    county: registry.county,
    country: DEFAULT_FACILITY_COUNTRY,
    mflCode: code,
    needsReview: false,
  });
  return Number((insertResult as unknown as { insertId: number }).insertId);
}

/** A verified institution that has chosen its registry facility is attached to that facility's care record. */
export async function linkVerifiedInstitutionFacility(institutionId: number): Promise<number | null> {
  const db = await getDb();
  if (!db) return null;
  const [inst] = await db
    .select({
      verificationStatus: institutionalAccounts.verificationStatus,
      kmhflFacilityId: institutionalAccounts.kmhflFacilityId,
      archivedAt: institutionalAccounts.archivedAt,
    })
    .from(institutionalAccounts)
    .where(eq(institutionalAccounts.id, institutionId))
    .limit(1);
  if (!inst || inst.archivedAt || inst.verificationStatus !== "verified" || !inst.kmhflFacilityId) return null;
  const [registry] = await db
    .select({ name: kmhflFacilities.name, code: kmhflFacilities.code, county: kmhflFacilities.county })
    .from(kmhflFacilities)
    .where(eq(kmhflFacilities.id, inst.kmhflFacilityId))
    .limit(1);
  if (!registry) return null;
  const careId = await materializeRegistryFacility(db, registry);
  if (!careId) return null;
  await db
    .update(careFacilities)
    .set({ institutionalAccountId: institutionId, updatedAt: new Date() })
    .where(and(eq(careFacilities.id, careId), or(isNull(careFacilities.institutionalAccountId), eq(careFacilities.institutionalAccountId, institutionId))));
  return careId;
}

/** Seed outreach row + import institutions and accredited facilities (idempotent). */
export async function ensureFacilityRegistrySeeded() {
  const db = await getDb();
  if (!db) return;

  const [outreach] = await db
    .select({ id: careFacilities.id })
    .from(careFacilities)
    .where(eq(careFacilities.systemSlug, OUTREACH_SLUG))
    .limit(1);

  if (!outreach) {
    await db.insert(careFacilities).values({
      name: "Outreach / mobile / multiple sites",
      country: DEFAULT_FACILITY_COUNTRY,
      isSystem: true,
      systemSlug: OUTREACH_SLUG,
    });
  }

  // Institutions get a care facility only once they are verified AND linked to an official registry
  // facility. A typed company name never creates or adopts a facility (that is how typos and
  // duplicates used to appear as "registered hospitals").
  const pending = await db
    .select({ id: institutionalAccounts.id })
    .from(institutionalAccounts)
    .where(
      and(
        eq(institutionalAccounts.verificationStatus, "verified"),
        isNotNull(institutionalAccounts.kmhflFacilityId),
        isNull(institutionalAccounts.archivedAt),
        sql`NOT EXISTS (SELECT 1 FROM ${careFacilities} cf WHERE cf.institutionalAccountId = ${institutionalAccounts.id} AND cf.mergedIntoId IS NULL)`,
      ),
    );
  for (const inst of pending) {
    await linkVerifiedInstitutionFacility(inst.id);
  }

  const accredited = await db.select().from(accreditedFacilities);
  for (const a of accredited) {
    const name = a.facilityName?.trim();
    if (!name) continue;
    const [exists] = await db
      .select({ id: careFacilities.id })
      .from(careFacilities)
      .where(and(eq(careFacilities.name, name), isNull(careFacilities.mergedIntoId)))
      .limit(1);
    if (exists) {
      if (a.county) {
        await db
          .update(careFacilities)
          .set({ county: a.county })
          .where(and(eq(careFacilities.id, exists.id), isNull(careFacilities.county)));
      }
      continue;
    }
    await db.insert(careFacilities).values({
      name,
      county: a.county ?? null,
      country: DEFAULT_FACILITY_COUNTRY,
    });
  }
}

export async function searchCareFacilities(input: {
  query: string;
  country?: string;
  county?: string;
  limit?: number;
}): Promise<{ results: FacilitySearchResult[] }> {
  await ensureFacilityRegistrySeeded();
  const db = await getDb();
  if (!db) return { results: [] };

  const q = input.query.trim();
  const limit = input.limit ?? 12;
  if (q.length < 1) return { results: [] };

  const pattern = `%${q}%`;
  const wantedCounty = input.county ? countyKey(input.county) : "";
  const inCounty = (column: unknown) => sql`LOWER(REPLACE(REPLACE(REPLACE(${column}, '''', ''), '-', ''), ' ', '')) = ${wantedCounty}`;

  // Official registry matches become care facilities (one per MFL code) so a reporter can pick them.
  // Only official numeric codes qualify; the old sample rows never appear.
  const registryRows = await db
    .select({ name: kmhflFacilities.name, code: kmhflFacilities.code, county: kmhflFacilities.county })
    .from(kmhflFacilities)
    .where(
      and(
        sql`${kmhflFacilities.code} ${OFFICIAL_CODE_SQL}`,
        or(isNull(kmhflFacilities.operationalStatus), sql`${kmhflFacilities.operationalStatus} <> 'non_operational'`),
        or(like(kmhflFacilities.name, pattern), like(kmhflFacilities.code, `${q}%`)),
        wantedCounty ? inCounty(kmhflFacilities.county) : undefined,
      ),
    )
    .limit(limit);
  for (const registry of registryRows) {
    await materializeRegistryFacility(db, registry);
  }

  const filters = [
    isNull(careFacilities.mergedIntoId),
    or(like(careFacilities.name, pattern), like(careFacilities.mflCode, `${q}%`)),
  ];
  if (wantedCounty) filters.push(inCounty(careFacilities.county));
  if (input.country?.trim()) {
    filters.push(eq(careFacilities.country, input.country.trim()));
  }

  const rows = await db
    .select({
      id: careFacilities.id,
      name: careFacilities.name,
      county: careFacilities.county,
      country: careFacilities.country,
      subCounty: careFacilities.subCounty,
      institutionalAccountId: careFacilities.institutionalAccountId,
      isSystem: careFacilities.isSystem,
      mflCode: careFacilities.mflCode,
      needsReview: careFacilities.needsReview,
      institutionVerificationStatus: institutionalAccounts.verificationStatus,
      facilityOwnership: facilities.facilityOwnership,
      countryCode: facilities.countryCode,
      facilityLevelWho: facilities.facilityLevelWho,
      adminLevel2: facilities.adminLevel2,
    })
    .from(careFacilities)
    .leftJoin(facilities, eq(facilities.legacyCareFacilityId, careFacilities.id))
    .leftJoin(institutionalAccounts, eq(institutionalAccounts.id, careFacilities.institutionalAccountId))
    .where(and(...filters))
    // Registry facilities first (they have a code), then by name.
    .orderBy(sql`${careFacilities.mflCode} IS NULL`, careFacilities.name)
    .limit(limit);

  return {
    results: rows.map((r) => ({
      id: r.id,
      name: r.name,
      county: r.county,
      country: r.country,
      institutionalAccountId: r.institutionalAccountId ?? null,
      badge: facilityBadge({
        isSystem: Boolean(r.isSystem),
        institutionalAccountId: r.institutionalAccountId ?? null,
        institutionVerificationStatus: r.institutionVerificationStatus,
        mflCode: r.mflCode,
        needsReview: Boolean(r.needsReview),
      }),
      mflCode: r.mflCode ?? null,
      needsReview: Boolean(r.needsReview),
      facilityOwnership: r.facilityOwnership,
      countryCode: r.countryCode,
      facilityLevelWho: r.facilityLevelWho,
      adminLevel2: r.adminLevel2 ?? r.subCounty ?? null,
    })),
  };
}

export async function createCareFacility(input: {
  name: string;
  county?: string | null;
  country: string;
  facilityType?:
    | "primary_health_center"
    | "health_post"
    | "district_hospital"
    | "private_clinic"
    | "ngo_clinic"
    | "other"
    | null;
  createdByUserId?: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  const name = input.name.trim();
  if (name.length < 2) throw new Error("Facility name is too short");

  // If the official registry already lists this facility (same name, and same county when given), use it.
  const county = input.county?.trim() || null;
  const [registry] = await db
    .select({ name: kmhflFacilities.name, code: kmhflFacilities.code, county: kmhflFacilities.county })
    .from(kmhflFacilities)
    .where(
      and(
        sql`LOWER(${kmhflFacilities.name}) = LOWER(${name})`,
        sql`${kmhflFacilities.code} ${OFFICIAL_CODE_SQL}`,
        county ? sql`LOWER(${kmhflFacilities.county}) = LOWER(${county})` : sql`1 = 1`,
      ),
    )
    .limit(1);
  if (registry) {
    const registryId = await materializeRegistryFacility(db, registry);
    if (registryId) return { id: registryId, created: false as const, matchedRegistry: true as const };
  }

  const [dup] = await db
    .select({ id: careFacilities.id })
    .from(careFacilities)
    .where(and(sql`LOWER(${careFacilities.name}) = LOWER(${name})`, isNull(careFacilities.mergedIntoId), county ? sql`LOWER(${careFacilities.county}) = LOWER(${county})` : sql`1 = 1`))
    .limit(1);

  if (dup) return { id: dup.id, created: false as const, matchedRegistry: false as const };

  // Not in the registry: record it, but flag it so a platform administrator checks it.
  const insertResult = await db.insert(careFacilities).values({
    name,
    county,
    country: input.country.trim() || DEFAULT_FACILITY_COUNTRY,
    facilityType: input.facilityType ?? null,
    needsReview: true,
    createdByUserId: input.createdByUserId ?? null,
  });

  const id = (insertResult as unknown as { insertId: number }).insertId;
  return { id, created: true as const, matchedRegistry: false as const };
}

/** Platform administrator: facilities that reporters added because they were not in the registry. */
export async function listFacilitiesAwaitingReview() {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: careFacilities.id,
      name: careFacilities.name,
      county: careFacilities.county,
      country: careFacilities.country,
      createdByUserId: careFacilities.createdByUserId,
      createdAt: careFacilities.createdAt,
    })
    .from(careFacilities)
    .where(and(eq(careFacilities.needsReview, true), isNull(careFacilities.mergedIntoId)))
    .orderBy(careFacilities.createdAt)
    .limit(200);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const careCounts = await db
    .select({ facilityId: careSignalEvents.facilityId, total: sql<number>`COUNT(*)` })
    .from(careSignalEvents)
    .where(inArray(careSignalEvents.facilityId, ids))
    .groupBy(careSignalEvents.facilityId);
  const codeCounts = await db
    .select({ facilityId: codeSignalEvents.facilityId, total: sql<number>`COUNT(*)` })
    .from(codeSignalEvents)
    .where(inArray(codeSignalEvents.facilityId, ids))
    .groupBy(codeSignalEvents.facilityId);
  const count = (list: { facilityId: number | null; total: number }[], id: number) => Number(list.find((c) => c.facilityId === id)?.total ?? 0);
  return rows.map((r) => ({ ...r, careSignalReports: count(careCounts, r.id), codeSignalReports: count(codeCounts, r.id) }));
}

/** Platform administrator: this unlisted facility is really that registry facility. Reports and profiles move across. */
export async function resolveUnlistedFacilityToRegistry(input: { facilityId: number; kmhflFacilityId: number; adminUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const [registry] = await db
    .select({ name: kmhflFacilities.name, code: kmhflFacilities.code, county: kmhflFacilities.county })
    .from(kmhflFacilities)
    .where(eq(kmhflFacilities.id, input.kmhflFacilityId))
    .limit(1);
  if (!registry) throw new Error("That facility is not in the registry list.");
  if (!isOfficialMflCode(registry.code)) throw new Error("That registry entry has no official MFL code. Load the official list first.");
  const targetId = await materializeRegistryFacility(db, registry);
  if (!targetId) throw new Error("Could not create the registry facility.");
  const result = await mergeCareFacilities({ sourceFacilityId: input.facilityId, targetFacilityId: targetId, adminUserId: input.adminUserId });
  await db.update(careFacilities).set({ needsReview: false, updatedAt: new Date() }).where(eq(careFacilities.id, input.facilityId));
  return { ...result, targetFacilityId: targetId, mflCode: registry.code };
}

/** Platform administrator: this facility is genuinely not in the registry (for example a new facility). */
export async function confirmUnlistedFacility(facilityId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  await db.update(careFacilities).set({ needsReview: false, updatedAt: new Date() }).where(eq(careFacilities.id, facilityId));
}

export type InstitutionalStaffSyncInput = {
  institutionalAccountId: number;
  userId: number;
  staffName: string;
  staffEmail: string;
  staffPhone?: string | null;
  providerType?: string | null;
  cadre?: string | null;
  cadreOther?: string | null;
  department?: string | null;
  facilityDepartmentId?: number | null;
  enrollmentStatus?: "pending" | "enrolled" | "in_progress" | "completed" | "dropped";
  /**
   * When false, an existing roster row is refreshed but a missing one is NOT created
   * (unless the person already holds an active membership). Used by passive paths such as
   * choosing a facility on a profile, which must not place someone on an institution's
   * roster without an explicit request. Defaults to true for explicit flows.
   */
  createIfMissing?: boolean;
};

type InstitutionalStaffRole = "nurse" | "doctor" | "paramedic" | "midwife" | "lab_tech" | "respiratory_therapist" | "support_staff" | "other";

function staffRoleFromRegisteredProfile(input: Pick<InstitutionalStaffSyncInput, "providerType" | "cadre" | "cadreOther">): InstitutionalStaffRole {
  if (isRegisteredRnProfile({ providerType: input.providerType, cadre: input.cadre, cadreOther: input.cadreOther })) return "nurse";
  if (input.providerType === "doctor") return "doctor";
  if (input.providerType === "paramedic") return "paramedic";
  if (input.providerType === "midwife") return "midwife";
  if (input.providerType === "lab_tech") return "lab_tech";
  if (input.providerType === "respiratory_therapist") return "respiratory_therapist";
  if (input.providerType === "support_staff") return "support_staff";
  return "other";
}

/**
 * Reconcile a registered provider into one institution-scoped operational staff row.
 * CPD attendance may subsequently activate the facility membership; this helper
 * never grants IERS product roles or dated emergency duties.
 */
export async function reconcileInstitutionalStaffMember(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  input: InstitutionalStaffSyncInput,
) {
  const email = input.staffEmail.trim().toLowerCase();
  const [membership] = await db
    .select({ membershipStatus: institutionMemberships.membershipStatus })
    .from(institutionMemberships)
    .where(and(
      eq(institutionMemberships.institutionalAccountId, input.institutionalAccountId),
      or(eq(institutionMemberships.userId, input.userId), eq(institutionMemberships.invitedEmail, email)),
    ))
    .orderBy(desc(institutionMemberships.id))
    .limit(1);

  let [existing] = await db
    .select()
    .from(institutionalStaffMembers)
    .where(and(
      eq(institutionalStaffMembers.institutionalAccountId, input.institutionalAccountId),
      eq(institutionalStaffMembers.userId, input.userId),
    ))
    .orderBy(desc(institutionalStaffMembers.id))
    .limit(1);
  if (!existing) {
    [existing] = await db
      .select()
      .from(institutionalStaffMembers)
      .where(and(
        eq(institutionalStaffMembers.institutionalAccountId, input.institutionalAccountId),
        eq(institutionalStaffMembers.staffEmail, email),
      ))
      .orderBy(desc(institutionalStaffMembers.id))
      .limit(1);
  }

  const facilityLinkStatus = membership?.membershipStatus === "active"
    ? "linked" as const
    : existing?.facilityLinkStatus === "rejected"
      ? "rejected" as const
      : "pending" as const;
  if (existing?.removedAt) {
    return { staffMemberId: existing.id, facilityLinkStatus: "rejected" as const, membershipStatus: membership?.membershipStatus ?? null };
  }
  if (!existing && input.createIfMissing === false && membership?.membershipStatus !== "active") {
    // Passive facility selection: no roster row, no PII copied to the institution.
    return { staffMemberId: null as number | null, facilityLinkStatus, membershipStatus: membership?.membershipStatus ?? null };
  }
  const departmentConflict = Boolean(
    existing
    && existing.facilityDepartmentId != null
    && input.facilityDepartmentId != null
    && existing.facilityDepartmentId !== input.facilityDepartmentId,
  );
  const values = {
    institutionalAccountId: input.institutionalAccountId,
    userId: input.userId,
    staffName: input.staffName.trim() || "Provider",
    staffEmail: email,
    staffPhone: input.staffPhone?.trim() || null,
    staffRole: staffRoleFromRegisteredProfile(input),
    designation: inferDesignationFromCadre(input.cadre) ?? existing?.designation ?? "other" as const,
    department: departmentConflict ? existing?.department ?? null : input.department?.trim() || null,
    facilityDepartmentId: departmentConflict ? existing?.facilityDepartmentId ?? null : input.facilityDepartmentId ?? null,
    facilityLinkStatus,
    enrollmentStatus: existing?.enrollmentStatus ?? input.enrollmentStatus ?? "pending" as const,
    updatedAt: new Date(),
  };

  if (existing) {
    await db.update(institutionalStaffMembers).set(values).where(eq(institutionalStaffMembers.id, existing.id));
    return { staffMemberId: existing.id, facilityLinkStatus, membershipStatus: membership?.membershipStatus ?? null };
  }
  const [result] = await db.insert(institutionalStaffMembers).values(values);
  return { staffMemberId: Number((result as unknown as { insertId: number }).insertId), facilityLinkStatus, membershipStatus: membership?.membershipStatus ?? null };
}

export type CpdFacilityRelationship = "permanent_facility" | "locum_outreach";

export type CpdFacilityLinkResult = {
  relationship: CpdFacilityRelationship;
  status: "linked" | "request_pending" | "admin_review_required";
  membershipId: number | null;
  membershipStatus: "active" | "invited" | "suspended" | "ended" | "declined" | null;
  staffMemberId: number | null;
};

async function raiseCpdFacilityLinkRequest(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  input: {
    institutionalAccountId: number;
    careFacilityId: number;
    facilityName: string;
    userId: number;
    email: string;
    name: string;
    relationship: CpdFacilityRelationship;
    department: string | null;
    facilityDepartmentId: number | null;
    staffMemberId: number;
  },
): Promise<{ requestId: number | null; created: boolean }> {
  const pendingKey = `${input.institutionalAccountId}:${input.userId}`;
  const [existing] = await db
    .select({ id: facilityMembershipRequests.id })
    .from(facilityMembershipRequests)
    .where(eq(facilityMembershipRequests.pendingRequestKey, pendingKey))
    .limit(1);
  if (existing) return { requestId: existing.id, created: false };

  let requestId: number | null = null;
  try {
    const [inserted] = await db.insert(facilityMembershipRequests).values({
      institutionalAccountId: input.institutionalAccountId,
      careFacilityId: input.careFacilityId,
      userId: input.userId,
      requesterEmail: input.email,
      requesterName: input.name,
      relationshipType: input.relationship === "locum_outreach" ? "locum_outreach" : "permanent_staff",
      pendingRequestKey: pendingKey,
      department: input.department,
      facilityDepartmentId: input.facilityDepartmentId,
      status: "pending",
      staffMemberId: input.staffMemberId,
    });
    requestId = Number((inserted as unknown as { insertId?: number }).insertId) || null;
  } catch {
    // A concurrent request for the same person/institution won the unique key; that is fine.
    const [raced] = await db
      .select({ id: facilityMembershipRequests.id })
      .from(facilityMembershipRequests)
      .where(eq(facilityMembershipRequests.pendingRequestKey, pendingKey))
      .limit(1);
    return { requestId: raced?.id ?? null, created: false };
  }

  try {
    const [account] = await db
      .select({ ownerUserId: institutionalAccounts.userId })
      .from(institutionalAccounts)
      .where(eq(institutionalAccounts.id, input.institutionalAccountId))
      .limit(1);
    const admins = await db
      .select({ userId: institutionalAccountAdmins.userId })
      .from(institutionalAccountAdmins)
      .where(eq(institutionalAccountAdmins.institutionalAccountId, input.institutionalAccountId));
    const adminIds = Array.from(new Set(
      [account?.ownerUserId, ...admins.map((row) => row.userId)].filter((id): id is number => id != null && id > 0),
    ));
    if (adminIds.length > 0) {
      await db.insert(inAppNotifications).values(adminIds.map((userId) => ({
        userId,
        type: "facility_membership",
        title: "New facility link request",
        body: `${input.name || input.email} attended a CPD event and asked to link to ${input.facilityName}. Review it in Access & links.`,
        relatedId: requestId ?? 0,
        actionUrl: "/institution",
      })));
    }
  } catch (error) {
    // The request exists; a notification failure must not undo it.
    console.error("[facility-registry] CPD link request notification failed", error);
  }
  return { requestId, created: true };
}

/**
 * Apply an authenticated CPD attendee's explicit facility relationship.
 *
 * Attending a CPD event is evidence of association, not consent from the institution and
 * not an acceptance of an invitation. It therefore NEVER activates a membership:
 *  - an existing ACTIVE membership is kept and its roster row refreshed (primary facility is
 *    updated for permanent relationships);
 *  - anyone else gets a pending facility-link request (the same queue the administrator
 *    already reviews under Access & links) and the admins are notified. An `invited`
 *    membership stays invited until the person accepts it.
 * Suspended, ended, rejected, or removed relationships stay administrator-controlled.
 * Neither path creates an IERS product role or dated emergency duty.
 */
export async function applyCpdFacilityRelationship(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  input: {
    institutionalAccountId: number;
    userId: number;
    staffName: string;
    staffEmail: string;
    staffPhone?: string | null;
    providerType?: string | null;
    cadre?: string | null;
    cadreOther?: string | null;
    department?: string | null;
    facilityDepartmentId?: number | null;
    relationship: CpdFacilityRelationship;
  },
): Promise<CpdFacilityLinkResult> {
  const email = input.staffEmail.trim().toLowerCase();

  // An unverified institution cannot receive link requests. Someone who is already an active
  // member keeps their relationship; anyone else is left for administrator review with no
  // roster row or request created, so attending a CPD event never reaches an unverified account.
  if (!(await isInstitutionVerified(db, input.institutionalAccountId))) {
    const [activeMembership] = await db
      .select({ id: institutionMemberships.id })
      .from(institutionMemberships)
      .where(and(
        eq(institutionMemberships.institutionalAccountId, input.institutionalAccountId),
        eq(institutionMemberships.userId, input.userId),
        eq(institutionMemberships.membershipStatus, "active"),
      ))
      .limit(1);
    if (!activeMembership) {
      return {
        relationship: input.relationship,
        status: "admin_review_required",
        membershipId: null,
        membershipStatus: null,
        staffMemberId: null,
      };
    }
  }

  const reconciled = await reconcileInstitutionalStaffMember(db, {
    institutionalAccountId: input.institutionalAccountId,
    userId: input.userId,
    staffName: input.staffName,
    staffEmail: email,
    staffPhone: input.staffPhone,
    providerType: input.providerType,
    cadre: input.cadre,
    cadreOther: input.cadreOther,
    department: input.department,
    facilityDepartmentId: input.facilityDepartmentId,
    enrollmentStatus: "enrolled",
  });
  if (reconciled.staffMemberId == null) {
    throw new Error("Explicit facility relationship did not produce a staff record.");
  }
  const reconciledStaffMemberId: number = reconciled.staffMemberId;

  const [staff] = await db
    .select({
      id: institutionalStaffMembers.id,
      facilityLinkStatus: institutionalStaffMembers.facilityLinkStatus,
      removedAt: institutionalStaffMembers.removedAt,
    })
    .from(institutionalStaffMembers)
    .where(eq(institutionalStaffMembers.id, reconciledStaffMemberId))
    .limit(1);

  const [membership] = await db
    .select({
      id: institutionMemberships.id,
      userId: institutionMemberships.userId,
      membershipStatus: institutionMemberships.membershipStatus,
      staffMemberId: institutionMemberships.staffMemberId,
    })
    .from(institutionMemberships)
    .where(and(
      eq(institutionMemberships.institutionalAccountId, input.institutionalAccountId),
      or(eq(institutionMemberships.userId, input.userId), eq(institutionMemberships.invitedEmail, email)),
    ))
    .orderBy(desc(institutionMemberships.id))
    .limit(1);

  const needsAdminReview = staff?.facilityLinkStatus === "rejected"
    || Boolean(staff?.removedAt)
    || membership?.membershipStatus === "suspended"
    || membership?.membershipStatus === "ended";

  if (needsAdminReview) {
    return {
      relationship: input.relationship,
      status: "admin_review_required",
      membershipId: membership?.id ?? null,
      membershipStatus: membership?.membershipStatus ?? null,
      staffMemberId: reconciledStaffMemberId,
    };
  }

  const now = new Date();
  const [facility] = await db
    .select({ id: careFacilities.id, name: careFacilities.name, county: careFacilities.county, country: careFacilities.country })
    .from(careFacilities)
    .where(and(
      eq(careFacilities.institutionalAccountId, input.institutionalAccountId),
      isNull(careFacilities.mergedIntoId),
    ))
    .orderBy(desc(careFacilities.id))
    .limit(1);

  if (membership?.membershipStatus !== "active") {
    if (!facility) {
      return {
        relationship: input.relationship,
        status: "admin_review_required",
        membershipId: membership?.id ?? null,
        membershipStatus: membership?.membershipStatus ?? null,
        staffMemberId: reconciledStaffMemberId,
      };
    }
    await raiseCpdFacilityLinkRequest(db, {
      institutionalAccountId: input.institutionalAccountId,
      careFacilityId: facility.id,
      facilityName: facility.name,
      userId: input.userId,
      email,
      name: input.staffName,
      relationship: input.relationship,
      department: input.department ?? null,
      facilityDepartmentId: input.facilityDepartmentId ?? null,
      staffMemberId: reconciledStaffMemberId,
    });
    return {
      relationship: input.relationship,
      status: "request_pending",
      membershipId: membership?.id ?? null,
      membershipStatus: membership?.membershipStatus ?? null,
      staffMemberId: reconciledStaffMemberId,
    };
  }
  const membershipId = membership.id;

  await db
    .update(institutionalStaffMembers)
    .set({
      userId: input.userId,
      facilityLinkStatus: "linked",
      updatedAt: now,
    })
    .where(eq(institutionalStaffMembers.id, reconciledStaffMemberId));

  if (facility && input.relationship === "permanent_facility") {
    await db
      .update(providerProfiles)
      .set({
        facilityId: facility.id,
        facilityName: facility.name,
        facilityRegion: facility.county ?? null,
        facilityCountry: facility.country,
        updatedAt: now,
      })
      .where(eq(providerProfiles.userId, input.userId));
  }

  return {
    relationship: input.relationship,
    status: "linked",
    membershipId,
    membershipStatus: "active",
    staffMemberId: reconciledStaffMemberId,
  };
}

/**
 * Reconcile all prior CPD host facilities for the signed-in account. This is
 * intentionally idempotent and skips guest-external attendance. It may create
 * only general-staff facility membership; administrator removal/suspension and
 * all IERS responsibility assignment remain separate controls.
 */
export async function autoLinkCpdFacilitiesForUser(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  input: { userId: number; email: string },
) {
  const email = input.email.trim().toLowerCase();
  if (!email) return [];

  const [user] = await db
    .select({ name: users.name, email: users.email, phone: users.phone, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!user?.email) return [];

  const attendeeRows = await db
    .select({
      institutionalAccountId: cpdAttendees.institutionalAccountId,
      fullName: cpdAttendees.fullName,
      email: cpdAttendees.email,
      phone: cpdAttendees.phone,
      cadre: cpdAttendees.cadre,
      cadreOther: cpdAttendees.cadreOther,
      department: cpdAttendees.department,
      facilityDepartmentId: cpdAttendees.facilityDepartmentId,
      attendanceType: cpdAttendees.attendanceType,
    })
    .from(cpdAttendees)
    .where(sql`LOWER(TRIM(${cpdAttendees.email})) = LOWER(TRIM(${email}))`)
    .orderBy(desc(cpdAttendees.id));

  const latestByInstitution = new Map<number, (typeof attendeeRows)[number]>();
  for (const row of attendeeRows) {
    if (!latestByInstitution.has(row.institutionalAccountId)) latestByInstitution.set(row.institutionalAccountId, row);
  }

  const results = [];
  for (const attendee of latestByInstitution.values()) {
    if (attendee.attendanceType === "guest_external") continue;
    results.push(await applyCpdFacilityRelationship(db, {
      institutionalAccountId: attendee.institutionalAccountId,
      userId: input.userId,
      staffName: user.name?.trim() || attendee.fullName,
      staffEmail: user.email,
      staffPhone: user.phone ?? attendee.phone,
      providerType: user.providerType,
      cadre: user.cadre ?? attendee.cadre,
      cadreOther: user.cadreOther ?? attendee.cadreOther,
      department: attendee.department,
      facilityDepartmentId: attendee.facilityDepartmentId,
      relationship: attendee.attendanceType === "locum_outreach" ? "locum_outreach" : "permanent_facility",
    }));
  }
  return results;
}

const CPD_INSTITUTION_REPAIR_TTL_MS = 5 * 60_000;
const cpdInstitutionRepairCache = new Map<string, { expiresAt: number; result: CpdFacilityLinkResult[] }>();
const cpdInstitutionRepairInFlight = new Map<string, Promise<CpdFacilityLinkResult[]>>();

export async function autoLinkCpdFacilitiesForInstitution(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  institutionalAccountId: number,
  departmentId?: number,
): Promise<CpdFacilityLinkResult[]> {
  const cacheKey = `${institutionalAccountId}:${departmentId ?? "all"}`;
  const now = Date.now();
  const cached = cpdInstitutionRepairCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.result;
  const inFlight = cpdInstitutionRepairInFlight.get(cacheKey);
  if (inFlight) return inFlight;

  const repair = (async (): Promise<CpdFacilityLinkResult[]> => {
    let department: { id: number; departmentName: string } | undefined;
    if (departmentId != null) {
      [department] = await db
        .select({ id: facilityDepartments.id, departmentName: facilityDepartments.departmentName })
        .from(facilityDepartments)
        .where(and(
          eq(facilityDepartments.id, departmentId),
          eq(facilityDepartments.institutionId, institutionalAccountId),
          eq(facilityDepartments.isActive, true),
        ))
        .limit(1);
      if (!department) return [];
    }

    const linkedMembers = await db
      .select({ userId: institutionalStaffMembers.userId })
      .from(institutionalStaffMembers)
      .innerJoin(institutionMemberships, and(
        eq(institutionMemberships.institutionalAccountId, institutionalAccountId),
        eq(institutionMemberships.userId, institutionalStaffMembers.userId),
        eq(institutionMemberships.membershipStatus, "active"),
      ))
      .where(and(
        eq(institutionalStaffMembers.institutionalAccountId, institutionalAccountId),
        eq(institutionalStaffMembers.facilityLinkStatus, "linked"),
        isNull(institutionalStaffMembers.removedAt),
        isNotNull(institutionalStaffMembers.userId),
      ));
    const alreadyLinkedUserIds = new Set(linkedMembers.flatMap((row) => row.userId == null ? [] : [row.userId]));

    const attendeeFilters = [
      eq(cpdAttendees.institutionalAccountId, institutionalAccountId),
      sql`${cpdAttendees.attendanceType} <> 'guest_external'`,
    ];
    if (department) {
      const terms = [department.departmentName, ...(DEPARTMENT_ALIASES[department.departmentName] ?? [])]
        .map((term) => term.trim().toLowerCase())
        .filter((term, index, values) => term.length >= 3 && values.indexOf(term) === index);
      const departmentMatch = or(
        eq(cpdAttendees.facilityDepartmentId, department.id),
        ...terms.map((term) => sql`LOWER(TRIM(${cpdAttendees.department})) LIKE ${`%${term}%`}`),
      );
      if (departmentMatch) attendeeFilters.push(departmentMatch);
    }

    const attendeeRows = await db
      .select({
        userId: users.id,
        fullName: cpdAttendees.fullName,
        email: cpdAttendees.email,
        phone: cpdAttendees.phone,
        providerType: users.providerType,
        userCadre: users.cadre,
        userCadreOther: users.cadreOther,
        cadre: cpdAttendees.cadre,
        cadreOther: cpdAttendees.cadreOther,
        department: cpdAttendees.department,
        facilityDepartmentId: cpdAttendees.facilityDepartmentId,
        attendanceType: cpdAttendees.attendanceType,
      })
      .from(cpdAttendees)
      .innerJoin(users, sql`LOWER(TRIM(${users.email})) = LOWER(TRIM(${cpdAttendees.email}))`)
      .where(and(...attendeeFilters))
      .orderBy(desc(cpdAttendees.id));

    const latestByUser = new Map<number, (typeof attendeeRows)[number]>();
    for (const row of attendeeRows) {
      if (!latestByUser.has(row.userId)) latestByUser.set(row.userId, row);
    }

    const results: CpdFacilityLinkResult[] = [];
    for (const attendee of latestByUser.values()) {
      if (alreadyLinkedUserIds.has(attendee.userId)) continue;
      results.push(await applyCpdFacilityRelationship(db, {
        institutionalAccountId,
        userId: attendee.userId,
        staffName: attendee.fullName,
        staffEmail: attendee.email,
        staffPhone: attendee.phone,
        providerType: attendee.providerType,
        cadre: attendee.userCadre ?? attendee.cadre,
        cadreOther: attendee.userCadreOther ?? attendee.cadreOther,
        department: attendee.department,
        facilityDepartmentId: attendee.facilityDepartmentId ?? department?.id ?? null,
        relationship: attendee.attendanceType === "locum_outreach" ? "locum_outreach" : "permanent_facility",
      }));
    }
    return results;
  })();

  cpdInstitutionRepairInFlight.set(cacheKey, repair);
  try {
    const result = await repair;
    cpdInstitutionRepairCache.set(cacheKey, { expiresAt: Date.now() + CPD_INSTITUTION_REPAIR_TTL_MS, result });
    return result;
  } finally {
    cpdInstitutionRepairInFlight.delete(cacheKey);
  }
}

export async function syncProviderProfileFacility(
  userId: number,
  facilityId: number,
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const canonicalId = await resolveCanonicalFacilityId(facilityId);
  const facility = await getFacilityById(canonicalId);
  if (!facility) return;

  await db
    .update(providerProfiles)
    .set({
      facilityId: canonicalId,
      facilityName: facility.name,
      facilityRegion: facility.county ?? null,
      facilityAdminLevel2: facility.adminLevel2 ?? null,
      facilityCountry: facility.country,
      updatedAt: new Date(),
    })
    .where(eq(providerProfiles.userId, userId));

  const [providerProfile] = await db
    .select({ department: providerProfiles.department })
    .from(providerProfiles)
    .where(eq(providerProfiles.userId, userId))
    .limit(1);
  let canonicalDepartmentId: number | null = null;
  const normalizedProviderDepartment = providerProfile?.department?.trim()
    ? canonicalizeDepartmentLabel(providerProfile.department)
    : null;
  if (facility.institutionalAccountId && normalizedProviderDepartment) {
    const departments = await db
      .select({ id: facilityDepartments.id, departmentName: facilityDepartments.departmentName })
      .from(facilityDepartments)
      .where(and(
        eq(facilityDepartments.institutionId, facility.institutionalAccountId),
        eq(facilityDepartments.isActive, true),
      ));
    canonicalDepartmentId = departments.find((department) => departmentLabelsMatch(department.departmentName, normalizedProviderDepartment))?.id ?? null;
  }

  if (facility.institutionalAccountId) {
    const [user] = await db
      .select({ id: users.id, name: users.name, email: users.email, phone: users.phone, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (user?.email) {
      await reconcileInstitutionalStaffMember(db, {
        institutionalAccountId: facility.institutionalAccountId,
        userId,
        staffName: user.name || "Provider",
        staffEmail: user.email,
        staffPhone: user.phone,
        providerType: user.providerType,
        cadre: user.cadre,
        cadreOther: user.cadreOther,
        department: normalizedProviderDepartment,
        facilityDepartmentId: canonicalDepartmentId,
        // Selecting a facility is not a request to join its roster. Refresh an existing
        // relationship only; joining goes through the explicit facility-link request.
        createIfMissing: false,
      });
    }
  } else {
    const existingSelfServiceRow = await db
      .select({ id: institutionalStaffMembers.id })
      .from(institutionalStaffMembers)
      .where(and(eq(institutionalStaffMembers.userId, userId), isNull(institutionalStaffMembers.institutionalAccountId)))
      .limit(1);

    if (existingSelfServiceRow.length === 0) {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (user) {
        let staffRole: "nurse" | "doctor" | "paramedic" | "midwife" | "lab_tech" | "respiratory_therapist" | "support_staff" | "other" = "other";
        if (user.providerType === "nurse") staffRole = "nurse";
        else if (user.providerType === "doctor") staffRole = "doctor";
        else if (user.providerType === "paramedic") staffRole = "paramedic";
        else if (user.providerType === "midwife") staffRole = "midwife";
        else if (user.providerType === "lab_tech") staffRole = "lab_tech";
        else if (user.providerType === "respiratory_therapist") staffRole = "respiratory_therapist";

        await db.insert(institutionalStaffMembers).values({
          institutionalAccountId: null,
          userId: userId,
          staffName: user.name || "Provider",
          staffEmail: user.email || "",
          staffPhone: user.phone || null,
          staffRole: staffRole,
          designation: inferDesignationFromCadre((user as any).cadre) ?? "other",
          facilityLinkStatus: "linked",
          enrollmentStatus: "pending",
        });
      }
    }
  }
}

export async function mergeCareFacilities(input: {
  sourceFacilityId: number;
  targetFacilityId: number;
  adminUserId: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  const sourceId = await resolveCanonicalFacilityId(input.sourceFacilityId);
  const targetId = await resolveCanonicalFacilityId(input.targetFacilityId);

  if (sourceId === targetId) {
    return { ok: true, movedEvents: 0, movedProfiles: 0 };
  }

  const [target] = await db
    .select()
    .from(careFacilities)
    .where(eq(careFacilities.id, targetId))
    .limit(1);
  if (!target) throw new Error("Target facility not found");

  await db
    .update(careFacilities)
    .set({ mergedIntoId: targetId, updatedAt: new Date() })
    .where(eq(careFacilities.id, sourceId));

  const eventsUpdated = await db
    .update(careSignalEvents)
    .set({ facilityId: targetId })
    .where(eq(careSignalEvents.facilityId, sourceId));

  await db
    .update(codeSignalEvents)
    .set({ facilityId: targetId })
    .where(eq(codeSignalEvents.facilityId, sourceId));

  const profilesUpdated = await db
    .update(providerProfiles)
    .set({
      facilityId: targetId,
      facilityName: target.name,
      facilityRegion: target.county,
      facilityCountry: target.country,
      updatedAt: new Date(),
    })
    .where(eq(providerProfiles.facilityId, sourceId));

  const children = await db
    .select({ id: careFacilities.id })
    .from(careFacilities)
    .where(eq(careFacilities.mergedIntoId, sourceId));

  for (const child of children) {
    await db
      .update(careFacilities)
      .set({ mergedIntoId: targetId, updatedAt: new Date() })
      .where(eq(careFacilities.id, child.id));
  }

  return {
    ok: true,
    sourceFacilityId: sourceId,
    targetFacilityId: targetId,
    movedEvents: (eventsUpdated as unknown as { rowsAffected?: number }).rowsAffected ?? 0,
    movedProfiles: (profilesUpdated as unknown as { rowsAffected?: number }).rowsAffected ?? 0,
    adminUserId: input.adminUserId,
  };
}

export async function listFacilitiesForAdminMerge(input: { search?: string; limit?: number }) {
  const db = await getDb();
  if (!db) return { facilities: [] as Array<typeof careFacilities.$inferSelect> };

  const limit = input.limit ?? 100;
  const filters = [isNull(careFacilities.mergedIntoId)];
  if (input.search?.trim()) {
    filters.push(like(careFacilities.name, `%${input.search.trim()}%`));
  }

  const facilities = await db
    .select()
    .from(careFacilities)
    .where(and(...filters))
    .orderBy(careFacilities.name)
    .limit(limit);

  return { facilities };
}

/** Aggregate Care Signal metrics by county or country using facilityId. */
export async function getGeographicCareSignalDashboard(input: {
  level: "county" | "country";
  name: string;
  lastDays?: number;
}) {
  const db = await getDb();
  const lastDays = input.lastDays ?? 90;
  const since = new Date(Date.now() - lastDays * 24 * 60 * 60 * 1000);
  const geoName = input.name.trim();

  if (!db || !geoName) {
    return emptyGeoDashboard(input.level, geoName, lastDays);
  }

  const facilityFilter =
    input.level === "county"
      ? eq(careFacilities.county, geoName)
      : eq(careFacilities.country, geoName);

  const facilitiesInGeo = await db
    .select({ id: careFacilities.id, name: careFacilities.name })
    .from(careFacilities)
    .where(and(facilityFilter, isNull(careFacilities.mergedIntoId)));

  const facilityIds = facilitiesInGeo.map((f) => f.id);
  if (facilityIds.length === 0) {
    return {
      ...emptyGeoDashboard(input.level, geoName, lastDays),
      facilitiesInArea: 0,
    };
  }

  const events = await db
    .select({
      id: careSignalEvents.id,
      facilityId: careSignalEvents.facilityId,
      systemGaps: careSignalEvents.systemGaps,
      outcome: careSignalEvents.outcome,
      status: careSignalEvents.status,
      eventDate: careSignalEvents.eventDate,
      createdAt: careSignalEvents.createdAt,
    })
    .from(careSignalEvents)
    .where(
      and(gte(careSignalEvents.createdAt, since), inArray(careSignalEvents.facilityId, facilityIds))
    );

  const gapBreakdown: Record<string, number> = {};
  const outcomeBreakdown: Record<string, number> = {};
  for (const e of events) {
    outcomeBreakdown[e.outcome] = (outcomeBreakdown[e.outcome] ?? 0) + 1;
    try {
      const gaps = JSON.parse(e.systemGaps) as string[];
      for (const g of gaps) gapBreakdown[g] = (gapBreakdown[g] ?? 0) + 1;
    } catch {
      /* skip */
    }
  }

  const topGaps = Object.entries(gapBreakdown)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8)
    .map(([gap, count]) => ({ gap, count }));

  const topFacilities = await db
    .select({
      facilityId: careSignalEvents.facilityId,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(careSignalEvents)
    .where(
      and(gte(careSignalEvents.createdAt, since), inArray(careSignalEvents.facilityId, facilityIds))
    )
    .groupBy(careSignalEvents.facilityId)
    .orderBy(desc(sql`count(*)`))
    .limit(10);

  const facilityNameById = new Map(facilitiesInGeo.map((f) => [f.id, f.name]));

  return {
    level: input.level,
    name: geoName,
    lastDays,
    facilitiesInArea: facilityIds.length,
    totalSubmissions: events.length,
    underReviewCount: events.filter((e) => e.status === "under_review").length,
    outcomeBreakdown,
    topGaps,
    topFacilities: topFacilities.map((row) => ({
      facilityId: row.facilityId,
      facilityName: facilityNameById.get(row.facilityId ?? 0) ?? "Unknown",
      count: row.count,
    })),
  };
}

function emptyGeoDashboard(level: "county" | "country", name: string, lastDays: number) {
  return {
    level,
    name,
    lastDays,
    facilitiesInArea: 0,
    totalSubmissions: 0,
    underReviewCount: 0,
    outcomeBreakdown: {} as Record<string, number>,
    topGaps: [] as Array<{ gap: string; count: number }>,
    topFacilities: [] as Array<{ facilityId: number | null; facilityName: string; count: number }>,
  };
}

export async function listGeographicAreas() {
  const db = await getDb();
  if (!db) return { counties: [] as string[], countries: [] as string[] };

  await ensureFacilityRegistrySeeded();

  const countyRows = await db
    .selectDistinct({ county: careFacilities.county })
    .from(careFacilities)
    .where(and(isNull(careFacilities.mergedIntoId), isNotNull(careFacilities.county)));

  const countryRows = await db
    .selectDistinct({ country: careFacilities.country })
    .from(careFacilities)
    .where(isNull(careFacilities.mergedIntoId));

  return {
    counties: countyRows.map((r) => r.county).filter((c): c is string => Boolean(c?.trim())),
    countries: countryRows.map((r) => r.country).filter(Boolean),
  };
}
