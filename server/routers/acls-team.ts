import { z } from "zod";
import { codeReadyLockedMessage, codeReadyOpened } from "../lib/code-ready-access";
import { sql } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { assertTrainingWorkspaceOrAdmin } from "../lib/training-workspace-guard";
import { ADULT_ACLS_SCENARIOS, type AdultAclsScenarioId } from "@shared/adult-acls-simulation-world";
import { TEAM_ROOM_CODE_ALPHABET, TEAM_ROOM_MIN_PLAYERS, TEAM_ROOM_ROLES, nextWorkStep, requiredAt, teamMemberScores, teamQuestionsFor, teamRoleInfo, teamRoomPlan, teamRoomScenarios, type TeamRoomRole } from "@shared/acls-team-room";
import { TEAM_LEADER_ROLE } from "@shared/acls-team-leader";

const rowsOf = (r: unknown) => ((r as unknown) as any[][])[0] as any[];
async function requireDb() { const db = await getDb(); if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" }); return db; }
const affected = (r: unknown) => Number(((r as unknown) as any[])[0]?.affectedRows ?? 0);
const ROOM_LIFETIME_HOURS = 12;
const role = z.enum(TEAM_ROOM_ROLES);
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,8}$/);
const newCode = () => Array.from({ length: 6 }, () => TEAM_ROOM_CODE_ALPHABET[randomInt(TEAM_ROOM_CODE_ALPHABET.length)]).join("");
const firstName = (n: unknown) => String(n ?? "Teammate").trim().split(/\s+/)[0] || "Teammate";

async function loadRoom(db: any, c: string) {
  const r = rowsOf(await db.execute(sql`SELECT id, code, scenario_id, seed, host_id, status, step, TIMESTAMPDIFF(HOUR, created_at, NOW()) AS age_hours FROM acls_team_rooms WHERE code = ${c} LIMIT 1`));
  if (!r.length) throw new TRPCError({ code: "NOT_FOUND", message: "No room with that code" });
  return { id: Number(r[0].id), code: String(r[0].code), scenarioId: String(r[0].scenario_id) as AdultAclsScenarioId, seed: Number(r[0].seed), hostId: Number(r[0].host_id), status: String(r[0].status) as "lobby" | "running" | "done", step: Number(r[0].step), ageHours: Number(r[0].age_hours ?? 0) };
}
async function loadMembers(db: any, roomId: number) {
  const m = rowsOf(await db.execute(sql`SELECT m.user_id, m.role, u.name FROM acls_team_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ${roomId} ORDER BY m.id`));
  return m.map((x) => ({ userId: Number(x.user_id), role: String(x.role) as TeamRoomRole, name: firstName(x.name) }));
}

/** Moves a running room to the next step that needs a human, or finishes it and records role clearances. */
async function advance(db: any, room: Awaited<ReturnType<typeof loadRoom>>, members: Awaited<ReturnType<typeof loadMembers>>, from: number) {
  const plan = teamRoomPlan(room.scenarioId);
  const next = nextWorkStep(plan, from + 1, members.map((m) => m.role));
  if (next < plan.length) { await db.execute(sql`UPDATE acls_team_rooms SET step = ${next} WHERE id = ${room.id} AND status = 'running' AND step = ${from}`); return; }
  const done = affected(await db.execute(sql`UPDATE acls_team_rooms SET status = 'done', step = ${plan.length}, finished_at = NOW() WHERE id = ${room.id} AND status = 'running'`));
  if (done !== 1) return;
  const answers = rowsOf(await db.execute(sql`SELECT user_id, step, correct FROM acls_team_answers WHERE room_id = ${room.id}`)).map((a) => ({ userId: Number(a.user_id), step: Number(a.step), correct: !!Number(a.correct) }));
  for (const s of teamMemberScores(room.scenarioId, room.seed, members, answers)) {
    if (!s.passed || s.role === TEAM_LEADER_ROLE) continue; // the leader role has no solo role drill to clear
    // A passed team run clears the role for Phase 2, exactly like a passed solo live run.
    try { await db.execute(sql`INSERT INTO acls_role_drills (user_id, role, seed, status, correct, total, passed, completed_at) VALUES (${s.userId}, ${s.role}, ${room.seed}, 'done', ${s.correct}, ${s.total}, 1, NOW())`); } catch { /* best effort */ }
  }
}

export const aclsTeamRouter = router({
  catalog: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    return { minPlayers: TEAM_ROOM_MIN_PLAYERS, roles: TEAM_ROOM_ROLES.map((r) => ({ role: r, ...teamRoleInfo(r) })), scenarios: teamRoomScenarios().map((id) => ({ id, title: ADULT_ACLS_SCENARIOS.find((x) => x.id === id)!.title })) };
  }),

  create: protectedProcedure.input(z.object({ scenarioId: z.string(), role })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    if (!teamRoomScenarios().includes(input.scenarioId as AdultAclsScenarioId)) throw new TRPCError({ code: "BAD_REQUEST", message: "That case is not available for team play" });
    const db = await requireDb();
    const recent = rowsOf(await db.execute(sql`SELECT COUNT(*) AS n FROM acls_team_rooms WHERE host_id = ${ctx.user.id} AND created_at > (NOW() - INTERVAL 1 HOUR)`));
    if (Number(recent[0]?.n ?? 0) >= 10) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "You have opened many rooms this hour. Reuse one of them." });
    for (let attempt = 0; attempt < 5; attempt++) {
      const c = newCode();
      try {
        const res = (await db.execute(sql`INSERT INTO acls_team_rooms (code, scenario_id, seed, host_id) VALUES (${c}, ${input.scenarioId}, ${randomInt(1, 2_000_000_000)}, ${ctx.user.id})`) as unknown as any[])[0];
        await db.execute(sql`INSERT INTO acls_team_members (room_id, user_id, role) VALUES (${Number(res.insertId)}, ${ctx.user.id}, ${input.role})`);
        return { code: c };
      } catch (e) { if (attempt === 4) throw e; }
    }
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Could not create a room" });
  }),

  join: protectedProcedure.input(z.object({ code, role })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb(); const room = await loadRoom(db, input.code); const members = await loadMembers(db, room.id);
    if (members.some((m) => m.userId === ctx.user.id)) return { code: room.code, rejoined: true as const };
    // A room opened for a Code Ready team is private to that team, even if the code is forwarded.
    let teamRoom: any[] = [];
    try { teamRoom = rowsOf(await db.execute(sql`SELECT teamId FROM codeReadyTeamSessions WHERE roomCode = ${room.code} LIMIT 1`)); }
    catch { /* Code Ready tables not created yet (migration 0226): plain rooms keep working */ }
    if (teamRoom.length) {
      const mine = rowsOf(await db.execute(sql`SELECT 1 AS ok FROM codeReadyTeamMembers WHERE teamId = ${Number(teamRoom[0].teamId)} AND userId = ${ctx.user.id} AND status = 'active' LIMIT 1`));
      if (!mine.length) throw new TRPCError({ code: "FORBIDDEN", message: "This room is for a Code Ready team you are not in." });
      if (ctx.user.role !== "admin") {
        const opened = await codeReadyOpened(db, ctx.user.id);
        if (!opened.features.includes("acls_team_simulations")) throw new TRPCError({ code: "FORBIDDEN", message: codeReadyLockedMessage(opened.paidKes) });
      }
    }
    if (room.status !== "lobby") throw new TRPCError({ code: "CONFLICT", message: "This code has already started. Ask the host for a new room." });
    if (room.ageHours >= ROOM_LIFETIME_HOURS) throw new TRPCError({ code: "CONFLICT", message: "This room has expired. Ask the host for a new code." });
    if (members.some((m) => m.role === input.role)) throw new TRPCError({ code: "CONFLICT", message: "Someone already took that role. Pick another." });
    try { await db.execute(sql`INSERT INTO acls_team_members (room_id, user_id, role) VALUES (${room.id}, ${ctx.user.id}, ${input.role})`); }
    catch { throw new TRPCError({ code: "CONFLICT", message: "Someone just took that role. Pick another." }); }
    return { code: room.code, rejoined: false as const };
  }),

  /** Poll this every couple of seconds. Contains no answer keys. */
  state: protectedProcedure.input(z.object({ code })).query(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb(); const room = await loadRoom(db, input.code); const members = await loadMembers(db, room.id);
    const me = members.find((m) => m.userId === ctx.user.id);
    if (!me) throw new TRPCError({ code: "FORBIDDEN", message: "You are not in this room" });
    const plan = teamRoomPlan(room.scenarioId);
    const held = members.map((m) => m.role);
    const answers = rowsOf(await db.execute(sql`SELECT user_id, step, correct FROM acls_team_answers WHERE room_id = ${room.id}`)).map((a) => ({ userId: Number(a.user_id), step: Number(a.step), correct: !!Number(a.correct) }));
    const running = room.status === "running";
    const required = running ? requiredAt(plan, room.step, held) : [];
    const answeredNow = new Set(answers.filter((a) => a.step === room.step).map((a) => a.userId));
    // With a human leader, the order is hidden until the leader has chosen it, so nobody can read the answer off the screen.
    const leaderMember = members.find((m) => m.role === TEAM_LEADER_ROLE);
    const orderPending = running && required.includes(TEAM_LEADER_ROLE) && !!leaderMember && !answeredNow.has(leaderMember.userId);
    const myQuestion = running && required.includes(me.role) && !answeredNow.has(me.userId) && (me.role === TEAM_LEADER_ROLE || !orderPending)
      ? (() => { const q = teamQuestionsFor(me.role, room.scenarioId, room.seed).find((x) => x.step === room.step); return q ? { itemId: q.itemId, prompt: q.prompt, options: q.options } : null; })() : null;
    const done = room.status === "done";
    return {
      code: room.code, status: room.status, scenarioId: room.scenarioId, scenarioTitle: ADULT_ACLS_SCENARIOS.find((x) => x.id === room.scenarioId)!.title,
      isHost: room.hostId === ctx.user.id, myRole: me.role, minPlayers: TEAM_ROOM_MIN_PLAYERS,
      step: room.step, totalSteps: plan.length, leaderLine: running && !orderPending ? plan[room.step]?.leaderLine ?? null : null, orderPending,
      appliedCommands: plan.slice(0, Math.min(room.step, plan.length)).map((s) => s.command),
      members: members.map((m) => ({ role: m.role, roleTitle: teamRoleInfo(m.role).title, name: m.name, you: m.userId === ctx.user.id, needed: required.includes(m.role), answered: answeredNow.has(m.userId) })),
      standIn: TEAM_ROOM_ROLES.filter((r) => !held.includes(r)).map((r) => teamRoleInfo(r).title),
      myQuestion, myAnswered: answeredNow.has(me.userId),
      previous: (() => { const before = answers.filter((a) => a.step < room.step); if (!before.length) return []; const last = Math.max(...before.map((a) => a.step)); return before.filter((a) => a.step === last).map((a) => ({ roleTitle: teamRoleInfo(members.find((m) => m.userId === a.userId)!.role).title, correct: a.correct })); })(),
      results: done ? teamMemberScores(room.scenarioId, room.seed, members, answers).map((s) => ({ ...s, name: members.find((m) => m.userId === s.userId)!.name, roleTitle: teamRoleInfo(s.role).title })) : null,
    };
  }),

  start: protectedProcedure.input(z.object({ code })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb(); const room = await loadRoom(db, input.code); const members = await loadMembers(db, room.id);
    if (room.hostId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Only the host can start" });
    if (room.status !== "lobby") throw new TRPCError({ code: "CONFLICT", message: "Already started" });
    if (room.ageHours >= ROOM_LIFETIME_HOURS) throw new TRPCError({ code: "CONFLICT", message: "This room has expired. Create a new one." });
    if (members.length < TEAM_ROOM_MIN_PLAYERS) throw new TRPCError({ code: "BAD_REQUEST", message: `Wait for at least ${TEAM_ROOM_MIN_PLAYERS} people` });
    const plan = teamRoomPlan(room.scenarioId); const first = nextWorkStep(plan, 0, members.map((m) => m.role));
    if (first >= plan.length) throw new TRPCError({ code: "BAD_REQUEST", message: "None of the chosen roles has a part in this case. Pick other roles." });
    await db.execute(sql`UPDATE acls_team_rooms SET status = 'running', step = ${first} WHERE id = ${room.id} AND status = 'lobby'`);
    return { success: true as const };
  }),

  answer: protectedProcedure.input(z.object({ code, step: z.number().int().min(0).max(60), choice: z.number().int().min(0).max(10) })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb(); const room = await loadRoom(db, input.code); const members = await loadMembers(db, room.id);
    const me = members.find((m) => m.userId === ctx.user.id);
    if (!me) throw new TRPCError({ code: "FORBIDDEN", message: "You are not in this room" });
    if (room.status !== "running" || input.step !== room.step) throw new TRPCError({ code: "CONFLICT", message: "The team has moved on" });
    const plan = teamRoomPlan(room.scenarioId);
    if (!requiredAt(plan, room.step, members.map((m) => m.role)).includes(me.role)) throw new TRPCError({ code: "BAD_REQUEST", message: "This order is not yours" });
    const q = teamQuestionsFor(me.role, room.scenarioId, room.seed).find((x) => x.step === room.step);
    if (!q) throw new TRPCError({ code: "BAD_REQUEST", message: "No question here" });
    const correct = input.choice === q.correct;
    try { await db.execute(sql`INSERT INTO acls_team_answers (room_id, step, user_id, choice, correct) VALUES (${room.id}, ${room.step}, ${ctx.user.id}, ${input.choice}, ${correct ? 1 : 0})`); }
    catch { throw new TRPCError({ code: "CONFLICT", message: "Already answered" }); }
    try { await db.execute(sql`INSERT INTO acls_item_responses (user_id, item_id, correct) VALUES (${ctx.user.id}, ${q.itemId}, ${correct ? 1 : 0})`); } catch { /* analytics only */ }
    const have = new Set(rowsOf(await db.execute(sql`SELECT user_id FROM acls_team_answers WHERE room_id = ${room.id} AND step = ${room.step}`)).map((a) => Number(a.user_id)));
    const needed = members.filter((m) => requiredAt(plan, room.step, members.map((x) => x.role)).includes(m.role));
    if (needed.every((m) => have.has(m.userId))) await advance(db, room, members, room.step);
    return { correct, answer: q.correct, why: q.why };
  }),

  /** Host only: move past a step when someone has gone quiet. Their missing answer counts as not done. */
  skip: protectedProcedure.input(z.object({ code })).mutation(async ({ ctx, input }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await requireDb(); const room = await loadRoom(db, input.code); const members = await loadMembers(db, room.id);
    if (room.hostId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Only the host can do this" });
    if (room.status !== "running") throw new TRPCError({ code: "CONFLICT", message: "Not running" });
    await advance(db, room, members, room.step);
    return { success: true as const };
  }),
});
