import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  institutionCredentialRequirements, institutionalAccounts, institutionalStaffMembers, professionalCredentials, userCredentialDeclarations, users,
} from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { isInstitutionAdmin } from "../lib/institution-access";
import { activeStaffCondition } from "../lib/institution-active-member";
import { isRegisteredRnProfile } from "../lib/iers-provider-eligibility";
import { isMissingTableError } from "../lib/is-missing-db-table";
import { loadLifeSupportStatus } from "../lib/life-support-status";
import { evaluateCredentialCheck, type LicenceState } from "../../shared/credential-check";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Institutions that ask this person (a nurse on their active staff list) for the check. */
async function requiredInstitutions(db: Db, userId: number): Promise<Array<{ id: number; name: string }>> {
  try {
    const rows = await db
      .select({ id: institutionalAccounts.id, name: institutionalAccounts.companyName, staffRole: institutionalStaffMembers.staffRole, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
      .from(institutionalStaffMembers)
      .innerJoin(institutionCredentialRequirements, and(eq(institutionCredentialRequirements.institutionId, institutionalStaffMembers.institutionalAccountId), eq(institutionCredentialRequirements.required, true)))
      .innerJoin(institutionalAccounts, eq(institutionalAccounts.id, institutionalStaffMembers.institutionalAccountId))
      .leftJoin(users, eq(users.id, institutionalStaffMembers.userId))
      .where(and(eq(institutionalStaffMembers.userId, userId), activeStaffCondition()));
    return rows.filter(r => isRegisteredRnProfile(r)).map(r => ({ id: r.id, name: r.name ?? "Your institution" }));
  } catch (error) {
    // Before the tables exist nobody is asked for anything.
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

async function licenceStateOf(db: Db, userId: number): Promise<LicenceState> {
  const rows = await db.select({ status: professionalCredentials.status, expiresAt: professionalCredentials.expiresAt })
    .from(professionalCredentials).where(and(eq(professionalCredentials.userId, userId), eq(professionalCredentials.credentialType, "regulatory_license")));
  const now = Date.now();
  const live = (e: Date | null) => !e || e.getTime() > now;
  if (rows.some(r => r.status === "verified" && live(r.expiresAt))) return "verified";
  if (rows.some(r => r.status === "pending")) return "pending";
  if (rows.some(r => r.status === "verified")) return "expired";
  if (rows.some(r => r.status === "rejected")) return "rejected";
  return "none";
}

export const credentialCheckRouter = router({
  /** What this person still needs to do. `required` is false for everyone not asked, so the app stays out of their way. */
  status: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    const empty = { required: false as const };
    if (!db) return empty;
    const institutions = await requiredInstitutions(db, ctx.user.id);
    if (institutions.length === 0) return empty;

    // Independent lookups run together: sequentially they made this the slowest call on every page.
    const [licence, lifeMap, lifeRows, declared] = await Promise.all([
      licenceStateOf(db, ctx.user.id),
      loadLifeSupportStatus(db, [ctx.user.id]),
      db.select({ status: professionalCredentials.status, type: professionalCredentials.credentialType })
        .from(professionalCredentials).where(and(eq(professionalCredentials.userId, ctx.user.id), eq(professionalCredentials.status, "pending"))),
      db.select({ kind: userCredentialDeclarations.kind }).from(userCredentialDeclarations).where(eq(userCredentialDeclarations.userId, ctx.user.id))
        .catch((error: unknown) => {
          if (!isMissingTableError(error)) throw error;
          return [] as Array<{ kind: "licence" | "life_support" }>;
        }) as Promise<Array<{ kind: "licence" | "life_support" }>>,
    ]);
    const life = lifeMap.get(ctx.user.id);
    const lifePending = lifeRows.some((r: { type: string }) => /(_bls|_acls|_pals|_nrp)/.test(r.type));
    const result = evaluateCredentialCheck({
      licence,
      declaredLicenceNotCurrent: declared.some(d => d.kind === "licence"),
      lifeSupport: { bls: Boolean(life?.bls), acls: Boolean(life?.acls), pending: lifePending },
      declaredLifeSupportNotCurrent: declared.some(d => d.kind === "life_support"),
    });
    return { required: true as const, institutions: institutions.map(i => i.name), licence, bls: Boolean(life?.bls), acls: Boolean(life?.acls), ...result };
  }),

  /** "My licence / my BLS-ACLS is not current." Recorded as a declaration, never as a certificate. */
  declare: protectedProcedure
    .input(z.object({ kind: z.enum(["licence", "life_support"]) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "We could not save that just now. Please try again." });
      try {
        await db.insert(userCredentialDeclarations).values({ userId: ctx.user.id, kind: input.kind }).onDuplicateKeyUpdate({ set: { declaredAt: new Date() } });
      } catch (error) {
        if (isMissingTableError(error)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This is being set up. Please try again in a few minutes." });
        throw error;
      }
      return { success: true as const };
    }),

  getRequirement: protectedProcedure.input(z.object({ institutionId: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return { required: false };
    if (ctx.user.role !== "admin" && !(await isInstitutionAdmin(db, ctx.user.id, input.institutionId))) throw new TRPCError({ code: "FORBIDDEN", message: "Only an institution administrator can see this." });
    try {
      const [row] = await db.select({ required: institutionCredentialRequirements.required }).from(institutionCredentialRequirements).where(eq(institutionCredentialRequirements.institutionId, input.institutionId)).limit(1);
      return { required: Boolean(row?.required) };
    } catch (error) {
      if (isMissingTableError(error)) return { required: false };
      throw error;
    }
  }),

  setRequirement: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), required: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      if (ctx.user.role !== "admin" && !(await isInstitutionAdmin(db, ctx.user.id, input.institutionId))) throw new TRPCError({ code: "FORBIDDEN", message: "Only an institution administrator can change this." });
      await db.insert(institutionCredentialRequirements).values({ institutionId: input.institutionId, required: input.required, updatedByUserId: ctx.user.id })
        .onDuplicateKeyUpdate({ set: { required: input.required, updatedByUserId: ctx.user.id } });
      return { success: true as const, required: input.required };
    }),
});
