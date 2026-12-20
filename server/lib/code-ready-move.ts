import { and, eq, inArray, sql } from "drizzle-orm";
import {
  codeReadyEnrollments,
  codeReadyEvents,
  codeReadyPaymentEntries,
  ierpPayments,
  ierpProgramEnrollments,
  nerpOfferEnrollments,
  payments,
  users,
} from "../../drizzle/schema";
import { planMove, LEGACY_STANDARD_FEE_KES, type LegacyLearner, type MovePlan } from "@shared/code-ready-move";
import { buildFounderTeamIfInvited, creditPayment, ensureEnrollment } from "./code-ready-teams";

/**
 * Stage 3: the database side of moving NERP and IERP learners into Code Ready. Reads the old ledgers and writes
 * only Code Ready tables; NERP and IERP records, access and emails are not touched. Nothing moves unless an admin
 * names the learners. Running it again picks up payments made on the old programmes since the last run.
 */
type Db = any;

export async function gatherLegacyLearners(db: Db, userId?: number): Promise<LegacyLearner[]> {
  const out: LegacyLearner[] = [];

  const offers = await db.select().from(nerpOfferEnrollments).where(userId ? eq(nerpOfferEnrollments.userId, userId) : undefined);
  for (const offer of offers) {
    const paid = await db
      .select({ id: payments.id, amount: payments.amount, createdAt: payments.createdAt })
      .from(payments)
      .where(and(eq(payments.nerpOfferEnrollmentId, offer.id), eq(payments.status, "completed")));
    const recorded = Number(offer.amountPaidKes ?? 0);
    const closed = offer.status === "cancelled";
    if (closed && recorded <= 0 && !paid.length) continue;
    out.push({
      userId: offer.userId,
      programme: "nerp",
      payments: paid.map((p: any) => ({ reference: `nerp-pay:${p.id}`, amountKes: Number(p.amount), paidAt: p.createdAt ? new Date(p.createdAt) : null })),
      recordedPaidKes: recorded,
      feeKes: Number(offer.totalAmountKes ?? LEGACY_STANDARD_FEE_KES),
      closed,
      recordReference: `nerp-record:${offer.id}`,
      recordedAt: (offer as any).createdAt ? new Date((offer as any).createdAt) : null,
    });
  }

  const interns = await db.select().from(ierpProgramEnrollments).where(userId ? eq(ierpProgramEnrollments.userId, userId) : undefined);
  for (const intern of interns) {
    const paid = await db
      .select({ id: ierpPayments.id, amount: ierpPayments.amountKsh, createdAt: ierpPayments.createdAt })
      .from(ierpPayments)
      .where(and(eq(ierpPayments.programEnrollmentId, intern.id), eq(ierpPayments.status, "completed")));
    const recorded = Number(intern.totalPaidAmount ?? 0);
    const closed = intern.lifecycleStatus === "withdrawn";
    if (closed && recorded <= 0 && !paid.length) continue;
    out.push({
      userId: intern.userId,
      programme: "ierp",
      payments: paid.map((p: any) => ({ reference: `ierp-pay:${p.id}`, amountKes: Number(p.amount), paidAt: p.createdAt ? new Date(p.createdAt) : null })),
      recordedPaidKes: recorded,
      feeKes: intern.paymentStatus === "not_required" ? 0 : Number(intern.effectiveFeeKes ?? LEGACY_STANDARD_FEE_KES),
      closed,
      recordReference: `ierp-record:${intern.id}`,
      recordedAt: (intern as any).createdAt ? new Date((intern as any).createdAt) : null,
    });
  }
  return out;
}

export type MoveRow = MovePlan & { name: string; alreadyMoved: boolean; newMoneyKes: number; welcomeSent: boolean };

/** The dry run: who would move, what they keep and owe, and who needs a look first. Writes nothing. */
export async function previewMove(db: Db, userId?: number): Promise<MoveRow[]> {
  const learners = await gatherLegacyLearners(db, userId);
  const count = new Map<number, number>();
  for (const l of learners) count.set(l.userId, (count.get(l.userId) ?? 0) + 1);
  const ids = [...count.keys()];
  if (!ids.length) return [];
  const names = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids));
  const moved = await db.select({ userId: codeReadyEnrollments.userId, movedAt: codeReadyEnrollments.movedAt, paidKes: codeReadyEnrollments.paidKes }).from(codeReadyEnrollments).where(inArray(codeReadyEnrollments.userId, ids));
  const welcomed = await db.select({ userId: codeReadyEvents.userId }).from(codeReadyEvents).where(and(inArray(codeReadyEvents.userId, ids), eq(codeReadyEvents.kind, "welcome_sent")));
  const carried = await carriedTotals(db, ids);
  return learners.map((l) => {
    const plan = planMove(l, { inBothProgrammes: (count.get(l.userId) ?? 0) > 1 });
    const already = moved.find((m: any) => m.userId === l.userId);
    return {
      ...plan,
      name: String(names.find((n: any) => n.id === l.userId)?.name ?? ""),
      alreadyMoved: !!already?.movedAt,
      welcomeSent: welcomed.some((w: any) => w.userId === l.userId),
      newMoneyKes: already?.movedAt ? Math.max(0, plan.paidKes - (carried.get(l.userId) ?? 0)) : plan.paidKes,
    };
  });
}

/** What has already been copied over from NERP or IERP, per learner. Their own Code Ready payments do not count. */
async function carriedTotals(db: Db, userIds: number[]): Promise<Map<number, number>> {
  const rows = await db
    .select({ userId: codeReadyPaymentEntries.userId, amountKes: codeReadyPaymentEntries.amountKes })
    .from(codeReadyPaymentEntries)
    .where(and(inArray(codeReadyPaymentEntries.userId, userIds), eq(codeReadyPaymentEntries.kind, "carried_over")));
  const out = new Map<number, number>();
  for (const r of rows) out.set(r.userId, (out.get(r.userId) ?? 0) + Number(r.amountKes));
  return out;
}

/**
 * Copies a learner's old payments into Code Ready. Never carries more in total than the old record shows, so money
 * first recorded by hand and later matched by a payment row is not counted twice.
 */
export async function carryMoney(db: Db, plan: MovePlan, recordedByUserId: number) {
  let carried = (await carriedTotals(db, [plan.userId])).get(plan.userId) ?? 0;
  for (const entry of plan.entries) {
    const amountKes = Math.min(entry.amountKes, plan.paidKes - carried);
    if (amountKes <= 0) break;
    const { credited } = await creditPayment(db, { userId: plan.userId, amountKes, kind: "carried_over", reference: entry.reference, note: `Carried from ${plan.programme.toUpperCase()}`, recordedByUserId, paidAt: entry.paidAt ?? undefined });
    if (credited) carried += amountKes;
  }
}

/**
 * Moves every NERP and IERP learner who can be moved safely: not already moved and with nothing flagged. Anyone
 * flagged is listed for a person to look at. Writes only Code Ready tables and sends nothing. Safe to repeat.
 */
export async function applyMoveAll(db: Db, adminUserId: number) {
  const rows = await previewMove(db);
  const byUser = new Map<number, MoveRow[]>();
  for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
  const todo: number[] = [];
  const needsLook: { userId: number; name: string; reasons: string[] }[] = [];
  let alreadyMoved = 0;
  for (const [userId, mine] of byUser) {
    if (mine.some((r) => r.blocked)) needsLook.push({ userId, name: mine[0].name, reasons: mine.flatMap((r) => r.flags) });
    else if (mine.every((r) => r.alreadyMoved)) alreadyMoved += 1;
    else todo.push(userId);
  }
  let moved = 0;
  for (let i = 0; i < todo.length; i += 100) {
    const results = await applyMove(db, todo.slice(i, i + 100), adminUserId);
    moved += results.filter((r) => r.moved).length;
  }
  return { moved, alreadyMoved, needsLook };
}

export async function applyMove(db: Db, userIds: readonly number[], adminUserId: number) {
  const rows = await previewMove(db);
  const results: { userId: number; moved: boolean; reason?: string }[] = [];
  for (const userId of userIds) {
    const mine = rows.filter((r) => r.userId === userId);
    if (!mine.length) { results.push({ userId, moved: false, reason: "Not a NERP or IERP learner." }); continue; }
    if (mine.some((r) => r.blocked)) { results.push({ userId, moved: false, reason: mine.flatMap((r) => r.flags).join(", ") }); continue; }
    const plan = mine[0];
    await ensureEnrollment(db, userId, plan.programme);
    await carryMoney(db, plan, adminUserId);
    await db
      .update(codeReadyEnrollments)
      .set({
        source: plan.programme,
        movedFrom: plan.programme,
        movedAt: sql`COALESCE(${codeReadyEnrollments.movedAt}, NOW())`,
        openedStage: sql`GREATEST(${codeReadyEnrollments.openedStage}, ${plan.openedStage})`,
      })
      .where(eq(codeReadyEnrollments.userId, userId));
    await db.insert(codeReadyEvents).values({ teamId: null, userId, kind: "moved_from_legacy", detail: `${plan.programme} paid ${plan.paidKes}` });
    // Someone who already invited colleagues finds their team, with those colleagues in it, when they arrive.
    await buildFounderTeamIfInvited(db, userId);
    results.push({ userId, moved: true });
  }
  return results;
}
