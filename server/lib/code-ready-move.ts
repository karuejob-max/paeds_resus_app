import { and, eq, inArray, sql } from "drizzle-orm";
import {
  codeReadyEnrollments,
  codeReadyEvents,
  ierpPayments,
  ierpProgramEnrollments,
  nerpOfferEnrollments,
  payments,
  users,
} from "../../drizzle/schema";
import { planMove, LEGACY_STANDARD_FEE_KES, type LegacyLearner, type MovePlan } from "@shared/code-ready-move";
import { creditPayment, ensureEnrollment } from "./code-ready-teams";

/**
 * Stage 3: the database side of moving NERP and IERP learners into Code Ready. Reads the old ledgers and writes
 * only Code Ready tables; NERP and IERP records, access and emails are not touched. Nothing moves unless an admin
 * names the learners. Running it again picks up payments made on the old programmes since the last run.
 */
type Db = any;

export async function gatherLegacyLearners(db: Db): Promise<LegacyLearner[]> {
  const out: LegacyLearner[] = [];

  const offers = await db.select().from(nerpOfferEnrollments);
  for (const offer of offers) {
    const paid = await db
      .select({ id: payments.id, amount: payments.amount })
      .from(payments)
      .where(and(eq(payments.nerpOfferEnrollmentId, offer.id), eq(payments.status, "completed")));
    const recorded = Number(offer.amountPaidKes ?? 0);
    const closed = offer.status === "cancelled";
    if (closed && recorded <= 0 && !paid.length) continue;
    out.push({
      userId: offer.userId,
      programme: "nerp",
      payments: paid.map((p: any) => ({ reference: `nerp-pay:${p.id}`, amountKes: Number(p.amount) })),
      recordedPaidKes: recorded,
      feeKes: Number(offer.totalAmountKes ?? LEGACY_STANDARD_FEE_KES),
      closed,
      recordReference: `nerp-record:${offer.id}`,
    });
  }

  const interns = await db.select().from(ierpProgramEnrollments);
  for (const intern of interns) {
    const paid = await db
      .select({ id: ierpPayments.id, amount: ierpPayments.amountKsh })
      .from(ierpPayments)
      .where(and(eq(ierpPayments.programEnrollmentId, intern.id), eq(ierpPayments.status, "completed")));
    const recorded = Number(intern.totalPaidAmount ?? 0);
    const closed = intern.lifecycleStatus === "withdrawn";
    if (closed && recorded <= 0 && !paid.length) continue;
    out.push({
      userId: intern.userId,
      programme: "ierp",
      payments: paid.map((p: any) => ({ reference: `ierp-pay:${p.id}`, amountKes: Number(p.amount) })),
      recordedPaidKes: recorded,
      feeKes: intern.paymentStatus === "not_required" ? 0 : Number(intern.effectiveFeeKes ?? LEGACY_STANDARD_FEE_KES),
      closed,
      recordReference: `ierp-record:${intern.id}`,
    });
  }
  return out;
}

export type MoveRow = MovePlan & { name: string; alreadyMoved: boolean; newMoneyKes: number; welcomeSent: boolean };

/** The dry run: who would move, what they keep and owe, and who needs a look first. Writes nothing. */
export async function previewMove(db: Db): Promise<MoveRow[]> {
  const learners = await gatherLegacyLearners(db);
  const count = new Map<number, number>();
  for (const l of learners) count.set(l.userId, (count.get(l.userId) ?? 0) + 1);
  const ids = [...count.keys()];
  if (!ids.length) return [];
  const names = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids));
  const moved = await db.select({ userId: codeReadyEnrollments.userId, movedAt: codeReadyEnrollments.movedAt, paidKes: codeReadyEnrollments.paidKes }).from(codeReadyEnrollments).where(inArray(codeReadyEnrollments.userId, ids));
  const welcomed = await db.select({ userId: codeReadyEvents.userId }).from(codeReadyEvents).where(and(inArray(codeReadyEvents.userId, ids), eq(codeReadyEvents.kind, "welcome_sent")));
  return learners.map((l) => {
    const plan = planMove(l, { inBothProgrammes: (count.get(l.userId) ?? 0) > 1 });
    const already = moved.find((m: any) => m.userId === l.userId);
    return {
      ...plan,
      name: String(names.find((n: any) => n.id === l.userId)?.name ?? ""),
      alreadyMoved: !!already?.movedAt,
      welcomeSent: welcomed.some((w: any) => w.userId === l.userId),
      newMoneyKes: already?.movedAt ? Math.max(0, plan.paidKes - Number(already.paidKes)) : plan.paidKes,
    };
  });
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
    for (const entry of plan.entries) {
      await creditPayment(db, { userId, amountKes: entry.amountKes, kind: "carried_over", reference: entry.reference, note: `Carried from ${plan.programme.toUpperCase()}`, recordedByUserId: adminUserId });
    }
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
    results.push({ userId, moved: true });
  }
  return results;
}
