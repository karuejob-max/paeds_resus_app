import { z } from "zod";
import { sql } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { integritySignals, type AttemptRow } from "@shared/acls-integrity";
import { buildTeamBoard, MIN_TEAM_SIZE } from "@shared/acls-team-board";
import { analyseItems } from "@shared/acls-item-analysis";
import { describeRun, summariseStuckPoints } from "@shared/acls-stuck-points";
import { summariseCapstoneStruggles } from "@shared/capstone-struggles";
import { TRPCError } from "@trpc/server";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { assertTrainingWorkspaceOrAdmin } from "../lib/training-workspace-guard";
import { ADULT_ACLS_SCENARIOS, type AdultAclsScenarioId } from "@shared/adult-acls-simulation-world";
import { buildRoleRun, roleRunQuestions, roleRunScenarios, scoreRoleRun } from "@shared/acls-role-runs";
import { ACLS_DRILL_ROLES, ACLS_ROLE_INFO, pickDrillQuestions, scoreDrill } from "@shared/acls-role-drills";

const role = z.enum(ACLS_DRILL_ROLES);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}
const rowsOf = (r: unknown) => ((r as unknown) as any[][])[0] as any[];
const affected = (r: unknown) => Number(((r as unknown) as any[])[0]?.affectedRows ?? 0);

/** Best-effort response log for item analysis. Never blocks the learner. */
async function logItems(db: Awaited<ReturnType<typeof requireDb>>, userId: number, items: Array<{ itemId: string; correct: boolean }>) {
  if (!items.length) return;
  try { for (const it of items) await db.execute(sql`INSERT INTO acls_item_responses (user_id, item_id, correct) VALUES (${userId}, ${it.itemId}, ${it.correct ? 1 : 0})`); } catch { /* analytics only */ }
}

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
    const saved = affected(await db.execute(sql`UPDATE acls_role_drills SET status = 'done', correct = ${result.correct}, total = ${result.total}, passed = ${result.passed ? 1 : 0}, completed_at = NOW() WHERE id = ${input.drillId} AND status = 'open'`));
    if (saved !== 1) throw new TRPCError({ code: "CONFLICT", message: "This drill was already submitted" });
    await logItems(db, ctx.user.id, result.results.map((r) => ({ itemId: `drill:${r.id}`, correct: r.correct })));
    return { ...result, questions: questions.map((qn, i) => ({ situation: qn.situation, options: [...qn.options], ...result.results[i] })) };
  }),

  /** Roles and the cases each can play live. */
  roleRunCatalog: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    return ACLS_DRILL_ROLES.map((r) => ({ role: r, ...ACLS_ROLE_INFO[r], scenarios: roleRunScenarios(r).map((id) => ({ id, title: ADULT_ACLS_SCENARIOS.find((x) => x.id === id)!.title })) }));
  }),

  /** Start (or resume) a live role run. The leader script is public; the answer key is not. */
  startRoleRun: protectedProcedure.input(z.object({ role, scenarioId: z.string() })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    if (!roleRunScenarios(input.role).includes(input.scenarioId as AdultAclsScenarioId)) throw new TRPCError({ code: "BAD_REQUEST", message: "That role cannot play this case" });
    const db = await requireDb();
    const open = rowsOf(await db.execute(sql`SELECT id, seed, answers_json FROM acls_role_runs WHERE user_id = ${ctx.user.id} AND role = ${input.role} AND scenario_id = ${input.scenarioId} AND status = 'open' ORDER BY id DESC LIMIT 1`));
    let runId: number, seed: number, answered: Record<string, number> = {};
    if (open.length) { runId = Number(open[0].id); seed = Number(open[0].seed); try { answered = JSON.parse(open[0].answers_json ?? "{}"); } catch { answered = {}; } }
    else {
      seed = randomInt(1, 2_000_000_000);
      const res = (await db.execute(sql`INSERT INTO acls_role_runs (user_id, role, scenario_id, seed) VALUES (${ctx.user.id}, ${input.role}, ${input.scenarioId}, ${seed})`) as unknown as any[])[0];
      runId = Number(res.insertId);
    }
    const steps = buildRoleRun(input.role, input.scenarioId as AdultAclsScenarioId).map((s) => ({ index: s.index, command: s.command, leaderLine: s.leaderLine, hasQuestion: !!s.call }));
    const questions = roleRunQuestions(input.role, input.scenarioId as AdultAclsScenarioId, seed).map(({ step, itemId, prompt, options }) => ({ step, itemId, prompt, options }));
    return { runId, role: input.role, info: ACLS_ROLE_INFO[input.role], scenarioId: input.scenarioId, steps, questions, answeredSteps: Object.keys(answered).map(Number) };
  }),

  /** Answer one step and get instant feedback. A step can be answered once. */
  answerRoleStep: protectedProcedure.input(z.object({ runId: z.number().int(), step: z.number().int().min(0).max(40), choice: z.number().int().min(0).max(10) })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb();
    const rows = rowsOf(await db.execute(sql`SELECT role, scenario_id, seed, status, answers_json FROM acls_role_runs WHERE id = ${input.runId} AND user_id = ${ctx.user.id} LIMIT 1`));
    if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Run not found" });
    if (rows[0].status !== "open") throw new TRPCError({ code: "CONFLICT", message: "This run is finished" });
    const qs = roleRunQuestions(rows[0].role, rows[0].scenario_id, Number(rows[0].seed));
    const q = qs.find((x) => x.step === input.step);
    if (!q) throw new TRPCError({ code: "BAD_REQUEST", message: "No question at this step" });
    let answers: Record<string, number> = {}; try { answers = JSON.parse(rows[0].answers_json ?? "{}"); } catch { answers = {}; }
    if (answers[String(input.step)] !== undefined) throw new TRPCError({ code: "CONFLICT", message: "Step already answered" });
    answers[String(input.step)] = input.choice;
    // Optimistic concurrency: only write if nobody changed the answers since we read them, so two quick taps cannot lose or double-count an answer.
    const wrote = affected(await db.execute(sql`UPDATE acls_role_runs SET answers_json = ${JSON.stringify(answers)} WHERE id = ${input.runId} AND status = 'open' AND answers_json <=> ${rows[0].answers_json ?? null}`));
    if (wrote !== 1) throw new TRPCError({ code: "CONFLICT", message: "That answer was already recorded. Reload to continue." });
    await logItems(db, ctx.user.id, [{ itemId: q.itemId, correct: input.choice === q.correct }]);
    return { correct: input.choice === q.correct, answer: q.correct, why: q.why };
  }),

  finishRoleRun: protectedProcedure.input(z.object({ runId: z.number().int() })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb();
    const rows = rowsOf(await db.execute(sql`SELECT role, scenario_id, seed, status, answers_json FROM acls_role_runs WHERE id = ${input.runId} AND user_id = ${ctx.user.id} LIMIT 1`));
    if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Run not found" });
    if (rows[0].status !== "open") throw new TRPCError({ code: "CONFLICT", message: "This run is finished" });
    const qs = roleRunQuestions(rows[0].role, rows[0].scenario_id, Number(rows[0].seed));
    let answers: Record<string, number> = {}; try { answers = JSON.parse(rows[0].answers_json ?? "{}"); } catch { answers = {}; }
    if (qs.some((q) => answers[String(q.step)] === undefined)) throw new TRPCError({ code: "BAD_REQUEST", message: "Answer every call before finishing" });
    const result = scoreRoleRun(qs, answers);
    const closed = affected(await db.execute(sql`UPDATE acls_role_runs SET status = 'done', correct = ${result.correct}, total = ${result.total}, passed = ${result.passed ? 1 : 0}, completed_at = NOW() WHERE id = ${input.runId} AND status = 'open'`));
    if (closed !== 1) throw new TRPCError({ code: "CONFLICT", message: "This run is finished" });
    // A passed live run clears the role for Phase 2, exactly like a passed drill.
    if (result.passed) await db.execute(sql`INSERT INTO acls_role_drills (user_id, role, seed, status, correct, total, passed, completed_at) VALUES (${ctx.user.id}, ${rows[0].role}, ${Number(rows[0].seed)}, 'done', ${result.correct}, ${result.total}, 1, NOW())`);
    return { correct: result.correct, total: result.total, passed: result.passed };
  }),

  /** Anonymous team progress for the learner's institution. Never exposes individual names or scores. */
  myTeamBoard: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb();
    const inst = rowsOf(await db.execute(sql`SELECT m.institutionalAccountId AS id, a.companyName AS name FROM institutionMemberships m JOIN institutionalAccounts a ON a.id = m.institutionalAccountId WHERE m.userId = ${ctx.user.id} AND m.membershipStatus = 'active' ORDER BY m.id LIMIT 1`));
    if (!inst.length) return { status: "no_team" as const };
    const instId = Number(inst[0].id);
    const members = rowsOf(await db.execute(sql`SELECT DISTINCT userId FROM institutionMemberships WHERE institutionalAccountId = ${instId} AND membershipStatus = 'active' AND userId IS NOT NULL`)).map((r) => Number(r.userId));
    if (members.length < MIN_TEAM_SIZE) return { status: "too_small" as const, name: String(inst[0].name), minimum: MIN_TEAM_SIZE };
    const runs = rowsOf(await db.execute(sql`SELECT userId, scenarioId, score, criticalFailure, UNIX_TIMESTAMP(createdAt) AS t FROM ahaPracticeLabAttempts WHERE programType = 'acls' AND trackId = 'adult_acls_world' AND createdAt > (NOW() - INTERVAL 120 DAY) AND userId IN (${sql.join(members.map((m) => sql`${m}`), sql`, `)})`));
    const board = buildTeamBoard(members, runs.map((r) => ({ userId: Number(r.userId), scenarioId: String(r.scenarioId), score: Number(r.score ?? 0), criticalFailures: Number(r.criticalFailure ?? 0), createdAtMs: Number(r.t) * 1000 })), Date.now());
    return { status: "ok" as const, name: String(inst[0].name), board: board! };
  }),

  /** Leader runs (qualifying passes) and which of the six roles the learner has passed. */
  myProgress: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb();
    const leader = rowsOf(await db.execute(sql`SELECT COUNT(DISTINCT scenarioId) AS n FROM ahaPracticeLabAttempts WHERE userId = ${ctx.user.id} AND programType = 'acls' AND trackId = 'adult_acls_world' AND score >= 70 AND criticalFailure = 0`));
    const drills = rowsOf(await db.execute(sql`SELECT role, MAX(passed) AS passed, MAX(correct) AS best, COUNT(*) AS tries FROM acls_role_drills WHERE user_id = ${ctx.user.id} AND status = 'done' GROUP BY role`));
    const byRole = new Map(drills.map((d) => [String(d.role), d]));
    const roles = ACLS_DRILL_ROLES.map((r) => ({ role: r, ...ACLS_ROLE_INFO[r], passed: !!byRole.get(r)?.passed, best: Number(byRole.get(r)?.best ?? 0), tries: Number(byRole.get(r)?.tries ?? 0) }));
    return { leaderRuns: Number(leader[0]?.n ?? 0), leaderRequired: ADULT_ACLS_SCENARIOS.length, roles, rolesPassed: roles.filter((r) => r.passed).length, rolesRequired: ACLS_DRILL_ROLES.length };
  }),

  /** Owner view: everyone on the ACLS path, how far they are, and who has gone quiet. */
  /** Item analysis and scenario outcomes: validity evidence for the reviewer. Owner only. */
  adminItemAnalysis: adminProcedure.query(async () => {
    const db = await requireDb();
    const items = rowsOf(await db.execute(sql`SELECT item_id, COUNT(*) AS attempts, SUM(correct) AS correct FROM acls_item_responses GROUP BY item_id`));
    const scen = rowsOf(await db.execute(sql`SELECT scenarioId, COUNT(*) AS runs, COUNT(DISTINCT userId) AS learners, AVG(score) AS mean_score, SUM(CASE WHEN score >= 70 AND criticalFailure = 0 THEN 1 ELSE 0 END) AS passes, SUM(CASE WHEN criticalFailure = 1 THEN 1 ELSE 0 END) AS critical FROM ahaPracticeLabAttempts WHERE programType = 'acls' AND trackId = 'adult_acls_world' GROUP BY scenarioId`));
    return {
      items: analyseItems(items.map((r) => ({ itemId: String(r.item_id), attempts: Number(r.attempts), correct: Number(r.correct) }))),
      scenarios: scen.map((r) => ({ scenarioId: String(r.scenarioId), runs: Number(r.runs), learners: Number(r.learners), meanScore: Math.round(Number(r.mean_score ?? 0)), passRate: Number(r.runs) ? Math.round((Number(r.passes) / Number(r.runs)) * 100) : 0, criticalRate: Number(r.runs) ? Math.round((Number(r.critical) / Number(r.runs)) * 100) : 0 })).sort((a, b) => a.passRate - b.passRate),
    };
  }),

  /** Where learners get stuck: the moments that repeat across failed runs, per scenario. Owner only. */
  adminStuckPoints: adminProcedure.query(async () => {
    const db = await requireDb();
    const rows = rowsOf(await db.execute(sql`SELECT programType, scenarioId, passed, criticalFailure, eventLog FROM ahaPracticeLabAttempts WHERE programType IN ('acls','pals','bls','nrp','heartsaver') AND createdAt >= DATE_SUB(NOW(), INTERVAL 120 DAY) ORDER BY id DESC LIMIT 3000`));
    const attempts = rows.map((r) => { let log: unknown = r.eventLog; if (typeof log === "string") { try { log = JSON.parse(log); } catch { log = null; } } return { scenarioId: `${String(r.programType).toUpperCase()} · ${String(r.scenarioId)}`, passed: Number(r.passed) === 1 && Number(r.criticalFailure) === 0, eventLog: log }; });
    return { attempts: attempts.length, scenarios: summariseStuckPoints(attempts) };
  }),

  /** Capstone simulations: per programme and phase, the fail rate and the steps most often missed or misordered. Owner only. */
  adminCapstoneStruggles: adminProcedure.query(async () => {
    const db = await requireDb();
    let rows: any[] = [];
    try {
      rows = rowsOf(await db.execute(sql`SELECT program_type, phase, passed, missing_critical_json, misplaced_json FROM capstone_step_attempts WHERE created_at >= DATE_SUB(NOW(), INTERVAL 120 DAY) ORDER BY id DESC LIMIT 5000`));
    } catch { /* table is created at startup; an old database may not have it yet */ }
    const list = (v: unknown): string[] => { try { const a = typeof v === "string" ? JSON.parse(v) : v; return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };
    const attempts = rows.map((r) => ({ programType: String(r.program_type), phase: String(r.phase), passed: Number(r.passed) === 1, missingCritical: list(r.missing_critical_json), misplaced: list(r.misplaced_json) }));
    return { attempts: attempts.length, phases: summariseCapstoneStruggles(attempts) };
  }),

  /** What recent learners actually pressed, run by run, so a problem can be narrowed to the exact moment. Owner only. */
  adminRecentRuns: adminProcedure.input(z.object({ scenario: z.string().max(120).optional(), onlyFailed: z.boolean().optional() }).optional()).query(async ({ input }) => {
    const db = await requireDb();
    const rows = rowsOf(await db.execute(sql`SELECT a.id, a.userId, a.programType, a.scenarioId, a.score, a.passed, a.criticalFailure, a.createdAt, a.eventLog, u.name, u.email FROM ahaPracticeLabAttempts a LEFT JOIN users u ON u.id = a.userId WHERE a.programType IN ('acls','pals','bls','nrp','heartsaver') AND a.createdAt >= DATE_SUB(NOW(), INTERVAL 60 DAY) ORDER BY a.id DESC LIMIT 400`));
    const runs = rows.map((r) => { let log: unknown = r.eventLog; if (typeof log === "string") { try { log = JSON.parse(log); } catch { log = null; } } return { id: Number(r.id), who: (r.name as string | null) ?? (r.email as string | null) ?? `User ${r.userId}`, scenario: `${String(r.programType).toUpperCase()} · ${String(r.scenarioId)}`, score: r.score === null || r.score === undefined ? null : Number(r.score), passed: Number(r.passed) === 1 && Number(r.criticalFailure) === 0, critical: Number(r.criticalFailure) === 1, at: new Date(r.createdAt).toISOString(), steps: describeRun(log) }; })
      .filter((r) => (!input?.scenario || r.scenario === input.scenario) && (!input?.onlyFailed || !r.passed)).slice(0, 40);
    return { runs };
  }),

  /** Fair-play signals from the last 60 days. A prompt for a human look, never an automatic penalty. */
  adminIntegrity: adminProcedure.query(async () => {
    const db = await requireDb();
    const d = rowsOf(await db.execute(sql`SELECT user_id, role, total, passed, UNIX_TIMESTAMP(created_at) AS s, UNIX_TIMESTAMP(completed_at) AS c FROM acls_role_drills WHERE status = 'done' AND completed_at IS NOT NULL AND completed_at > (NOW() - INTERVAL 60 DAY)`));
    const r = rowsOf(await db.execute(sql`SELECT user_id, role, total, passed, UNIX_TIMESTAMP(created_at) AS s, UNIX_TIMESTAMP(completed_at) AS c FROM acls_role_runs WHERE status = 'done' AND completed_at IS NOT NULL AND completed_at > (NOW() - INTERVAL 60 DAY)`));
    const toRow = (kind: AttemptRow["kind"]) => (x: any): AttemptRow => ({ userId: Number(x.user_id), kind, role: String(x.role), total: Number(x.total ?? 0), passed: !!Number(x.passed), startedAt: Number(x.s) * 1000, completedAt: Number(x.c) * 1000 });
    const signals = integritySignals([...d.map(toRow("drill")), ...r.map(toRow("role_run"))]).slice(0, 100);
    const ids = [...new Set(signals.map((x) => x.userId))];
    const names = ids.length ? rowsOf(await db.execute(sql`SELECT id, name, email FROM users WHERE id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`)) : [];
    const who = new Map(names.map((n) => [Number(n.id), { name: (n.name as string | null) ?? "(no name)", email: n.email as string | null }]));
    return { signals: signals.map((x) => ({ ...x, ...(who.get(x.userId) ?? { name: "(unknown)", email: null }) })) };
  }),

  adminOverview: adminProcedure.query(async () => {
    const db = await requireDb();
    const rows = rowsOf(await db.execute(sql`
      SELECT u.id, u.name, u.email,
        (SELECT COUNT(DISTINCT a.scenarioId) FROM ahaPracticeLabAttempts a WHERE a.userId = u.id AND a.programType = 'acls' AND a.trackId = 'adult_acls_world' AND a.score >= 70 AND a.criticalFailure = 0) AS leader_runs,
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
      const done = leaderRuns >= ADULT_ACLS_SCENARIOS.length && rolesPassed >= ACLS_DRILL_ROLES.length;
      const idleDays = never ? null : Math.floor((now - last.getTime()) / 86_400_000);
      const status = done ? "complete" : never ? "not_started" : (idleDays ?? 0) >= 7 ? "stuck" : "active";
      return { userId: Number(r.id), name: r.name as string | null, email: r.email as string | null, leaderRuns, totalRuns: Number(r.total_runs), rolesPassed, idleDays, status };
    });
    const count = (s: string) => learners.filter((l) => l.status === s).length;
    return { learners, summary: { total: learners.length, complete: count("complete"), active: count("active"), stuck: count("stuck"), notStarted: count("not_started") }, leaderRequired: ADULT_ACLS_SCENARIOS.length, rolesRequired: ACLS_DRILL_ROLES.length };
  }),
});
