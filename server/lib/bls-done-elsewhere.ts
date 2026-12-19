import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import {
  enrollments,
  ierpProgramEnrollments,
  ilsCredentialRequests,
  marketingConsents,
  nerpOfferCourses,
} from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** The enrolment is closed as "done elsewhere" rather than left pending. Stored as enrollmentStatus='cancelled' plus this reason. */
export const BLS_DONE_ELSEWHERE_REASON = "bls_done_elsewhere";
export const BLS_DONE_ELSEWHERE_LABEL = "BLS done elsewhere";
/** The one marketing list this feature can add a learner to. */
export const CODE_READY_NEWS_LIST = "code_ready_news";
/** An AHA BLS card lasts 2 years; we contact the learner 3 months before it would expire. */
export const BLS_CARD_VALID_MONTHS = 24;
export const BLS_CONTACT_LEAD_MONTHS = 3;

export type DoneElsewhereBlock =
  | "not_found"
  | "not_owner"
  | "not_bls"
  | "already_closed"
  | "cancelled"
  | "already_certified"
  | "paid_in_full"
  | "programme_managed";

const BLOCK_MESSAGES: Record<DoneElsewhereBlock, string> = {
  not_found: "We could not find that enrolment.",
  not_owner: "We could not find that enrolment.",
  not_bls: "This option is only for BLS enrolments.",
  already_closed: "This enrolment is already marked as BLS done elsewhere.",
  cancelled: "This enrolment is already closed.",
  already_certified: "This BLS enrolment is already signed off, so there is nothing to close.",
  paid_in_full: "This BLS enrolment is already paid for. Please message us on WhatsApp and we will sort it out with you.",
  programme_managed: "This BLS enrolment is part of a programme, so a Paeds Resus administrator needs to change it.",
};

export function doneElsewhereBlockMessage(code: DoneElsewhereBlock): string {
  return BLOCK_MESSAGES[code];
}

export type EnrolmentForDoneElsewhere = {
  userId: number;
  programType: string;
  enrollmentStatus: string;
  closedReason?: string | null;
  practicalSkillsSignedOff?: boolean | null;
  paymentStatus?: string | null;
};

/**
 * Whether a BLS enrolment can be closed as "done elsewhere". A learner may close one that is unpaid or part-paid;
 * a fully paid one needs an administrator. Anything already signed off, closed, or run by a programme is out for everyone.
 */
export function checkDoneElsewhereEligibility(
  enrolment: EnrolmentForDoneElsewhere | null | undefined,
  actor: { kind: "learner" | "admin"; userId: number },
  programmeManaged = false,
): { ok: true } | { ok: false; code: DoneElsewhereBlock } {
  if (!enrolment) return { ok: false, code: "not_found" };
  if (actor.kind === "learner" && enrolment.userId !== actor.userId) return { ok: false, code: "not_owner" };
  if (enrolment.programType !== "bls") return { ok: false, code: "not_bls" };
  if (enrolment.closedReason === BLS_DONE_ELSEWHERE_REASON) return { ok: false, code: "already_closed" };
  if (enrolment.enrollmentStatus !== "active") return { ok: false, code: "cancelled" };
  if (enrolment.practicalSkillsSignedOff) return { ok: false, code: "already_certified" };
  if (programmeManaged) return { ok: false, code: "programme_managed" };
  if (actor.kind === "learner" && enrolment.paymentStatus === "completed") return { ok: false, code: "paid_in_full" };
  return { ok: true };
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

function nairobiYearMonth(now: Date): { year: number; month: number } {
  const eat = new Date(now.getTime() + 3 * 3_600_000);
  return { year: eat.getUTCFullYear(), month: eat.getUTCMonth() + 1 };
}

/** Accepts "YYYY-MM" only, from 2000 up to the current month (EAT). Anything else is rejected, never guessed at. */
export function parseDoneElsewhereMonth(value: string | null | undefined, now: Date = new Date()): string | null {
  if (value == null || value === "") return null;
  const m = MONTH_RE.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const current = nairobiYearMonth(now);
  if (year < 2000 || year * 12 + month > current.year * 12 + current.month) return null;
  return `${m[1]}-${m[2]}`;
}

function addMonths(month: string, delta: number): string {
  const m = MONTH_RE.exec(month);
  if (!m) throw new Error(`Invalid month: ${month}`);
  const index = Number(m[1]) * 12 + (Number(m[2]) - 1) + delta;
  const year = Math.floor(index / 12);
  return `${year}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** The month a 2-year BLS card taken in `month` would run out, and the month we should get in touch (3 months earlier). */
export function blsRefreshDates(month: string | null | undefined): { expiresMonth: string; contactFromMonth: string } | null {
  if (!month || !MONTH_RE.test(month)) return null;
  return {
    expiresMonth: addMonths(month, BLS_CARD_VALID_MONTHS),
    contactFromMonth: addMonths(month, BLS_CARD_VALID_MONTHS - BLS_CONTACT_LEAD_MONTHS),
  };
}

async function isProgrammeManaged(db: Db, enrolmentId: number, userId: number): Promise<boolean> {
  const [nerp] = await db.select({ id: nerpOfferCourses.id }).from(nerpOfferCourses).where(eq(nerpOfferCourses.enrollmentId, enrolmentId)).limit(1);
  if (nerp) return true;
  const [ils] = await db.select({ id: ilsCredentialRequests.id }).from(ilsCredentialRequests).where(eq(ilsCredentialRequests.enrollmentId, enrolmentId)).limit(1);
  if (ils) return true;
  const [ierp] = await db
    .select({ id: ierpProgramEnrollments.id })
    .from(ierpProgramEnrollments)
    .where(and(eq(ierpProgramEnrollments.userId, userId), eq(ierpProgramEnrollments.lifecycleStatus, "active")))
    .limit(1);
  return Boolean(ierp);
}

/**
 * Records opt-in consent for a marketing list. Keeps the original date if the person has already consented;
 * a person who withdrew earlier and ticks the box again gets a fresh date.
 */
export async function recordMarketingConsent(db: Db, userId: number, listKey: string, source: string): Promise<void> {
  const [existing] = await db
    .select({ id: marketingConsents.id, withdrawnAt: marketingConsents.withdrawnAt })
    .from(marketingConsents)
    .where(and(eq(marketingConsents.userId, userId), eq(marketingConsents.listKey, listKey)))
    .limit(1);
  const now = new Date();
  if (!existing) {
    await db.insert(marketingConsents).values({ userId, listKey, source: source.slice(0, 64), consentedAt: now });
  } else if (existing.withdrawnAt) {
    await db.update(marketingConsents).set({ consentedAt: now, withdrawnAt: null, source: source.slice(0, 64), updatedAt: now }).where(eq(marketingConsents.id, existing.id));
  }
}

export type CloseDoneElsewhereInput = {
  enrollmentId: number;
  actor: { kind: "learner" | "admin"; userId: number };
  /** Optional YYYY-MM of the outside course. */
  month?: string | null;
  /** Learner-only. An admin can never tick this for a learner, so it is ignored for admins. */
  marketingOptIn?: boolean;
};

export type CloseDoneElsewhereResult =
  | { ok: true; enrollmentId: number; userId: number; month: string | null; marketingRecorded: boolean }
  | { ok: false; code: DoneElsewhereBlock | "invalid_month"; message: string };

/** Closes the enrolment as "BLS done elsewhere". Money already paid stays on the ledger; nothing is deleted. */
export async function closeBlsDoneElsewhere(db: Db, input: CloseDoneElsewhereInput, now: Date = new Date()): Promise<CloseDoneElsewhereResult> {
  const [row] = await db.select().from(enrollments).where(eq(enrollments.id, input.enrollmentId)).limit(1);
  const managed = row ? await isProgrammeManaged(db, row.id, row.userId) : false;
  const check = checkDoneElsewhereEligibility(row, input.actor, managed);
  if (!check.ok) return { ok: false, code: check.code, message: doneElsewhereBlockMessage(check.code) };

  let month: string | null = null;
  if (input.month) {
    month = parseDoneElsewhereMonth(input.month, now);
    if (!month) return { ok: false, code: "invalid_month", message: "Please give the month and year as a past date, for example 2025-03." };
  }

  const guards = [
    eq(enrollments.id, row!.id),
    eq(enrollments.programType, "bls"),
    eq(enrollments.enrollmentStatus, "active"),
    eq(enrollments.practicalSkillsSignedOff, false),
  ];
  if (input.actor.kind === "learner") guards.push(or(isNull(enrollments.paymentStatus), ne(enrollments.paymentStatus, "completed"))!);
  const [result] = (await db
    .update(enrollments)
    .set({
      enrollmentStatus: "cancelled",
      cancelledAt: now,
      cancelledByUserId: input.actor.userId,
      cancellationReason: BLS_DONE_ELSEWHERE_LABEL,
      closedReason: BLS_DONE_ELSEWHERE_REASON,
      doneElsewhereMonth: month,
      doneElsewhereRecordedBy: input.actor.kind,
      updatedAt: now,
    })
    .where(and(...guards))) as unknown as [{ affectedRows?: number }];
  if (!result?.affectedRows) {
    return { ok: false, code: "cancelled", message: doneElsewhereBlockMessage("cancelled") };
  }

  // Only the learner can consent to marketing, and only by ticking the box themselves.
  let marketingRecorded = false;
  if (input.actor.kind === "learner" && input.marketingOptIn === true) {
    await recordMarketingConsent(db, row!.userId, CODE_READY_NEWS_LIST, "bls_done_elsewhere");
    marketingRecorded = true;
  }
  return { ok: true, enrollmentId: row!.id, userId: row!.userId, month, marketingRecorded };
}

/** The BLS enrolment a learner could close as "done elsewhere" (unpaid or part-paid, not signed off), if any. */
export async function findClosableBlsEnrolment(db: Db, userId: number): Promise<{ id: number; paymentStatus: string | null; amountPaid: number } | null> {
  const rows = await db
    .select({ id: enrollments.id, paymentStatus: enrollments.paymentStatus, amountPaid: enrollments.amountPaid, userId: enrollments.userId, programType: enrollments.programType, enrollmentStatus: enrollments.enrollmentStatus, closedReason: enrollments.closedReason, practicalSkillsSignedOff: enrollments.practicalSkillsSignedOff })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.programType, "bls"), eq(enrollments.enrollmentStatus, "active")));
  for (const r of rows) {
    if (!checkDoneElsewhereEligibility(r, { kind: "learner", userId }).ok) continue;
    if (await isProgrammeManaged(db, r.id, userId)) continue;
    return { id: r.id, paymentStatus: r.paymentStatus, amountPaid: Number(r.amountPaid ?? 0) };
  }
  return null;
}

/** The learner's most recent "done elsewhere" closure, for the follow-up message. */
export async function findDoneElsewhereClosure(db: Db, userId: number): Promise<{ enrollmentId: number; month: string | null; closedAt: Date | null } | null> {
  const [r] = await db
    .select({ id: enrollments.id, month: enrollments.doneElsewhereMonth, closedAt: enrollments.cancelledAt })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.closedReason, BLS_DONE_ELSEWHERE_REASON)))
    .orderBy(desc(enrollments.id))
    .limit(1);
  return r ? { enrollmentId: r.id, month: r.month ?? null, closedAt: r.closedAt ?? null } : null;
}

/** Enrolment ids that were closed as "done elsewhere", for admin filters and counts. */
export async function listDoneElsewhereEnrolments(db: Db, userIds?: number[]) {
  const conds = [eq(enrollments.closedReason, BLS_DONE_ELSEWHERE_REASON)];
  if (userIds?.length) conds.push(inArray(enrollments.userId, userIds));
  return db
    .select({ id: enrollments.id, userId: enrollments.userId, month: enrollments.doneElsewhereMonth, recordedBy: enrollments.doneElsewhereRecordedBy, closedAt: enrollments.cancelledAt })
    .from(enrollments)
    .where(and(...conds));
}
