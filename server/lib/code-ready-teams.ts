import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { randomInt } from "node:crypto";
import {
  codeReadyEnrollments,
  codeReadyEvents,
  codeReadyPaymentEntries,
  codeReadyTeamMembers,
  codeReadyTeams,
  completeFourReferrals,
  inAppNotifications,
  users,
} from "../../drizzle/schema";
import { CODE_READY_FIRST_PAYMENT_KES } from "@shared/code-ready-pricing";
import {
  autoTeamName,
  canLeaveTeam,
  cleanTeamName,
  canStartTeam,
  canTakeSeat,
  makeTeamCode,
  TEAM_MAX_MEMBERS,
  nextOrganiser,
  TEAM_BLOCK_MESSAGES,
  type TeamBlock,
  type TeamMode,
  type TeamSnapshot,
  type TeamVisibility,
} from "@shared/code-ready-teams";
import { readCodeReadySponsorships } from "./code-ready-sponsorship";

/**
 * Code Ready teams: the database side. Everything that changes seats runs in one transaction with the team row
 * locked, so two people taking the last seat cannot both succeed. Payments stay with the person (the ledger),
 * never with the seat.
 *
 * Switch: learners see teams only when CODE_READY_TEAMS_ENABLED=true (admins always can, for testing).
 */
export const codeReadyTeamsEnabled = (user: { role?: string | null } | null | undefined) =>
  user?.role === "admin" || process.env.CODE_READY_TEAMS_ENABLED === "true";

type Db = any; // drizzle mysql2 database or transaction

export class CodeReadyError extends Error {
  constructor(public readonly block: TeamBlock | "not_found" | "not_organiser" | "bad_request", message: string) {
    super(message);
  }
}
/** drizzle wraps the driver error, so the MySQL code can sit on `cause`. */
const isDuplicate = (e: any) => e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
const blocked = (block: TeamBlock) => new CodeReadyError(block, TEAM_BLOCK_MESSAGES[block]);

async function logEvent(db: Db, e: { teamId?: number | null; userId?: number | null; kind: string; detail?: string }) {
  await db.insert(codeReadyEvents).values({ teamId: e.teamId ?? null, userId: e.userId ?? null, kind: e.kind, detail: e.detail?.slice(0, 500) ?? null });
}

export async function getPaidKes(db: Db, userId: number): Promise<number> {
  const [row] = await db.select({ paidKes: codeReadyEnrollments.paidKes }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  return row?.paidKes ?? 0;
}

async function getEffectivePaidKes(db: Db, userId: number): Promise<number> {
  const paidKes = await getPaidKes(db, userId);
  const sponsorship = await readCodeReadySponsorships(db, userId);
  return Math.min(7000, paidKes + sponsorship.sponsoredKes);
}

export async function getActiveMembership(db: Db, userId: number) {
  const [row] = await db
    .select({ memberId: codeReadyTeamMembers.id, teamId: codeReadyTeamMembers.teamId, joinedAt: codeReadyTeamMembers.joinedAt })
    .from(codeReadyTeamMembers)
    .where(and(eq(codeReadyTeamMembers.userId, userId), eq(codeReadyTeamMembers.status, "active")))
    .limit(1);
  return row ?? null;
}

async function activeCount(db: Db, teamId: number): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(codeReadyTeamMembers)
    .where(and(eq(codeReadyTeamMembers.teamId, teamId), eq(codeReadyTeamMembers.status, "active")));
  return Number(row?.n ?? 0);
}

const snapshot = (team: typeof codeReadyTeams.$inferSelect, memberCount: number): TeamSnapshot => ({
  status: team.status,
  visibility: team.visibility as TeamVisibility,
  memberCount,
  handsOnLocked: !!team.handsOnLockedAt,
});

async function lockTeamByCode(tx: Db, code: string) {
  const [team] = await tx.select().from(codeReadyTeams).where(eq(codeReadyTeams.code, code)).limit(1).for("update");
  if (!team) throw new CodeReadyError("not_found", "No team with that code.");
  return team as typeof codeReadyTeams.$inferSelect;
}

export async function ensureEnrollment(db: Db, userId: number, source: "direct" | "nerp" | "ierp" | "admin" = "direct") {
  await db.insert(codeReadyEnrollments).values({ userId, source }).onDuplicateKeyUpdate({ set: { userId } });
}

async function insertMember(tx: Db, teamId: number, userId: number) {
  await tx.insert(codeReadyTeamMembers).values({ teamId, userId, activeUserId: userId, status: "active" });
}

/** Ends an active seat. Hands the organiser role on, or closes the team when nobody is left. */
async function endSeat(tx: Db, team: typeof codeReadyTeams.$inferSelect, userId: number, how: { status: "moved" | "left"; movedToTeamId?: number }) {
  await tx
    .update(codeReadyTeamMembers)
    .set({ status: how.status, activeUserId: null, endedAt: new Date(), movedToTeamId: how.movedToTeamId ?? null })
    .where(and(eq(codeReadyTeamMembers.teamId, team.id), eq(codeReadyTeamMembers.userId, userId), eq(codeReadyTeamMembers.status, "active")));
  const remaining = await tx
    .select({ id: codeReadyTeamMembers.id, userId: codeReadyTeamMembers.userId, joinedAt: codeReadyTeamMembers.joinedAt })
    .from(codeReadyTeamMembers)
    .where(and(eq(codeReadyTeamMembers.teamId, team.id), eq(codeReadyTeamMembers.status, "active")));
  if (!remaining.length) {
    await tx.update(codeReadyTeams).set({ status: "closed" }).where(eq(codeReadyTeams.id, team.id));
    await logEvent(tx, { teamId: team.id, userId, kind: "team_closed", detail: "No members left" });
    return;
  }
  if (team.organiserUserId === userId) {
    const next = nextOrganiser(remaining.map((r: any) => ({ id: r.id, userId: r.userId, joinedAtMs: new Date(r.joinedAt).getTime() })));
    if (next !== null) {
      await tx.update(codeReadyTeams).set({ organiserUserId: next }).where(eq(codeReadyTeams.id, team.id));
      await logEvent(tx, { teamId: team.id, userId: next, kind: "organiser_changed", detail: `Was user ${userId}` });
    }
  }
}

export async function createTeam(
  db: Db,
  userId: number,
  input: { name: string; facilityName?: string | null; facilityId?: number | null; wardName?: string | null; county?: string | null; mode: TeamMode },
) {
  const created = await createTeamRow(db, userId, input);
  await pullInColleagues(db, userId);
  return created;
}

async function createTeamRow(
  db: Db,
  userId: number,
  input: { name: string; facilityName?: string | null; facilityId?: number | null; wardName?: string | null; county?: string | null; mode: TeamMode },
): Promise<{ teamId: number; code: string }> {
  return db.transaction(async (tx: Db) => {
    const paidKes = await getEffectivePaidKes(tx, userId);
    const membership = await getActiveMembership(tx, userId);
    const can = canStartTeam({ paidKes, inActiveTeam: !!membership });
    if (!can.ok) throw blocked(can.block);
    const visibility: TeamVisibility = input.mode === "ward" ? "private" : "open";
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = makeTeamCode(randomInt);
      try {
        const res = await tx.insert(codeReadyTeams).values({
          code,
          name: input.name.trim(),
          organiserUserId: userId,
          facilityName: input.facilityName?.trim() || null,
          facilityId: input.facilityId ?? null,
          wardName: input.wardName?.trim() || null,
          county: input.county?.trim() || null,
          mode: input.mode,
          visibility,
        });
        const teamId = Number((res as any)[0]?.insertId);
        await insertMember(tx, teamId, userId);
        await logEvent(tx, { teamId, userId, kind: "team_created", detail: input.mode });
        return { teamId, code };
      } catch (e: any) {
        if (!isDuplicate(e) || attempt === 5) throw e;
      }
    }
    throw new CodeReadyError("bad_request", "Could not create a team code. Try again.");
  });
}

/** Joins (or, with `moving`, moves to) the team with this code. */
export async function takeSeat(db: Db, userId: number, code: string, moving: boolean) {
  return db.transaction(async (tx: Db) => {
    const team = await lockTeamByCode(tx, code);
    const paidKes = await getEffectivePaidKes(tx, userId);
    const current = await getActiveMembership(tx, userId);
    const count = await activeCount(tx, team.id);
    const can = canTakeSeat({ paidKes, currentTeamId: current?.teamId ?? null, targetTeamId: team.id, target: snapshot(team, count), moving });
    if (!can.ok) throw blocked(can.block);
    if (current) {
      const [from] = await tx.select().from(codeReadyTeams).where(eq(codeReadyTeams.id, current.teamId)).limit(1).for("update");
      const leave = canLeaveTeam({ handsOnLocked: !!from?.handsOnLockedAt });
      if (!leave.ok) throw blocked(leave.block);
      await endSeat(tx, from, userId, { status: "moved" });
    }
    await insertMember(tx, team.id, userId);
    await tx.update(codeReadyEnrollments).set({ pendingTeamId: null }).where(eq(codeReadyEnrollments.userId, userId));
    await logEvent(tx, { teamId: team.id, userId, kind: current ? "member_moved_in" : "member_joined", detail: current ? `From team ${current.teamId}` : undefined });
    return { teamId: team.id, code: team.code };
  });
}

export async function leaveTeam(db: Db, userId: number) {
  return db.transaction(async (tx: Db) => {
    const current = await getActiveMembership(tx, userId);
    if (!current) throw new CodeReadyError("not_found", "You are not in a team.");
    const [team] = await tx.select().from(codeReadyTeams).where(eq(codeReadyTeams.id, current.teamId)).limit(1).for("update");
    const can = canLeaveTeam({ handsOnLocked: !!team?.handsOnLockedAt });
    if (!can.ok) throw blocked(can.block);
    await endSeat(tx, team, userId, { status: "left" });
    await logEvent(tx, { teamId: team.id, userId, kind: "member_left" });
    return { teamId: team.id };
  });
}

/**
 * Remembers the team a not-yet-paid learner followed a link to, so they join the moment their first KES 1,000 lands.
 * Returns whether they joined straight away.
 */
export async function joinOrRemember(db: Db, userId: number, code: string): Promise<{ joined: true; teamId: number } | { joined: false; needsPayment: true; teamName: string }> {
  const paidKes = await getEffectivePaidKes(db, userId);
  if (paidKes >= CODE_READY_FIRST_PAYMENT_KES) {
    const r = await takeSeat(db, userId, code, !!(await getActiveMembership(db, userId)));
    return { joined: true, teamId: r.teamId };
  }
  const [team] = await db.select().from(codeReadyTeams).where(eq(codeReadyTeams.code, code)).limit(1);
  if (!team) throw new CodeReadyError("not_found", "No team with that code.");
  if (team.status === "closed") throw blocked("team_closed");
  await ensureEnrollment(db, userId);
  await db.update(codeReadyEnrollments).set({ pendingTeamId: team.id }).where(eq(codeReadyEnrollments.userId, userId));
  await logEvent(db, { teamId: team.id, userId, kind: "join_waiting_for_payment" });
  return { joined: false, needsPayment: true, teamName: team.name };
}

/**
 * Adds a payment to the learner's Code Ready ledger. Safe to call twice with the same reference. If the learner
 * had followed a team link before paying and has now paid the first step, they join that team.
 */
export async function creditPayment(
  db: Db,
  input: { userId: number; amountKes: number; kind: "mpesa" | "bank" | "cash" | "carried_over" | "admin_credit" | "referral_credit"; reference: string; note?: string; recordedByUserId?: number },
) {
  if (!Number.isInteger(input.amountKes) || input.amountKes <= 0) throw new CodeReadyError("bad_request", "Amount must be a whole number of shillings above zero.");
  const result = await db.transaction(async (tx: Db) => {
    try {
      await tx.insert(codeReadyPaymentEntries).values({
        userId: input.userId,
        amountKes: input.amountKes,
        kind: input.kind,
        reference: input.reference,
        note: input.note?.slice(0, 255) ?? null,
        recordedByUserId: input.recordedByUserId ?? null,
      });
    } catch (e: any) {
      if (isDuplicate(e)) return { credited: false as const, paidKes: await getPaidKes(tx, input.userId), pendingTeamCode: null as string | null };
      throw e;
    }
    await ensureEnrollment(tx, input.userId, input.kind === "carried_over" ? "nerp" : "direct");
    await tx
      .update(codeReadyEnrollments)
      .set({ paidKes: sql`${codeReadyEnrollments.paidKes} + ${input.amountKes}` })
      .where(eq(codeReadyEnrollments.userId, input.userId));
    await logEvent(tx, { userId: input.userId, kind: "payment_credited", detail: `${input.kind} ${input.amountKes}` });
    const [enrol] = await tx.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, input.userId)).limit(1);
    let pendingTeamCode: string | null = null;
    const effectivePaidKes = enrol
      ? Math.min(7000, Number(enrol.paidKes ?? 0) + (await readCodeReadySponsorships(tx, input.userId)).sponsoredKes)
      : 0;
    if (enrol?.pendingTeamId && effectivePaidKes >= CODE_READY_FIRST_PAYMENT_KES) {
      const [t] = await tx.select({ code: codeReadyTeams.code }).from(codeReadyTeams).where(eq(codeReadyTeams.id, enrol.pendingTeamId)).limit(1);
      pendingTeamCode = t?.code ?? null;
    }
    return { credited: true as const, paidKes: enrol?.paidKes ?? input.amountKes, pendingTeamCode };
  });
  // Joining the remembered team is a separate step: if the team filled up or closed meanwhile, the payment still stands.
  let joinedTeamId: number | null = null;
  if (result.pendingTeamCode) {
    try {
      joinedTeamId = (await takeSeat(db, input.userId, result.pendingTeamCode, false)).teamId;
      await pullInColleagues(db, input.userId);
    } catch (e) {
      if (!(e instanceof CodeReadyError)) throw e;
      await logEvent(db, { userId: input.userId, kind: "pending_join_failed", detail: e.block });
    }
  }
  // A colleague who came through someone's link and has no team yet takes a seat in that person's team.
  if (result.credited && !joinedTeamId && (await getEffectivePaidKes(db, input.userId)) >= CODE_READY_FIRST_PAYMENT_KES) {
    const placed = await placeWithReferrer(db, input.userId);
    if (placed.teamId) joinedTeamId = placed.teamId;
  }
  // The person whose link brought them earns credit once they have paid KES 3,000 of their own money.
  if (result.credited && (input.kind === "mpesa" || input.kind === "bank" || input.kind === "cash")) {
    const { awardColleagueCredit } = await import("./code-ready-reward");
    await awardColleagueCredit(db, input.userId);
  }
  return { credited: result.credited, paidKes: result.paidKes, joinedTeamId };
}

// ── Colleagues: whoever shared a link and whoever followed it train in the same team ─────────────────────────

export type ColleaguePlacement = "no_referrer" | "already_in_team" | "already_waiting" | "placed" | "held" | "started_own";

/** Seats in use: people in the team plus people holding a seat until their first payment. */
export async function seatsTaken(db: Db, teamId: number): Promise<number> {
  const [row] = await db.select({ n: sql<number>`COUNT(*)` }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.pendingTeamId, teamId));
  return (await activeCount(db, teamId)) + Number(row?.n ?? 0);
}

/**
 * Everyone has a team named after them. This makes it real (a row, with them as founder and first member) the first
 * time it is needed: when a colleague arrives through their link, or when they start it themselves. A founder's own
 * seat is not held back for payment. Safe to call twice.
 */
export async function ensureTeamFor(db: Db, userId: number): Promise<{ teamId: number; code: string; created: boolean }> {
  const existing = await getActiveMembership(db, userId);
  if (existing) {
    const [t] = await db.select({ code: codeReadyTeams.code }).from(codeReadyTeams).where(eq(codeReadyTeams.id, existing.teamId)).limit(1);
    return { teamId: existing.teamId, code: t.code as string, created: false };
  }
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  try {
    return await db.transaction(async (tx: Db) => {
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = makeTeamCode(randomInt);
        try {
          const res = await tx.insert(codeReadyTeams).values({ code, name: autoTeamName(u?.name), organiserUserId: userId, mode: "ward", visibility: "private" });
          const teamId = Number((res as any)[0]?.insertId);
          await insertMember(tx, teamId, userId);
          await tx.update(codeReadyEnrollments).set({ pendingTeamId: null }).where(eq(codeReadyEnrollments.userId, userId));
          await logEvent(tx, { teamId, userId, kind: "team_created", detail: "founder team" });
          return { teamId, code, created: true };
        } catch (e: any) {
          if (!isDuplicate(e) || attempt === 5) throw e;
        }
      }
      throw new CodeReadyError("bad_request", "Could not create a team code. Try again.");
    });
  } catch (e: any) {
    // Two requests at once: the other one won, so use its team.
    if (isDuplicate(e)) return ensureTeamFor(db, userId);
    throw e;
  }
}

/** The founder (organiser) renames their team. */
export async function renameTeam(db: Db, userId: number, rawName: string) {
  const name = cleanTeamName(rawName);
  if (!name) throw new CodeReadyError("bad_request", "Use 2 to 40 characters for the team name.");
  const m = await getActiveMembership(db, userId);
  if (!m) throw new CodeReadyError("not_found", "You are not in a team.");
  const [team] = await db.select().from(codeReadyTeams).where(eq(codeReadyTeams.id, m.teamId)).limit(1);
  if (team.organiserUserId !== userId) throw new CodeReadyError("not_organiser", "Only the team founder renames the team.");
  await db.update(codeReadyTeams).set({ name }).where(eq(codeReadyTeams.id, team.id));
  await logEvent(db, { teamId: team.id, userId, kind: "team_renamed", detail: name });
  return { name };
}

/** A team in the sharer's family (founded by one of their earlier colleagues) that still has a seat, newest first. */
async function overflowTeamWithSeat(db: Db, referrerId: number): Promise<{ code: string } | null> {
  const rows = await db
    .select({ team: codeReadyTeams })
    .from(codeReadyTeams)
    .innerJoin(completeFourReferrals, eq(completeFourReferrals.referredUserId, codeReadyTeams.organiserUserId))
    .where(and(eq(completeFourReferrals.referrerUserId, referrerId), eq(codeReadyTeams.status, "forming"), isNull(codeReadyTeams.handsOnLockedAt)))
    .orderBy(desc(codeReadyTeams.createdAt))
    .limit(10);
  for (const r of rows as any[]) if ((await seatsTaken(db, r.team.id)) < TEAM_MAX_MEMBERS) return { code: r.team.code as string };
  return null;
}

/**
 * Puts one colleague in the team of the person whose link brought them, whichever ward or hospital either works in.
 * The sharer's team is made if it does not exist yet. When it is full, closed or locked, the colleague joins a team
 * founded by one of the sharer's earlier colleagues, or starts their own. Someone who already has a team or a held
 * seat is left alone (their own choice wins). Never throws for a rules reason: the reason is returned and logged.
 */
export async function placeWithReferrer(db: Db, colleagueId: number): Promise<{ result: ColleaguePlacement; teamId: number | null }> {
  const none = (result: ColleaguePlacement) => ({ result, teamId: null as number | null });
  try {
    const [ref] = await db.select({ referrerUserId: completeFourReferrals.referrerUserId }).from(completeFourReferrals).where(eq(completeFourReferrals.referredUserId, colleagueId)).limit(1);
    if (!ref || ref.referrerUserId === colleagueId) return none("no_referrer");
    if (await getActiveMembership(db, colleagueId)) return none("already_in_team");
    const [enrol] = await db.select({ pendingTeamId: codeReadyEnrollments.pendingTeamId }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, colleagueId)).limit(1);
    if (enrol?.pendingTeamId) return none("already_waiting");
    const theirs = await ensureTeamFor(db, ref.referrerUserId);
    const [team] = await db.select().from(codeReadyTeams).where(eq(codeReadyTeams.id, theirs.teamId)).limit(1);
    const open = team && team.status !== "closed" && !team.handsOnLockedAt && (await seatsTaken(db, team.id)) < TEAM_MAX_MEMBERS;
    const target = open ? { code: team.code as string, teamId: team.id as number } : await (async () => {
      const next = await overflowTeamWithSeat(db, ref.referrerUserId);
      return next ? { code: next.code, teamId: null as number | null } : null;
    })();
    if (!target) {
      const own = await ensureTeamFor(db, colleagueId);
      await logEvent(db, { teamId: own.teamId, userId: colleagueId, kind: "colleague_started_own", detail: `inviter ${ref.referrerUserId}'s team is full` });
      return { result: "started_own", teamId: own.teamId };
    }
    const joined = await joinOrRemember(db, colleagueId, target.code);
    const teamId = joined.joined ? joined.teamId : target.teamId;
    await logEvent(db, { teamId, userId: colleagueId, kind: "colleague_placed", detail: `with user ${ref.referrerUserId}${joined.joined ? "" : " (held until first payment)"}` });
    await tellSharerColleagueJoined(db, ref.referrerUserId, colleagueId);
    return { result: joined.joined ? "placed" : "held", teamId };
  } catch (e) {
    if (!(e instanceof CodeReadyError)) throw e;
    await logEvent(db, { userId: colleagueId, kind: "colleague_not_placed", detail: e.block });
    return none("already_waiting");
  }
}

/**
 * Tells the person whose link was used that a colleague has joined, once per colleague, by first name only, with how far
 * they are toward the free PALS and NRP coursework. Best effort: it never throws and never changes the placement.
 */
export async function tellSharerColleagueJoined(db: Db, sharerId: number, colleagueId: number): Promise<void> {
  try {
    const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, colleagueId)).limit(1);
    const first = String(u?.name ?? "").trim().split(/\s+/)[0] || "A colleague";
    const [c] = await db.select({ n: sql<number>`COUNT(*)` }).from(completeFourReferrals).where(eq(completeFourReferrals.referrerUserId, sharerId));
    const joined = Number(c?.n ?? 0);
    const toPals = Math.max(0, 2 - joined);
    const line = toPals > 0
      ? `${joined} joined through your link. ${toPals} more who pay KES 3,000 unlock free PALS coursework and simulations.`
      : `${joined} joined through your link. Colleagues who pay KES 3,000 earn you PALS coursework, and 5 of them add NRP.`;
    const [already] = await db.select({ id: inAppNotifications.id }).from(inAppNotifications).where(eq(inAppNotifications.dedupeKey, `code-ready-joined:${sharerId}:${colleagueId}`)).limit(1);
    if (already) return;
    await db.insert(inAppNotifications).values({
      userId: sharerId, type: "code_ready_colleague_joined", domain: "learning",
      title: `${first} joined your team`, body: line, actionUrl: "/code-ready/team",
      dedupeKey: `code-ready-joined:${sharerId}:${colleagueId}`, relatedId: colleagueId, read: false,
    });
  } catch {
    // The note is a courtesy; a failure must not affect the placement.
  }
}

/** When someone starts or takes a team, the colleagues who came through their link and have no team join it, oldest first, until it is full. */
export async function pullInColleagues(db: Db, referrerId: number): Promise<{ placed: number }> {
  try {
    const theirs = await getActiveMembership(db, referrerId);
    if (!theirs) return { placed: 0 };
    const rows = await db.select({ id: completeFourReferrals.referredUserId }).from(completeFourReferrals).where(eq(completeFourReferrals.referrerUserId, referrerId)).orderBy(asc(completeFourReferrals.createdAt)).limit(40);
    let placed = 0;
    for (const { id } of rows as { id: number }[]) {
      if (id === referrerId) continue;
      const r = await placeWithReferrer(db, id);
      if (r.result === "placed" || r.result === "held") placed += 1;
    }
    return { placed };
  } catch (error) {
    console.warn("[CodeReady] colleague placement skipped:", error instanceof Error ? error.message : error);
    return { placed: 0 };
  }
}

/**
 * For someone who already invited colleagues (for example on NERP or IERP, before teams existed): makes their team
 * and brings those colleagues into it. Does nothing for someone nobody has invited. True when a team was made or filled.
 */
export async function buildFounderTeamIfInvited(db: Db, userId: number): Promise<boolean> {
  try {
    const [row] = await db.select({ n: sql<number>`COUNT(*)` }).from(completeFourReferrals).where(eq(completeFourReferrals.referrerUserId, userId));
    if (!Number(row?.n ?? 0)) return false;
    await ensureTeamFor(db, userId);
    const { placed } = await pullInColleagues(db, userId);
    return placed > 0;
  } catch (error) {
    console.warn("[CodeReady] founder team skipped:", error instanceof Error ? error.message : error);
    return false;
  }
}

/** The same, for every moved learner who has invited colleagues and has no team yet. Safe to repeat. */
export async function buildFounderTeams(db: Db): Promise<{ founders: number; colleaguesPlaced: number }> {
  const rows = await db
    .selectDistinct({ id: completeFourReferrals.referrerUserId })
    .from(completeFourReferrals)
    .innerJoin(codeReadyEnrollments, eq(codeReadyEnrollments.userId, completeFourReferrals.referrerUserId))
    .where(sql`${codeReadyEnrollments.movedAt} IS NOT NULL`)
    .limit(5000);
  let founders = 0;
  let colleaguesPlaced = 0;
  for (const { id } of rows as { id: number }[]) {
    const had = await getActiveMembership(db, id);
    await ensureTeamFor(db, id);
    const { placed } = await pullInColleagues(db, id);
    if (!had) founders += 1;
    colleaguesPlaced += placed;
  }
  return { founders, colleaguesPlaced };
}

/** What the learner should see about colleagues: who invited them, and who is waiting for them. First names only. */
export async function colleagueView(db: Db, userId: number, hasTeam: boolean, teamId?: number | null) {
  const firstName = (n: unknown, fallback: string) => String(n ?? fallback).trim().split(/\s+/)[0] || fallback;
  let invitedBy: { firstName: string; hasTeam: boolean } | null = null;
  const [ref] = await db.select({ referrerUserId: completeFourReferrals.referrerUserId }).from(completeFourReferrals).where(eq(completeFourReferrals.referredUserId, userId)).limit(1);
  if (ref && !hasTeam) {
    const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, ref.referrerUserId)).limit(1);
    invitedBy = { firstName: firstName(u?.name, "A colleague"), hasTeam: !!(await getActiveMembership(db, ref.referrerUserId)) };
  }
  const waiting: { firstName: string; paidKes: number }[] = [];
  if (!hasTeam) {
    const rows = await db
      .select({ id: completeFourReferrals.referredUserId, name: users.name, paidKes: codeReadyEnrollments.paidKes })
      .from(completeFourReferrals)
      .innerJoin(users, eq(users.id, completeFourReferrals.referredUserId))
      .leftJoin(codeReadyEnrollments, eq(codeReadyEnrollments.userId, completeFourReferrals.referredUserId))
      .where(eq(completeFourReferrals.referrerUserId, userId))
      .orderBy(asc(completeFourReferrals.createdAt))
      .limit(40);
    for (const r of rows as any[]) {
      if (r.id === userId || (await getActiveMembership(db, r.id))) continue;
      waiting.push({ firstName: firstName(r.name, "Colleague"), paidKes: Number(r.paidKes ?? 0) });
    }
  }
  // People holding a seat in this team until their first KES 1,000 lands: the founder should see them too.
  const held: { firstName: string }[] = [];
  if (hasTeam && teamId) {
    const rows = await db
      .select({ name: users.name })
      .from(codeReadyEnrollments)
      .innerJoin(users, eq(users.id, codeReadyEnrollments.userId))
      .where(eq(codeReadyEnrollments.pendingTeamId, teamId))
      .limit(20);
    for (const r of rows as any[]) held.push({ firstName: firstName(r.name, "Colleague") });
  }
  return { invitedBy, waiting, held };
}

/** What a stranger holding the link may see: no names beyond the organiser's first name, no member list. */
export async function teamPreview(db: Db, code: string) {
  const [team] = await db.select().from(codeReadyTeams).where(eq(codeReadyTeams.code, code)).limit(1);
  if (!team) throw new CodeReadyError("not_found", "No team with that code.");
  const [org] = await db.select({ name: users.name }).from(users).where(eq(users.id, team.organiserUserId)).limit(1);
  const memberCount = await activeCount(db, team.id);
  return {
    code: team.code,
    name: team.name,
    facilityName: team.facilityName,
    wardName: team.wardName,
    county: team.county,
    mode: team.mode as TeamMode,
    status: team.status,
    memberCount,
    handsOnLocked: !!team.handsOnLockedAt,
    organiserFirstName: String(org?.name ?? "Your colleague").trim().split(/\s+/)[0] || "Your colleague",
  };
}

export type OpenTeam = { id: number; code: string; name: string; county: string | null; mode: TeamMode; memberCount: number; createdAtMs: number };

export async function listOpenTeams(db: Db, county: string | null): Promise<OpenTeam[]> {
  const rows = await db
    .select({ team: codeReadyTeams, n: sql<number>`COUNT(${codeReadyTeamMembers.id})` })
    .from(codeReadyTeams)
    .leftJoin(codeReadyTeamMembers, and(eq(codeReadyTeamMembers.teamId, codeReadyTeams.id), eq(codeReadyTeamMembers.status, "active")))
    .where(and(eq(codeReadyTeams.visibility, "open"), eq(codeReadyTeams.status, "forming"), isNull(codeReadyTeams.handsOnLockedAt)))
    .groupBy(codeReadyTeams.id)
    .orderBy(desc(codeReadyTeams.createdAt))
    .limit(200);
  return rows.map((r: any) => ({
    id: r.team.id as number,
    code: r.team.code as string,
    name: r.team.name as string,
    county: r.team.county as string | null,
    mode: r.team.mode as TeamMode,
    memberCount: Number(r.n),
    createdAtMs: new Date(r.team.createdAt).getTime(),
  })).filter((t: any) => !county || t.mode === "open_online" || (t.county ?? "").toLowerCase() === county.toLowerCase());
}

export type MyTeamView = {
  team: { id: number; code: string; name: string; facilityName: string | null; wardName: string | null; county: string | null; mode: TeamMode; visibility: TeamVisibility; handsOnLocked: boolean; organiserUserId: number };
  members: { userId: number; firstName: string; isOrganiser: boolean; isYou: boolean; paidKes: number }[];
};

export async function myTeamView(db: Db, userId: number): Promise<MyTeamView | null> {
  const membership = await getActiveMembership(db, userId);
  if (!membership) return null;
  const [team] = await db.select().from(codeReadyTeams).where(eq(codeReadyTeams.id, membership.teamId)).limit(1);
  const members = await db
    .select({ userId: codeReadyTeamMembers.userId, joinedAt: codeReadyTeamMembers.joinedAt, name: users.name, paidKes: codeReadyEnrollments.paidKes })
    .from(codeReadyTeamMembers)
    .innerJoin(users, eq(users.id, codeReadyTeamMembers.userId))
    .leftJoin(codeReadyEnrollments, eq(codeReadyEnrollments.userId, codeReadyTeamMembers.userId))
    .where(and(eq(codeReadyTeamMembers.teamId, team.id), eq(codeReadyTeamMembers.status, "active")))
    .orderBy(asc(codeReadyTeamMembers.joinedAt));
  return {
    team: { id: team.id as number, code: team.code as string, name: team.name as string, facilityName: team.facilityName as string | null, wardName: team.wardName as string | null, county: team.county as string | null, mode: team.mode as TeamMode, visibility: team.visibility as TeamVisibility, handsOnLocked: !!team.handsOnLockedAt, organiserUserId: team.organiserUserId as number },
    members: members.map((m: any) => ({
      userId: m.userId as number,
      firstName: String(m.name ?? "Teammate").trim().split(/\s+/)[0] || "Teammate",
      isOrganiser: m.userId === team.organiserUserId,
      isYou: m.userId === userId,
      paidKes: Number(m.paidKes ?? 0),
    })),
  };
}

export const memberIds = async (db: Db, teamId: number): Promise<number[]> =>
  (await db.select({ userId: codeReadyTeamMembers.userId }).from(codeReadyTeamMembers).where(and(eq(codeReadyTeamMembers.teamId, teamId), eq(codeReadyTeamMembers.status, "active")))).map((r: any) => r.userId);

export const isActiveMember = async (db: Db, teamId: number, userId: number) => (await memberIds(db, teamId)).includes(userId);
