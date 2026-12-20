import { and, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { codeReadyHandsOnDays, codeReadyHandsOnResults, codeReadyTeamMembers, codeReadyTeams } from "../../drizzle/schema";
import { teamReadiness } from "../../shared/code-ready-readiness";
import { myTeamView } from "./code-ready-teams";
import { wardBoardFor } from "./ward-board";

const rowsOf = (r: any): any[] => (Array.isArray(r) && Array.isArray(r[0]) ? r[0] : Array.isArray(r) ? r : []);

/**
 * Whether the signed-in learner's team is Code Ready, with the four checks. Read-only, computed from the ward board,
 * the verified final exams and the hands-on sign-offs, so it needs no table of its own. Null when not on a team.
 */
export async function teamReadinessFor(db: any, userId: number, now: Date = new Date()) {
  const view = await myTeamView(db, userId);
  if (!view) return null;
  const memberIds = view.members.map((m) => m.userId);
  const board = await wardBoardFor(db, userId, now);
  const exams = memberIds.length
    ? rowsOf(await db.execute(sql`SELECT user_id AS userId, program_type AS programType FROM final_exam_records WHERE user_id IN (${sql.join(memberIds.map((id) => sql`${id}`), sql`, `)}) AND status = 'verified' AND passed = 1 AND program_type IN ('bls','acls')`))
    : [];
  const passes = new Map<number, Set<string>>();
  for (const e of exams) passes.set(Number(e.userId), (passes.get(Number(e.userId)) ?? new Set()).add(String(e.programType)));
  const examPassedIds = memberIds.filter((id) => passes.get(id)?.has("bls") && passes.get(id)?.has("acls"));
  const days = await db.select({ id: codeReadyHandsOnDays.id }).from(codeReadyHandsOnDays).where(eq(codeReadyHandsOnDays.teamId, view.team.id));
  const results = days.length
    ? await db.select({ userId: codeReadyHandsOnResults.userId, signedOffAt: codeReadyHandsOnResults.signedOffAt }).from(codeReadyHandsOnResults).where(inArray(codeReadyHandsOnResults.dayId, days.map((d: { id: number }) => d.id)))
    : [];
  const signedOffAtMs: Record<number, number> = {};
  for (const r of results) if (r.signedOffAt && memberIds.includes(Number(r.userId))) signedOffAtMs[Number(r.userId)] = Math.max(signedOffAtMs[Number(r.userId)] ?? 0, new Date(r.signedOffAt).getTime());
  const readiness = teamReadiness({
    memberIds,
    boardTotal: board?.board.team.total ?? 0,
    boardNeedingAHand: board?.board.team.needsHand ?? 0,
    examPassedIds,
    signedOffAtMs,
    nowMs: now.getTime(),
  });
  return { teamName: view.team.name, place: [view.team.wardName, view.team.facilityName].filter(Boolean).join(", ") || null, ...readiness };
}

/**
 * The public face of readiness, found by the team's code: name, place, whether it is current, and members by first
 * name only. No ids, emails or scores. Null when there is no such team.
 */
export async function publicTeamReadiness(db: any, code: string, now: Date = new Date()) {
  const [team] = await db.select({ id: codeReadyTeams.id }).from(codeReadyTeams).where(eq(codeReadyTeams.code, code)).limit(1);
  if (!team) return null;
  const [first] = await db.select({ userId: codeReadyTeamMembers.userId }).from(codeReadyTeamMembers).where(and(eq(codeReadyTeamMembers.teamId, team.id), eq(codeReadyTeamMembers.status, "active"))).limit(1);
  if (!first) return null;
  const r = await teamReadinessFor(db, first.userId, now);
  const view = await myTeamView(db, first.userId);
  if (!r || !view) return null;
  const firstNames = view.members.map((m) => String(m.firstName ?? "").trim()).filter(Boolean);
  return { teamName: r.teamName, place: r.place, ready: r.ready, lapsed: r.lapsed, validUntilMs: r.validUntilMs, checks: r.checks.map((c) => ({ label: c.label, done: c.done })), firstNames };
}
