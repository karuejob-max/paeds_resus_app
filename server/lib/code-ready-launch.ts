import { TRPCError } from "@trpc/server";
import { and, eq, ne } from "drizzle-orm";
import { ierpInternProfiles, ierpProgramEnrollments, nerpOfferEnrollments } from "../../drizzle/schema";
import { findActiveGlobalEntitlement } from "./global-entitlements";

/**
 * NERP and IERP closed to new sign-ups when Code Ready opened. Learners already in them carry on.
 * CODE_READY_OLD_SIGNUPS_OPEN=true reopens them without a code change.
 */
export const oldSignUpsClosed = () => process.env.CODE_READY_OLD_SIGNUPS_OPEN !== "true";

export const OLD_SIGNUPS_CLOSED_MESSAGE = "NERP and IERP are closed to new sign-ups. Join Code Ready instead: /code-ready";

export async function hasNerp(db: any, userId: number): Promise<boolean> {
  const rows = await db.select({ id: nerpOfferEnrollments.id }).from(nerpOfferEnrollments)
    .where(and(eq(nerpOfferEnrollments.userId, userId), ne(nerpOfferEnrollments.status, "cancelled"))).limit(1);
  return rows.length > 0;
}

/** An intern who is enrolled, has sent a profile, or holds a sponsorship carries on. */
export async function hasIerp(db: any, userId: number): Promise<boolean> {
  const enrolled = await db.select({ id: ierpProgramEnrollments.id }).from(ierpProgramEnrollments).where(eq(ierpProgramEnrollments.userId, userId)).limit(1);
  if (enrolled.length) return true;
  const profile = await db.select({ id: ierpInternProfiles.id }).from(ierpInternProfiles).where(eq(ierpInternProfiles.userId, userId)).limit(1);
  if (profile.length) return true;
  return !!(await findActiveGlobalEntitlement(db, { programType: "ierp", userId }));
}

export async function assertMayUseNerp(db: any, userId: number) {
  if (oldSignUpsClosed() && !(await hasNerp(db, userId))) throw new TRPCError({ code: "PRECONDITION_FAILED", message: OLD_SIGNUPS_CLOSED_MESSAGE });
}

export async function assertMayUseIerp(db: any, userId: number) {
  if (oldSignUpsClosed() && !(await hasIerp(db, userId))) throw new TRPCError({ code: "PRECONDITION_FAILED", message: OLD_SIGNUPS_CLOSED_MESSAGE });
}
