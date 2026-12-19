import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { codeReadyEnrollments, codeReadyEvents } from "../../drizzle/schema";
import { movedPayment } from "@shared/code-ready-move";
import { moveLegacyLearner } from "@shared/code-ready-pricing";
import { applyMove, carryMoney, previewMove } from "./code-ready-move";
import { CodeReadyError } from "./code-ready-teams";

/**
 * A NERP or IERP learner switching themselves to Code Ready (owner decision, 17 Dec 2026). Until the launch day it
 * is shown only to learners an admin invited, and to admins. CODE_READY_SWITCH_OPEN=true shows it to everyone.
 */
type Db = any;
type User = { id: number; role?: string | null };

const INVITED = "switch_invited";
export const SWITCHED_MESSAGE = "You have switched to Code Ready. Pay on your Code Ready page: /code-ready/team";

export const switchOpenToAll = () => process.env.CODE_READY_SWITCH_OPEN !== "false";

export async function invitedUserIds(db: Db, userIds: number[]): Promise<Set<number>> {
  if (!userIds.length) return new Set();
  const rows = await db.select({ userId: codeReadyEvents.userId }).from(codeReadyEvents).where(and(inArray(codeReadyEvents.userId, userIds), eq(codeReadyEvents.kind, INVITED)));
  return new Set(rows.map((r: any) => r.userId));
}

export async function inviteToSwitch(db: Db, userIds: readonly number[], adminUserId: number) {
  const already = await invitedUserIds(db, [...userIds]);
  for (const userId of userIds) {
    if (!already.has(userId)) await db.insert(codeReadyEvents).values({ teamId: null, userId, kind: INVITED, detail: `by ${adminUserId}` });
  }
  return { invited: userIds.length };
}

/**
 * Which of these learners have switched. Old payment pages and reminders ask this; if Code Ready cannot be read
 * they carry on as before.
 */
export async function switchedUserIds(db: Db, userIds: number[]): Promise<Set<number>> {
  if (!userIds.length) return new Set();
  try {
    const rows = await db.select({ userId: codeReadyEnrollments.userId }).from(codeReadyEnrollments).where(and(inArray(codeReadyEnrollments.userId, userIds), isNotNull(codeReadyEnrollments.movedAt)));
    return new Set(rows.map((r: any) => r.userId));
  } catch (error) {
    console.warn("[CodeReady] switch lookup skipped:", error instanceof Error ? error.message : error);
    return new Set();
  }
}

export const hasSwitched = async (db: Db, userId: number) => (await switchedUserIds(db, [userId])).has(userId);

/** Brings over money paid on the old programme since the switch. True when something was added. */
export async function carryNewMoney(db: Db, userId: number): Promise<boolean> {
  try {
    const [row] = await previewMove(db, userId);
    if (!row || row.blocked || row.newMoneyKes <= 0) return false;
    await carryMoney(db, row, userId);
    return true;
  } catch (error) {
    console.warn("[CodeReady] carry skipped:", error instanceof Error ? error.message : error);
    return false;
  }
}

export async function switchOffer(db: Db, user: User) {
  const [e] = await db.select({ movedAt: codeReadyEnrollments.movedAt }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, user.id)).limit(1);
  if (e?.movedAt) return { status: "switched" as const };
  if (!switchOpenToAll() && user.role !== "admin" && !(await invitedUserIds(db, [user.id])).has(user.id)) return null;
  const rows = await previewMove(db, user.id);
  if (!rows.length) return null;
  // A sponsored fee, a record that does not add up or two programmes needs a person to look first.
  if (rows.some((r) => r.blocked)) return { status: "check" as const };
  const plan = rows[0];
  const option = (keepsAclsCard: boolean) => ({
    ...moveLegacyLearner({ paidKes: plan.paidKes, keepsAclsCard, alreadyOpenedStage: plan.openedStage }),
    next: movedPayment({ paidKes: plan.paidKes, keepsAclsCard, openedStage: plan.openedStage }),
  });
  return {
    status: "available" as const,
    programme: plan.programme,
    paidKes: plan.paidKes,
    keep: option(true),
    // Above KES 7,000 the card may already be bought, so dropping it is not offered.
    drop: plan.flags.includes("paid_over_7000_check_card_bought") ? null : option(false),
  };
}

export async function switchToCodeReady(db: Db, user: User, keepsAclsCard: boolean) {
  const offer = await switchOffer(db, user);
  if (offer?.status === "switched") return { switched: true as const };
  if (offer?.status !== "available") throw new CodeReadyError("bad_request", "Switching is not open for your account yet. Contact us if you think it should be.");
  if (!keepsAclsCard && !offer.drop) throw new CodeReadyError("bad_request", "Your AHA card may already be bought. Keep it for now and contact us.");
  const [result] = await applyMove(db, [user.id], user.id);
  if (!result?.moved) throw new CodeReadyError("bad_request", "We need to check your record first. Contact us.");
  await db.update(codeReadyEnrollments).set({ keepsAclsCard }).where(eq(codeReadyEnrollments.userId, user.id));
  await db.insert(codeReadyEvents).values({ teamId: null, userId: user.id, kind: "switched_by_learner", detail: keepsAclsCard ? "card kept" : "card dropped" });
  return { switched: true as const };
}
