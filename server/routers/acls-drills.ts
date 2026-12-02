import { z } from "zod";
import { sql } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { assertTrainingWorkspaceOrAdmin } from "../lib/training-workspace-guard";
import { ACLS_DRILL_ROLES, ACLS_ROLE_INFO, pickDrillQuestions, scoreDrill } from "@shared/acls-role-drills";

const role = z.enum(ACLS_DRILL_ROLES);
export const ACLS_LEADER_RUNS_REQUIRED = 3;

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}
const rowsOf = (r: unknown) => ((r as unknown) as any[][])[0] as any[];

export const aclsDrillsRouter = router({
  /** Start a role drill. Questions are returned without the answer key. */
  start: protectedProcedure.input(z.object({ role })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb();
    // One open drill per learner and role: reuse it so refreshing cannot be used to reroll questions.
    const open = rowsOf(await db.execute(sql`SELECT id, seed FROM acls_role_drills WHERE user_id = ${ctx.user.id} AND role = ${input.role} AND status = 'open' ORDER BY id DESC LIMIT 1`));
    let drillId: number; let seed: number;
    if (open.length) { drillId = Number(open[0].id); seed = Number(open[0].seed); }
    else {
      seed = randomInt(1, 2_000_000_000);
      const res = (await db.execute(sql`INSERT INTO acls_role_drills (user_id, role, seed) VALUES (${ctx.user.id}, ${input.role}, ${seed})`) as unknown as any[])[0];
      drillId = Number(res.insertId);
    }
    const questions = pickDrillQuestions(input.role, seed).map(({ id, situation, options }) => ({ id, situation, options }));
    return { drillId, role: input.role, info: ACLS_ROLE_INFO[input.role], questions };
  }),

  submit: protectedProcedure.input(z.object({ drillId: z.number().int(), answers: z.record(z.string(), z.number().int().min(0).max(10)) })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb();
    const rows = rowsOf(await db.execute(sql`SELECT id, role, seed, status FROM acls_role_drills WHERE id = ${input.drillId} AND user_id = ${ctx.user.id} LIMIT 1`));
    if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Drill not found" });
    if (rows[0].status !== "open") throw new TRPCError({ code: "CONFLICT", message: "This drill was already submitted" });
    const questions = pickDrillQuestions(rows[0].role, Number(rows[0].seed));
    const result = scoreDrill(questions, input.answers);
    await db.execute(sql`UPDATE acls_role_drills SET status = 'done', correct = ${result.correct}, total = ${result.total}, passed = ${result.passed ? 1 : 0}, completed_at = NOW() WHERE id = ${input.drillId} AND status = 'open'`);
    return { ...result, questions: questions.map((qn, i) => ({ situation: qn.situation, options: [...qn.options], ...result.results[i] })) };
  }),

  /** Leader runs (qualifying passes) and which of the six roles the learner has passed. */
  myProgress: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb();
    const leader = rowsOf(await db.execute(sql`SELECT COUNT(*) AS n FROM ahaPracticeLabAttempts WHERE userId = ${ctx.user.id} AND programType = 'acls' AND trackId = 'adult_acls_world' AND score >= 70 AND criticalFailure = 0`));
    const drills = rowsOf(await db.execute(sql`SELECT role, MAX(passed) AS passed, MAX(correct) AS best, COUNT(*) AS tries FROM acls_role_drills WHERE user_id = ${ctx.user.id} AND status = 'done' GROUP BY role`));
    const byRole = new Map(drills.map((d) => [String(d.role), d]));
    const roles = ACLS_DRILL_ROLES.map((r) => ({ role: r, ...ACLS_ROLE_INFO[r], passed: !!byRole.get(r)?.passed, best: Number(byRole.get(r)?.best ?? 0), tries: Number(byRole.get(r)?.tries ?? 0) }));
    return { leaderRuns: Number(leader[0]?.n ?? 0), leaderRequired: ACLS_LEADER_RUNS_REQUIRED, roles, rolesPassed: roles.filter((r) => r.passed).length, rolesRequired: ACLS_DRILL_ROLES.length };
  }),

  /** Owner view: everyone on the ACLS path, how far they are, and who has gone quiet. */
  adminOverview: adminProcedure.query(async () => {
    const db = await requireDb();
    const rows = rowsOf(await db.execute(sql`
      SELECT u.id, u.name, u.email,
        (SELECT COUNT(*) FROM ahaPracticeLabAttempts a WHERE a.userId = u.id AND a.programType = 'acls' AND a.trackId = 'adult_acls_world' AND a.score >= 70 AND a.criticalFailure = 0) AS leader_runs,
        (SELECT COUNT(*) FROM ahaPracticeLabAttempts a WHERE a.userId = u.id AND a.programType = 'acls' AND a.trackId = 'adult_acls_world') AS total_runs,
        (SELECT COUNT(DISTINCT d.role) FROM acls_role_drills d WHERE d.user_id = u.id AND d.status = 'done' AND d.passed = 1) AS roles_passed,
        GREATEST(COALESCE((SELECT MAX(a.createdAt) FROM ahaPracticeLabAttempts a WHERE a.userId = u.id AND a.programType = 'acls'), '1970-01-01'), COALESCE((SELECT MAX(d.completed_at) FROM acls_role_drills d WHERE d.user_id = u.id), '1970-01-01')) AS last_activity
      FROM users u
      WHERE u.role <> 'admin' AND (
        EXISTS (SELECT 1 FROM enrollments e WHERE e.userId = u.id AND e.programType = 'acls')
        OR EXISTS (SELECT 1 FROM acls_role_drills d WHERE d.user_id = u.id))
      ORDER BY last_activity DESC LIMIT 500`));
    const now = Date.now();
    const learners = rows.map((r) => {
      const last = new Date(r.last_activity); const never = last.getFullYear() < 1980;
      const leaderRuns = Number(r.leader_runs); const rolesPassed = Number(r.roles_passed);
      const done = leaderRuns >= ACLS_LEADER_RUNS_REQUIRED && rolesPassed >= ACLS_DRILL_ROLES.length;
      const idleDays = never ? null : Math.floor((now - last.getTime()) / 86_400_000);
      const status = done ? "complete" : never ? "not_started" : (idleDays ?? 0) >= 7 ? "stuck" : "active";
      return { userId: Number(r.id), name: r.name as string | null, email: r.email as string | null, leaderRuns, totalRuns: Number(r.total_runs), rolesPassed, idleDays, status };
    });
    const count = (s: string) => learners.filter((l) => l.status === s).length;
    return { learners, summary: { total: learners.length, complete: count("complete"), active: count("active"), stuck: count("stuck"), notStarted: count("not_started") }, leaderRequired: ACLS_LEADER_RUNS_REQUIRED, rolesRequired: ACLS_DRILL_ROLES.length };
  }),
});
