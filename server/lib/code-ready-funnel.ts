import { and, eq, gte, inArray, ne, sql } from "drizzle-orm";
import {
  codeReadyEnrollments,
  codeReadyHandsOnDays,
  codeReadyHandsOnResults,
  codeReadyMpesaPayments,
  codeReadyPaymentEntries,
  codeReadyTeamMembers,
  codeReadyTeams,
  completeFourReferrals,
  users,
} from "../../drizzle/schema";
import { buildFunnel, type FunnelLearner } from "@shared/code-ready-funnel";
import { CODE_READY_FIRST_PAYMENT_KES } from "@shared/code-ready-pricing";

type Db = any;

/** Reads the Code Ready tables and shapes the funnel. Read-only. Admin use only: it carries learner names. */
export async function readFunnel(db: Db, windowDays: number) {
  const nowMs = Date.now();
  const sinceMs = nowMs - windowDays * 86_400_000;
  const since = new Date(sinceMs);

  const fresh = await db.select({ id: users.id, name: users.name, createdAt: users.createdAt }).from(users).where(and(gte(users.createdAt, since), ne(users.role, "admin"))).limit(50_000);
  const enrolled = await db
    .select({ id: users.id, name: users.name, createdAt: users.createdAt, paidKes: codeReadyEnrollments.paidKes, source: codeReadyEnrollments.source, movedAt: codeReadyEnrollments.movedAt })
    .from(codeReadyEnrollments)
    .innerJoin(users, eq(users.id, codeReadyEnrollments.userId))
    .where(ne(users.role, "admin"))
    .limit(50_000);
  const mpesaRows = await db.select({ userId: codeReadyMpesaPayments.userId, status: codeReadyMpesaPayments.status, reason: codeReadyMpesaPayments.failureReason, createdAt: codeReadyMpesaPayments.createdAt }).from(codeReadyMpesaPayments).limit(100_000);
  const entries = await db.select({ userId: codeReadyPaymentEntries.userId, kind: codeReadyPaymentEntries.kind, amountKes: codeReadyPaymentEntries.amountKes, createdAt: codeReadyPaymentEntries.createdAt }).from(codeReadyPaymentEntries).orderBy(codeReadyPaymentEntries.createdAt).limit(200_000);
  const members = await db.select({ userId: codeReadyTeamMembers.userId, teamId: codeReadyTeamMembers.teamId, status: codeReadyTeamMembers.status }).from(codeReadyTeamMembers).limit(100_000);
  const teamRows = await db.select({ id: codeReadyTeams.id, name: codeReadyTeams.name }).from(codeReadyTeams).limit(20_000);
  const days = await db.select({ teamId: codeReadyHandsOnDays.teamId, status: codeReadyHandsOnDays.status }).from(codeReadyHandsOnDays).limit(20_000);
  const signed = await db.select({ userId: codeReadyHandsOnResults.userId }).from(codeReadyHandsOnResults).where(sql`${codeReadyHandsOnResults.signedOffAt} IS NOT NULL`).limit(100_000);
  const referred = await db.select({ id: completeFourReferrals.referredUserId }).from(completeFourReferrals).limit(100_000);

  const mpesaByUser = new Set<number>(mpesaRows.map((m: any) => m.userId));
  const referredIds = new Set<number>(referred.map((r: any) => r.id));
  const everInTeam = new Set<number>(members.map((m: any) => m.userId));
  const activeTeam = new Map<number, number>();
  const sizes = new Map<number, number>();
  for (const m of members as any[]) {
    if (m.status !== "active") continue;
    activeTeam.set(m.userId, m.teamId);
    sizes.set(m.teamId, (sizes.get(m.teamId) ?? 0) + 1);
  }
  const requested = new Set<number>(days.filter((d: any) => d.status !== "cancelled").map((d: any) => d.teamId));

  const money = new Map<number, { running: number; credit: number; first: number | null; last: number | null }>();
  for (const e of entries as any[]) {
    const cur = money.get(e.userId) ?? { running: 0, credit: 0, first: null, last: null };
    cur.running += Number(e.amountKes);
    if (e.kind === "referral_credit") cur.credit += Number(e.amountKes);
    const at = new Date(e.createdAt).getTime();
    if (cur.first === null && cur.running >= CODE_READY_FIRST_PAYMENT_KES) cur.first = at;
    cur.last = at;
    money.set(e.userId, cur);
  }

  const rows = new Map<number, FunnelLearner>();
  const make = (id: number, name: unknown, createdAt: unknown, paidKes: number, source: FunnelLearner["source"], moved: boolean): FunnelLearner => {
    const m = money.get(id);
    const createdAtMs = new Date(createdAt as any).getTime();
    return {
      userId: id,
      name: String(name ?? "").trim() || `User ${id}`,
      createdAtMs,
      cohort: moved ? "moved" : createdAtMs >= sinceMs ? "new" : "other",
      source,
      referred: referredIds.has(id),
      paidKes,
      cashKes: Math.max(0, paidKes - (m?.credit ?? 0)),
      startedPayment: mpesaByUser.has(id),
      lastPaymentAtMs: m?.last ?? null,
      firstPaidAtMs: m?.first ?? null,
      teamId: activeTeam.get(id) ?? null,
      everInTeam: everInTeam.has(id),
    };
  };
  for (const u of fresh as any[]) rows.set(u.id, make(u.id, u.name, u.createdAt, 0, "none", false));
  for (const e of enrolled as any[]) rows.set(e.id, make(e.id, e.name, e.createdAt, Number(e.paidKes ?? 0), e.source, !!e.movedAt));

  const failures = new Map<string, number>();
  let completed = 0, failed = 0, pending = 0;
  for (const m of mpesaRows as any[]) {
    if (m.status === "completed") completed += 1;
    else if (m.status === "failed") {
      failed += 1;
      if (new Date(m.createdAt).getTime() >= nowMs - 30 * 86_400_000) failures.set(String(m.reason ?? "No reason given").slice(0, 80), (failures.get(String(m.reason ?? "No reason given").slice(0, 80)) ?? 0) + 1);
    } else pending += 1;
  }

  return buildFunnel({
    nowMs,
    sinceMs,
    learners: [...rows.values()],
    teams: teamRows.map((t: any) => ({ id: t.id, name: t.name, members: sizes.get(t.id) ?? 0, dayRequested: requested.has(t.id) })),
    signedOffUserIds: new Set<number>(signed.map((s: any) => s.userId)),
    mpesa: { total: mpesaRows.length, completed, failed, pending, topFailures: [...failures.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([reason, n]) => ({ reason, n })) },
  });
}

/** Who invited whom: each person who invited anyone, their colleagues, and where each of them stands. Admin only. */
export async function readReferrals(db: Db) {
  const rows = await db.select({ referrer: completeFourReferrals.referrerUserId, referred: completeFourReferrals.referredUserId }).from(completeFourReferrals).orderBy(completeFourReferrals.createdAt).limit(20_000);
  const ids = [...new Set<number>(rows.flatMap((r: any) => [r.referrer, r.referred]))];
  if (!ids.length) return [];
  const names = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids));
  const enrol = await db.select({ userId: codeReadyEnrollments.userId, paidKes: codeReadyEnrollments.paidKes, movedAt: codeReadyEnrollments.movedAt, pendingTeamId: codeReadyEnrollments.pendingTeamId }).from(codeReadyEnrollments).where(inArray(codeReadyEnrollments.userId, ids));
  const seats = await db.select({ userId: codeReadyTeamMembers.userId, teamId: codeReadyTeamMembers.teamId }).from(codeReadyTeamMembers).where(and(inArray(codeReadyTeamMembers.userId, ids), eq(codeReadyTeamMembers.status, "active")));
  const teams = await db.select({ id: codeReadyTeams.id, name: codeReadyTeams.name }).from(codeReadyTeams).limit(20_000);
  const name = new Map<number, string>(names.map((n: any) => [n.id, String(n.name ?? "").trim() || `User ${n.id}`]));
  const e = new Map<number, any>(enrol.map((x: any) => [x.userId, x]));
  const seat = new Map<number, number>(seats.map((x: any) => [x.userId, x.teamId]));
  const teamName = new Map<number, string>(teams.map((t: any) => [t.id, t.name]));
  const byReferrer = new Map<number, number[]>();
  for (const r of rows as any[]) byReferrer.set(r.referrer, [...(byReferrer.get(r.referrer) ?? []), r.referred]);
  const where = (id: number) => (seat.has(id) ? `In ${teamName.get(seat.get(id)!) ?? "a team"}` : e.get(id)?.pendingTeamId ? `Holding a seat in ${teamName.get(e.get(id).pendingTeamId) ?? "a team"}` : "No team yet");
  return [...byReferrer.entries()]
    .map(([id, list]) => ({
      userId: id,
      name: name.get(id) ?? `User ${id}`,
      moved: !!e.get(id)?.movedAt,
      team: seat.has(id) ? teamName.get(seat.get(id)!) ?? null : null,
      colleagues: list.map((c) => ({ userId: c, name: name.get(c) ?? `User ${c}`, paidKes: Number(e.get(c)?.paidKes ?? 0), where: where(c) })),
    }))
    .sort((a, b) => b.colleagues.length - a.colleagues.length)
    .slice(0, 100);
}
