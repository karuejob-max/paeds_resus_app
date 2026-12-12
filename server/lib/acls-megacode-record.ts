import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gte } from "drizzle-orm";
import { ahaPracticeLabAttempts, simulationWorldSessions } from "../../drizzle/schema";
import { ENV } from "../_core/env";
import { buildMegacode, isMegacodeSequence, megacodeVerdict, MEGACODE_VERSION, type MegacodeResult, type MegacodeVerdict } from "../../shared/acls-megacode";
import { reconcilePhase2Completion } from "./phase2-completion";

/**
 * A saved ACLS megacode (owner instruction 2026-12-12): three server-scored ACLS runs played back to back in Standard
 * mode, in the order the server dealt them. The server deals the patients (a signed ticket), so a learner cannot pick
 * their favourite three; the result is one ahaPracticeLabAttempts row (trackId acls_megacode) that Phase 2 counts.
 */
export const MEGACODE_TRACK_ID = "acls_megacode";
/** A megacode has to be finished within this long of being dealt. */
export const MEGACODE_TICKET_TTL_MS = 6 * 60 * 60 * 1000;

const secret = () => ENV.cookieSecret || "paeds-resus-megacode-dev";
const sign = (payload: string) => createHmac("sha256", secret()).update(`megacode:${payload}`).digest("base64url").slice(0, 32);

export type MegacodeTicket = { seed: number; issuedAt: number; token: string; ids: string[] };

export function issueMegacodeTicket(userId: number, enrollmentId: number, now = Date.now(), seed = Math.floor(Math.random() * 2 ** 31)): MegacodeTicket {
  return { seed, issuedAt: now, token: sign(`${userId}.${enrollmentId}.${seed}.${now}`), ids: buildMegacode(seed) };
}

export function verifyMegacodeTicket(userId: number, enrollmentId: number, ticket: { seed: number; issuedAt: number; token: string }, now = Date.now()): boolean {
  if (!Number.isInteger(ticket.seed) || !Number.isInteger(ticket.issuedAt)) return false;
  if (ticket.issuedAt > now + 60_000 || now - ticket.issuedAt > MEGACODE_TICKET_TTL_MS) return false;
  const expected = Buffer.from(sign(`${userId}.${enrollmentId}.${ticket.seed}.${ticket.issuedAt}`));
  const given = Buffer.from(String(ticket.token ?? ""));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type MegacodeSessionRow = { id: number; scenarioId: string; status: string; startedAt: Date; completedAt: Date | null; mode: string | null };
export type MegacodeAttemptRow = { scenarioId: string; score: number; criticalFailure: boolean; createdAt: Date };

/**
 * Pure check of the three runs against the dealt sequence. Returns the per-patient results and the verdict, or the
 * reason the runs cannot be counted as this megacode.
 */
export function assembleMegacode(input: {
  ids: readonly string[];
  issuedAt: number;
  sessions: readonly MegacodeSessionRow[];
  /** The saved run for each session, in the same order (null when none was saved). */
  attempts: readonly (MegacodeAttemptRow | null)[];
}): { ok: true; results: MegacodeResult[]; verdict: MegacodeVerdict } | { ok: false; reason: string } {
  const { ids, sessions, attempts } = input;
  if (!isMegacodeSequence(ids)) return { ok: false, reason: "This megacode sequence is not valid." };
  if (sessions.length !== ids.length || new Set(sessions.map((s) => s.id)).size !== ids.length) return { ok: false, reason: "A megacode needs three different patients." };
  for (let i = 0; i < ids.length; i++) {
    const session = sessions[i];
    if (session.scenarioId !== ids[i]) return { ok: false, reason: `Patient ${i + 1} was not the patient dealt for this megacode.` };
    if (session.status !== "completed") return { ok: false, reason: `Patient ${i + 1} was not finished.` };
    if (session.mode !== "standard") return { ok: false, reason: `Patient ${i + 1} was not played without coaching.` };
    if (session.startedAt.getTime() < input.issuedAt) return { ok: false, reason: `Patient ${i + 1} was started before this megacode.` };
    if (i > 0 && session.startedAt.getTime() < sessions[i - 1].startedAt.getTime()) return { ok: false, reason: "The patients were not played in order." };
    if (!attempts[i]) return { ok: false, reason: `Patient ${i + 1} has no saved result.` };
  }
  const results = attempts.map((a, i) => ({ scenarioId: ids[i], score: Number(a!.score), criticalFailures: a!.criticalFailure ? 1 : 0 }));
  return { ok: true, results, verdict: megacodeVerdict(results, ids.length) };
}

/** Saves one megacode for the learner (idempotent per ticket) and re-checks their ACLS Phase 2. */
export async function saveAclsMegacode(db: any, input: { userId: number; enrollmentId: number; seed: number; issuedAt: number; token: string; sessionIds: number[] }) {
  const ids = buildMegacode(input.seed);
  // Idempotent: the same ticket returns the megacode it already saved.
  const existing = await db.select({ score: ahaPracticeLabAttempts.score, passed: ahaPracticeLabAttempts.passed, eventLog: ahaPracticeLabAttempts.eventLog })
    .from(ahaPracticeLabAttempts)
    .where(and(eq(ahaPracticeLabAttempts.userId, input.userId), eq(ahaPracticeLabAttempts.enrollmentId, input.enrollmentId), eq(ahaPracticeLabAttempts.trackId, MEGACODE_TRACK_ID), gte(ahaPracticeLabAttempts.createdAt, new Date(input.issuedAt))))
    .orderBy(desc(ahaPracticeLabAttempts.createdAt));
  const already = existing.find((row: any) => (row.eventLog as any)?.ticket === input.token);
  if (already) {
    const log = already.eventLog as any;
    return { ok: true as const, saved: false, results: log.results as MegacodeResult[], verdict: megacodeVerdict(log.results ?? [], ids.length) };
  }

  const sessions: MegacodeSessionRow[] = [];
  const attempts: (MegacodeAttemptRow | null)[] = [];
  for (const sessionId of input.sessionIds) {
    const [session] = await db.select({ id: simulationWorldSessions.id, scenarioId: simulationWorldSessions.scenarioId, status: simulationWorldSessions.status, startedAt: simulationWorldSessions.startedAt, completedAt: simulationWorldSessions.completedAt, state: simulationWorldSessions.authoritativeStateJson })
      .from(simulationWorldSessions)
      .where(and(eq(simulationWorldSessions.id, sessionId), eq(simulationWorldSessions.userId, input.userId), eq(simulationWorldSessions.enrollmentId, input.enrollmentId), eq(simulationWorldSessions.programType, "acls")))
      .limit(1);
    if (!session) return { ok: false as const, reason: "One of the patients is not a saved run of yours." };
    sessions.push({ id: session.id, scenarioId: session.scenarioId, status: session.status, startedAt: session.startedAt, completedAt: session.completedAt, mode: (session.state as any)?.mode ?? null });
    // The run saved by completeAdultAclsSession for this session: the first attempt of that case after it started.
    const [attempt] = await db.select({ scenarioId: ahaPracticeLabAttempts.scenarioId, score: ahaPracticeLabAttempts.score, criticalFailure: ahaPracticeLabAttempts.criticalFailure, createdAt: ahaPracticeLabAttempts.createdAt })
      .from(ahaPracticeLabAttempts)
      .where(and(eq(ahaPracticeLabAttempts.userId, input.userId), eq(ahaPracticeLabAttempts.enrollmentId, input.enrollmentId), eq(ahaPracticeLabAttempts.trackId, "adult_acls_world"), eq(ahaPracticeLabAttempts.scenarioId, session.scenarioId), gte(ahaPracticeLabAttempts.createdAt, session.startedAt)))
      .orderBy(ahaPracticeLabAttempts.createdAt)
      .limit(1);
    attempts.push(attempt ? { scenarioId: attempt.scenarioId, score: Number(attempt.score), criticalFailure: Boolean(attempt.criticalFailure), createdAt: attempt.createdAt } : null);
  }

  const assembled = assembleMegacode({ ids, issuedAt: input.issuedAt, sessions, attempts });
  if (!assembled.ok) return assembled;
  const { results, verdict } = assembled;
  await db.insert(ahaPracticeLabAttempts).values({
    userId: input.userId,
    enrollmentId: input.enrollmentId,
    programType: "acls",
    trackId: MEGACODE_TRACK_ID,
    scenarioId: "megacode",
    score: verdict.average,
    passed: verdict.passed,
    eventLog: { ticket: input.token, seed: input.seed, issuedAt: input.issuedAt, sessionIds: input.sessionIds, results, reasons: verdict.reasons },
    evidenceStatus: "review_required",
    scenarioVersion: MEGACODE_VERSION,
    criticalFailure: results.some((r) => r.criticalFailures > 0),
    durationSeconds: null,
  });
  const { status } = await reconcilePhase2Completion(db, { userId: input.userId, enrollmentId: input.enrollmentId, programType: "acls", source: "submitAclsMegacode" });
  return { ok: true as const, saved: true, results, verdict, phase2: { ready: status.phase2Ready, done: status.completedRequirements, total: status.totalRequirements } };
}
