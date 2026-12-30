import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { getAllCadreValues } from "../../client/src/lib/cadre-taxonomy";
import {
  adminProcedure,
  protectedProcedure,
  publicProcedure,
  router,
} from "../_core/trpc";
import { getDb } from "../db";
import { trackEvent } from "../services/analytics.service";
import { normalizeEmailForAuth } from "@shared/normalize-email";
import { normalizeUserPhone } from "@shared/user-phone";
import { KENYA_COUNTIES, COMMON_FACILITY_COUNTRIES } from "@shared/kenya-counties";
import { sendEmail } from "../email-service";
import { hashCommunityCertificateToken, isEligibleCommunityCertificate } from "../community-certificate";
import {
  codeReadyCommunityEmailVerificationChallenges as verificationChallenges,
  codeReadyCommunityEmailIdentities as emailIdentities,
  codeReadyCommunityEmailIdentityEvents as emailIdentityEvents,
} from "../../drizzle/schema";
import { createEmailVerificationChallenge, encryptVerificationToken, normalizeCommunityEmail, protectCommunityValue } from "../community-option-b";
import { assertAuthoritativeMapping, getCommunityCalendarProvider, redactCalendarProviderError } from "../community-calendar-worker";
import { updateParticipantProfileOnDb } from "../lib/code-ready-participant-profile";
import { resolveCommunityRegistrationPrefill, staffRoleCadre } from "../lib/community-registration-profile";
import { activateCommunityProgrammeEnrollment, cancelCommunityProgrammeEnrollment, createCommunityProgrammeEnrollment } from "../community-programme-enrollment";
import {
  codeReadyEnrollments,
  codeReadyPaymentEntries,
  enrollments,
  payments,
  codeReadyCommunityProgrammes as programmes,
  codeReadyCommunitySessions as sessions,
  codeReadyCommunityMeetHistory as meetHistory,
  codeReadyCommunityRegistrations as registrations,
  codeReadyCommunityAttendance as attendance,
  codeReadyCommunityAttendanceHistory as attendanceHistory,
  codeReadyCommunityCertificates as communityCertificates,
  codeReadyCommunityAccountClaims as claims,
  codeReadyCommunityCalendarInvitations as calendarInvitations,
  codeReadyCommunityCalendarMappings as calendarMappings,
  codeReadyCommunityEmailVerificationOutbox as verificationOutbox,
  codeReadyCommunityProgrammeEnrollments as programmeEnrollments,
  codeReadyParticipantProfiles,
  providerProfiles,
  institutionalStaffMembers,
  facilityMembershipRequests,
  institutionalAccounts,
  careFacilities,
  kmhflFacilities,
  adminAuditLog,
  users,
} from "../../drizzle/schema";

const COMMUNITY_CADRE_TAXONOMY_VERSION = "cpd-v1";
const validCadres = new Set(getAllCadreValues());
const validKenyaCounties = new Set<string>(KENYA_COUNTIES);
const cadreInput = z
  .string()
  .trim()
  .min(1, "Please select your professional cadre")
  .max(128)
  .refine(value => validCadres.has(value), "Select a valid professional cadre");
const rowsOf = (result: unknown): any[] =>
  Array.isArray(result) && Array.isArray(result[0]) ? (result[0] as any[]) : [];

const guestHits = new Map<string, number[]>();
function limitGuest(ip: string) {
  const now = Date.now();
  const rows = (guestHits.get(ip) ?? []).filter(x => now - x < 60_000);
  if (rows.length >= 10)
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many registration attempts. Please try again shortly.",
    });
  rows.push(now);
  guestHits.set(ip, rows);
}
function limitConfirmationRecovery(userId: number) {
  const key = `confirmation-recovery:${userId}`;
  const now = Date.now();
  const rows = (guestHits.get(key) ?? []).filter(x => now - x < 60_000);
  if (rows.length >= 3)
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many recovery requests. Please check your email or try again shortly.",
    });
  rows.push(now);
  guestHits.set(key, rows);
}
function dbOrThrow(db: Awaited<ReturnType<typeof getDb>>) {
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database unavailable",
    });
  return db;
}
function contact(input: { email?: string; phone?: string }) {
  const email = input.email ? normalizeEmailForAuth(input.email) : null;
  const phone = input.phone
    ? normalizeUserPhone({ mode: "intl", value: input.phone })
    : null;
  if (!email && !phone)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Provide an email or phone number.",
    });
  return { email, phone };
}
function ip(ctx: any) {
  return String(
    ctx.req?.headers?.["cf-connecting-ip"] ??
      ctx.req?.headers?.["x-forwarded-for"]?.split(",")[0] ??
      ctx.req?.socket?.remoteAddress ??
      "unknown"
  );
}
function csv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  return [
    keys.join(","),
    ...rows.map(r => keys.map(k => esc(r[k])).join(",")),
  ].join("\n");
}

const programmeInput = z.object({
  slug: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(255),
  description: z.string().max(5000).optional(),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  recurrenceFrequency: z.enum(["none", "weekly", "monthly"]).default("none"),
  recurrenceInterval: z.number().int().min(1).max(52).default(1),
  recurrenceWeekday: z.number().int().min(0).max(6).nullable().optional(),
  recurrenceDayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  startsOn: z.string().date().nullable().optional(),
  endsOn: z.string().date().nullable().optional(),
});
const sessionInput = z.object({
  programmeId: z.number().int().positive(),
  occurrenceKey: z.string().trim().min(1).max(80),
  topic: z.string().trim().max(255).optional(),
  description: z.string().max(5000).optional(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional(),
  status: z.enum(["scheduled", "cancelled", "completed"]).optional(),
  capacity: z.number().int().positive().max(10000).nullable().optional(),
  facilitatorUserId: z.number().int().positive().nullable().optional(),
});

export const APPROVED_PROGRAMME = {
  slug: "code-ready-community-2026-2027",
  name: "Code Ready Community — BLS & ACLS Readiness Sessions",
  description:
    "Free BLS and ACLS readiness simulations for healthcare professionals, students and hospital teams. Build practical confidence, strengthen emergency response skills and become part of a growing community of prepared healthcare providers.",
  timezone: "Africa/Nairobi",
  startsOn: "2026-12-28",
  endsOn: "2027-01-27",
} as const;

export const APPROVED_SESSION_MANIFEST = [
  ["2026-12-28", "Foundations: High-quality CPR and team dynamics", "2026-12-28T17:00:00.000Z", "2026-12-28T18:00:00.000Z", "Why it matters: the first minutes determine whether a team creates a chance of survival. Learn high-quality CPR, recognition and closed-loop team roles."],
  ["2026-12-29", "Shockable rhythms: VF and pulseless VT", "2026-12-29T17:00:00.000Z", "2026-12-29T18:00:00.000Z", "Why it matters: recognise shockable arrest quickly and practise the sequence from rhythm recognition to defibrillation and immediate CPR."],
  ["2026-12-30", "Non-shockable rhythms: PEA and asystole", "2026-12-30T17:00:00.000Z", "2026-12-30T18:00:00.000Z", "Why it matters: practise disciplined PEA/asystole management, high-quality CPR and the search for reversible causes."],
  ["2027-01-04", "Tachycardia with a pulse", "2027-01-04T17:00:00.000Z", "2027-01-04T18:00:00.000Z", "Why it matters: separate stable from unstable tachycardia and choose the next safe action under pressure."],
  ["2027-01-05", "Bradycardia and symptomatic bradycardia", "2027-01-05T17:00:00.000Z", "2027-01-05T18:00:00.000Z", "Why it matters: build confidence recognising dangerous bradycardia and escalating treatment before deterioration."],
  ["2027-01-06", "Rhythm interpretation and decision-making", "2027-01-06T17:00:00.000Z", "2027-01-06T18:00:00.000Z", "Why it matters: turn rhythm findings into clear team decisions using short, evolving scenarios."],
  ["2027-01-11", "Acute coronary syndromes", "2027-01-11T17:00:00.000Z", "2027-01-11T18:00:00.000Z", "Why it matters: connect early recognition, risk assessment and escalation in suspected acute coronary syndromes."],
  ["2027-01-12", "ROSC and post-cardiac-arrest care", "2027-01-12T17:00:00.000Z", "2027-01-12T18:00:00.000Z", "Why it matters: winning the arrest is not the end. Practise the first priorities after return of spontaneous circulation."],
  ["2027-01-13", "Reversible causes and clinical deterioration", "2027-01-13T17:00:00.000Z", "2027-01-13T18:00:00.000Z", "Why it matters: use a structured search for reversible causes while recognising deterioration before arrest."],
  ["2027-01-18", "Difficult and refractory resuscitation", "2027-01-18T17:00:00.000Z", "2027-01-18T18:00:00.000Z", "Why it matters: practise staying organised when the first interventions do not work and the team is under strain."],
  ["2027-01-19", "Special circumstances in resuscitation", "2027-01-19T17:00:00.000Z", "2027-01-19T18:00:00.000Z", "Why it matters: apply adaptable thinking to special circumstances relevant to your clinical setting."],
  ["2027-01-20", "Communication, leadership and role allocation", "2027-01-20T17:00:00.000Z", "2027-01-20T18:00:00.000Z", "Why it matters: learn how clear leadership and role allocation reduce delay, duplication and confusion."],
  ["2027-01-25", "Integrated ACLS scenarios", "2027-01-25T17:00:00.000Z", "2027-01-25T18:00:00.000Z", "Why it matters: bring the algorithms together in a realistic, evolving team scenario."],
  ["2027-01-26", "Complex Mega Code simulation", "2027-01-26T17:00:00.000Z", "2027-01-26T18:00:00.000Z", "Why it matters: test prioritisation, communication and adaptation in a complex Mega Code."],
  ["2027-01-27", "Final team challenge and feedback", "2027-01-27T17:00:00.000Z", "2027-01-27T18:00:00.000Z", "Why it matters: finish with a team challenge, structured feedback and a practical next-step plan."],
] as const;

export function learningObjectivesFor(topic: string) {
  return JSON.stringify([
    `Recognise the key clinical pattern in ${topic}.`,
    "Apply the relevant AHA-aligned algorithm or escalation sequence safely.",
    "Practise clear role allocation, closed-loop communication and structured debriefing.",
  ]);
}

type ActivationDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type ActivationTx = Parameters<Parameters<ActivationDb["transaction"]>[0]>[0];

function activationManifestRows() {
  return APPROVED_SESSION_MANIFEST.map(([occurrenceKey, topic, startsAt, endsAt, description]) => ({
    occurrenceKey,
    topic,
    description,
    learningObjectives: learningObjectivesFor(topic),
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
  }));
}

function sameInstant(value: Date | string, expected: Date) {
  return new Date(value).getTime() === expected.getTime();
}

function dateOnly(value: Date | string | null | undefined) {
  return value == null ? null : new Date(value).toISOString().slice(0, 10);
}

function activationFingerprint(programme: any, rows: any[]) {
  return JSON.stringify({
    programme: {
      slug: programme.slug,
      name: programme.name,
      description: programme.description,
      status: programme.status,
      timezone: programme.timezone,
      startsOn: dateOnly(programme.startsOn),
      endsOn: dateOnly(programme.endsOn),
      updatedAt: programme.updatedAt ? new Date(programme.updatedAt).toISOString() : null,
    },
    sessions: rows.map(row => ({
      id: row.id,
      occurrenceKey: row.occurrenceKey,
      topic: row.topic,
      startsAt: new Date(row.startsAt).toISOString(),
      endsAt: row.endsAt ? new Date(row.endsAt).toISOString() : null,
      status: row.status,
      capacity: row.capacity,
      facilitatorUserId: row.facilitatorUserId,
      meetUrl: row.meetUrl,
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    })),
  });
}

async function recordActivationAudit(
  db: ActivationDb | ActivationTx,
  input: {
    actorUserId: number;
    operation: string;
    programmeId: number | null;
    sessionId?: number;
    correlationId: string;
    outcome: "success" | "failure" | "blocked";
    details?: Record<string, unknown>;
  }
) {
  await db.insert(adminAuditLog).values({
    adminUserId: input.actorUserId,
    procedurePath: `community.activation.${input.operation}`,
    inputSummary: JSON.stringify({
      programmeId: input.programmeId,
      sessionId: input.sessionId ?? null,
      correlationId: input.correlationId,
      outcome: input.outcome,
      details: input.details ?? {},
    }),
    createdAt: new Date(),
  });
}

async function activationRows(db: ActivationDb | ActivationTx, programmeId: number, lock = false) {
  const query = db.select().from(sessions).where(eq(sessions.programmeId, programmeId)).orderBy(asc(sessions.occurrenceKey));
  return lock ? query.for("update") : query;
}

async function activationMappings(db: ActivationDb | ActivationTx, sessionIds: number[]) {
  if (!sessionIds.length) return [];
  return db.select().from(calendarMappings).where(inArray(calendarMappings.sessionId, sessionIds));
}

function isApprovedActivationProgramme(programme: any) {
  return programme?.slug === APPROVED_PROGRAMME.slug;
}

export function activationWriteBlocker(programme: any) {
  return isApprovedActivationProgramme(programme) && programme.status === "published"
    ? "The approved Code Ready Community activation is already published and cannot be modified."
    : null;
}

function rejectPublishedActivationWrite(programme: any) {
  const message = activationWriteBlocker(programme);
  if (message) {
    throw new TRPCError({
      code: "CONFLICT",
      message,
    });
  }
}

class SessionParentChangedError extends Error {
  constructor() {
    super("Session programme changed concurrently; retry the operation.");
    this.name = "SessionParentChangedError";
  }
}

function isRetryableCommunityTransactionError(error: unknown) {
  const candidate = error as { errno?: number; code?: string; sqlState?: string };
  return (
    error instanceof SessionParentChangedError ||
    candidate?.errno === 1213 ||
    candidate?.errno === 1205 ||
    candidate?.code === "ER_LOCK_DEADLOCK" ||
    candidate?.code === "ER_LOCK_WAIT_TIMEOUT" ||
    candidate?.sqlState === "40001"
  );
}

async function runCommunityWriteTransaction<T>(
  db: ActivationDb,
  operation: (tx: ActivationTx) => Promise<T>,
  attempts = 3
) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await db.transaction(operation);
    } catch (error) {
      if (!isRetryableCommunityTransactionError(error) || attempt === attempts) {
        if (error instanceof SessionParentChangedError) {
          throw new TRPCError({ code: "CONFLICT", message: error.message });
        }
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, attempt * 10));
    }
  }
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Community write retry failed." });
}

async function lockProgrammesForCommunityWrite(db: ActivationDb | ActivationTx, programmeIds: number[]) {
  const locked = new Map<number, any>();
  for (const programmeId of [...new Set(programmeIds)].sort((a, b) => a - b)) {
    const [programme] = await db
      .select()
      .from(programmes)
      .where(eq(programmes.id, programmeId))
      .limit(1)
      .for("update");
    if (!programme) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Programme not found." });
    }
    rejectPublishedActivationWrite(programme);
    locked.set(programme.id, programme);
  }
  return locked;
}

async function lockProgrammeForCommunityWrite(db: ActivationDb | ActivationTx, programmeId: number) {
  const locked = await lockProgrammesForCommunityWrite(db, [programmeId]);
  return locked.get(programmeId)!;
}

async function lockSessionProgrammeForCommunityWrite(
  db: ActivationDb | ActivationTx,
  sessionId: number,
  targetProgrammeId?: number
) {
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!session) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Session not found." });
  }
  const lockedProgrammes = await lockProgrammesForCommunityWrite(
    db,
    targetProgrammeId == null ? [session.programmeId] : [session.programmeId, targetProgrammeId]
  );
  const [lockedSession] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1)
    .for("update");
  if (!lockedSession) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Session not found." });
  }
  const programme = lockedProgrammes.get(lockedSession.programmeId);
  if (!programme) throw new SessionParentChangedError();
  return { programme, session: lockedSession, lockedProgrammes };
}

export function readinessBlockers(programme: any, rows: any[], mappings: any[] = []) {
  const blockers: string[] = [];
  if (!programme) return ["Programme not found."];
  if (programme.status !== "draft") blockers.push(`Programme status is ${programme.status}, not draft.`);
  if (programme.slug !== APPROVED_PROGRAMME.slug) blockers.push("Programme slug does not match the approved manifest.");
  if (programme.name !== APPROVED_PROGRAMME.name) blockers.push("Programme name does not match the approved manifest.");
  if (programme.description !== APPROVED_PROGRAMME.description) blockers.push("Programme description does not match the approved manifest.");
  if (programme.timezone !== APPROVED_PROGRAMME.timezone) blockers.push("Programme timezone does not match the approved manifest.");
  if (dateOnly(programme.startsOn) !== APPROVED_PROGRAMME.startsOn) blockers.push("Programme start date does not match the approved manifest.");
  if (dateOnly(programme.endsOn) !== APPROVED_PROGRAMME.endsOn) blockers.push("Programme end date does not match the approved manifest.");
  const expected = activationManifestRows();
  const byKey = new Map(rows.map(row => [row.occurrenceKey, row]));
  if (rows.length !== expected.length) blockers.push(`Expected ${expected.length} sessions but found ${rows.length}.`);
  for (const item of expected) {
    const row = byKey.get(item.occurrenceKey);
    if (!row) {
      blockers.push(`Missing session ${item.occurrenceKey}.`);
      continue;
    }
    if (row.topic !== item.topic) blockers.push(`Topic mismatch for ${item.occurrenceKey}.`);
    if (row.description !== item.description) blockers.push(`Brief mismatch for ${item.occurrenceKey}.`);
    if (row.learningObjectives !== item.learningObjectives) blockers.push(`Learning objectives mismatch for ${item.occurrenceKey}.`);
    if (!sameInstant(row.startsAt, item.startsAt)) blockers.push(`Start time mismatch for ${item.occurrenceKey}.`);
    if (!row.endsAt || !sameInstant(row.endsAt, item.endsAt)) blockers.push(`End time mismatch for ${item.occurrenceKey}.`);
    if (row.status !== "scheduled") blockers.push(`Session ${item.occurrenceKey} is not scheduled.`);
    if (row.capacity !== null) blockers.push(`Session ${item.occurrenceKey} must have unlimited capacity.`);
    if (row.facilitatorUserId !== null) blockers.push(`Session ${item.occurrenceKey} has an unintended facilitator.`);
    if (!row.meetUrl) blockers.push(`Session ${item.occurrenceKey} is missing a Meet URL.`);
    else {
      try {
        const url = new URL(row.meetUrl);
        if (url.protocol !== "https:" || url.hostname !== "meet.google.com") blockers.push(`Session ${item.occurrenceKey} has a disallowed Meet URL.`);
      } catch {
        blockers.push(`Session ${item.occurrenceKey} has an invalid Meet URL.`);
      }
    }
    const mapping = mappings.find(candidate => candidate.sessionId === row.id && candidate.isCurrent === 1);
    if (!mapping || mapping.verificationStatus !== "verified") {
      blockers.push(`Session ${item.occurrenceKey} is missing a verified Calendar mapping.`);
    }
  }
  const meetUrls = rows.map(row => row.meetUrl).filter(Boolean);
  if (new Set(meetUrls).size !== meetUrls.length) blockers.push("Meet URLs must be unique across the activation.");
  return blockers;
}

function duplicateReadinessBlockers(programme: any, rows: any[], mappings: any[] = []) {
  const blockers: string[] = [];
  if (!programme) return ["Programme not found."];
  if (programme.status !== "draft") blockers.push(`Programme status is ${programme.status}, not draft.`);
  if (!rows.length) blockers.push("The draft has no sessions.");
  const meetUrls: string[] = [];
  for (const row of rows) {
    if (!row.topic) blockers.push(`Session ${row.occurrenceKey} is missing a topic.`);
    if (!row.startsAt || !row.endsAt || new Date(row.endsAt).getTime() <= new Date(row.startsAt).getTime()) blockers.push(`Session ${row.occurrenceKey} has invalid times.`);
    if (row.status !== "scheduled") blockers.push(`Session ${row.occurrenceKey} is not scheduled.`);
    if (!row.meetUrl) blockers.push(`Session ${row.occurrenceKey} is missing a Meet URL.`);
    else {
      meetUrls.push(row.meetUrl);
      try {
        const url = new URL(row.meetUrl);
        if (url.protocol !== "https:" || url.hostname !== "meet.google.com") blockers.push(`Session ${row.occurrenceKey} has a disallowed Meet URL.`);
      } catch {
        blockers.push(`Session ${row.occurrenceKey} has an invalid Meet URL.`);
      }
    }
    const mapping = mappings.find(candidate => candidate.sessionId === row.id && candidate.isCurrent === 1);
    if (!mapping || mapping.verificationStatus !== "verified") blockers.push(`Session ${row.occurrenceKey} is missing a verified Calendar mapping.`);
  }
  if (new Set(meetUrls).size !== meetUrls.length) blockers.push("Meet URLs must be unique across the draft cycle.");
  return blockers;
}

function readinessForProgramme(programme: any, rows: any[], mappings: any[] = []) {
  return isApprovedActivationProgramme(programme)
    ? readinessBlockers(programme, rows, mappings)
    : duplicateReadinessBlockers(programme, rows, mappings);
}

function shiftDateOnly(value: Date | string | null | undefined, deltaMs: number) {
  if (value == null) return null;
  return new Date(new Date(`${dateOnly(value)}T00:00:00.000Z`).getTime() + deltaMs);
}

export const communityRouter = router({
  adminCreateActivationDraft: adminProcedure.mutation(async ({ ctx }) => {
    const db = dbOrThrow(await getDb());
    const correlationId = randomUUID();
    try {
      const result = await runCommunityWriteTransaction(db, async tx => {
        const [existing] = await tx.select().from(programmes).where(eq(programmes.slug, APPROVED_PROGRAMME.slug)).limit(1).for("update");
        if (existing) {
          if (existing.status !== "draft") throw new TRPCError({ code: "CONFLICT", message: `Approved programme slug is already ${existing.status}.` });
          await recordActivationAudit(tx, {
            actorUserId: ctx.user.id,
            operation: "draft_resume",
            programmeId: existing.id,
            correlationId,
            outcome: "success",
            details: { reused: true },
          });
          return { id: existing.id, reused: true, correlationId };
        }
        const [created] = await tx.insert(programmes).values({
          slug: APPROVED_PROGRAMME.slug,
          name: APPROVED_PROGRAMME.name,
          description: APPROVED_PROGRAMME.description,
          status: "draft",
          recurrenceFrequency: "none",
          recurrenceInterval: 1,
          recurrenceWeekday: null,
          recurrenceDayOfMonth: null,
          timezone: APPROVED_PROGRAMME.timezone,
          startsOn: new Date(`${APPROVED_PROGRAMME.startsOn}T00:00:00.000Z`),
          endsOn: new Date(`${APPROVED_PROGRAMME.endsOn}T00:00:00.000Z`),
          createdByUserId: ctx.user.id,
        }).$returningId();
        await recordActivationAudit(tx, {
          actorUserId: ctx.user.id,
          operation: "draft_create",
          programmeId: created.id,
          correlationId,
          outcome: "success",
          details: { reused: false },
        });
        return { id: created.id, reused: false, correlationId };
      });
      return result;
    } catch (error) {
      try {
        await recordActivationAudit(db, {
          actorUserId: ctx.user.id,
          operation: "draft_create",
          programmeId: 0,
          correlationId,
          outcome: "failure",
          details: { error: error instanceof Error ? error.message.slice(0, 300) : "unknown" },
        });
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Draft creation failed and failure audit could not be persisted." });
      }
      throw error;
    }
  }),
  adminDuplicateProgrammeDraft: adminProcedure
    .input(z.object({
      sourceProgrammeId: z.number().int().positive(),
      startsOn: z.string().date(),
      name: z.string().trim().min(2).max(255).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const correlationId = randomUUID();
      try {
        return await runCommunityWriteTransaction(db, async tx => {
          const [source] = await tx.select().from(programmes).where(eq(programmes.id, input.sourceProgrammeId)).limit(1).for("update");
          if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "Source programme not found." });
          const sourceRows = await activationRows(tx, source.id, true);
          if (!sourceRows.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The source programme has no sessions to duplicate." });
          const sourceStartDate = dateOnly(source.startsOn) ?? dateOnly(sourceRows[0].startsAt);
          if (!sourceStartDate) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The source programme has no start date." });
          const deltaMs = new Date(`${input.startsOn}T00:00:00.000Z`).getTime() - new Date(`${sourceStartDate}T00:00:00.000Z`).getTime();
          const slug = `${source.slug}-cycle-${input.startsOn}`.slice(0, 120);
          const [existing] = await tx.select().from(programmes).where(eq(programmes.slug, slug)).limit(1).for("update");
          if (existing) {
            if (existing.status !== "draft") throw new TRPCError({ code: "CONFLICT", message: `A programme with this cycle date is already ${existing.status}.` });
            await recordActivationAudit(tx, { actorUserId: ctx.user.id, operation: "duplicate_resume", programmeId: existing.id, correlationId, outcome: "success", details: { sourceProgrammeId: source.id, reused: true } });
            return { id: existing.id, reused: true, createdSessionIds: [], correlationId };
          }
          const [createdProgramme] = await tx.insert(programmes).values({
            slug,
            name: input.name ?? `${source.name} — ${input.startsOn}`,
            description: source.description,
            status: "draft",
            recurrenceFrequency: "none",
            recurrenceInterval: 1,
            recurrenceWeekday: null,
            recurrenceDayOfMonth: null,
            timezone: source.timezone,
            startsOn: new Date(`${input.startsOn}T00:00:00.000Z`),
            endsOn: shiftDateOnly(source.endsOn, deltaMs),
            createdByUserId: ctx.user.id,
          }).$returningId();
          const createdSessionIds: number[] = [];
          for (const row of sourceRows) {
            const [created] = await tx.insert(sessions).values({
              programmeId: createdProgramme.id,
              occurrenceKey: row.occurrenceKey,
              topic: row.topic,
              description: row.description,
              learningObjectives: row.learningObjectives,
              startsAt: new Date(new Date(row.startsAt).getTime() + deltaMs),
              endsAt: row.endsAt ? new Date(new Date(row.endsAt).getTime() + deltaMs) : null,
              status: "scheduled",
              capacity: row.capacity,
              facilitatorUserId: null,
              meetUrl: null,
              createdByUserId: ctx.user.id,
            }).$returningId();
            createdSessionIds.push(created.id);
          }
          await recordActivationAudit(tx, { actorUserId: ctx.user.id, operation: "duplicate_create", programmeId: createdProgramme.id, correlationId, outcome: "success", details: { sourceProgrammeId: source.id, sourceSessionCount: sourceRows.length, createdSessionIds, startsOn: input.startsOn } });
          return { id: createdProgramme.id, reused: false, createdSessionIds, correlationId };
        });
      } catch (error) {
        try {
          await recordActivationAudit(db, { actorUserId: ctx.user.id, operation: "duplicate_create", programmeId: null, correlationId, outcome: "failure", details: { sourceProgrammeId: input.sourceProgrammeId, error: error instanceof Error ? error.message.slice(0, 300) : "unknown" } });
        } catch {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Cycle duplication failed and failure audit could not be persisted." });
        }
        throw error;
      }
    }),
  adminPrepareActivation: adminProcedure
    .input(z.object({ programmeId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const correlationId = randomUUID();
      try {
        const result = await runCommunityWriteTransaction(db, async tx => {
          const [programme] = await tx.select().from(programmes).where(eq(programmes.id, input.programmeId)).limit(1).for("update");
          if (!programme) throw new TRPCError({ code: "NOT_FOUND", message: "Programme not found." });
          if (programme.status !== "draft") throw new TRPCError({ code: "CONFLICT", message: "Only a draft programme can be prepared." });
          const existing = await activationRows(tx, programme.id);
          const byKey = new Map(existing.map(row => [row.occurrenceKey, row]));
          const createdSessionIds: number[] = [];
          for (const item of activationManifestRows()) {
            if (!byKey.has(item.occurrenceKey)) {
              const [created] = await tx.insert(sessions).values({
                programmeId: programme.id,
                occurrenceKey: item.occurrenceKey,
                topic: item.topic,
                description: item.description,
                learningObjectives: item.learningObjectives,
                startsAt: item.startsAt,
                endsAt: item.endsAt,
                status: "scheduled",
                capacity: null,
                facilitatorUserId: null,
                createdByUserId: ctx.user.id,
              }).$returningId();
              createdSessionIds.push(created.id);
            }
          }
          await recordActivationAudit(tx, {
            actorUserId: ctx.user.id,
            operation: "prepare",
            programmeId: programme.id,
            correlationId,
            outcome: "success",
            details: { createdSessionIds, manifestVersion: "code-ready-community-bls-acls-2026-12-25-v1" },
          });
          return { createdSessionIds, correlationId };
        });
        return result;
      } catch (error) {
        try {
          await recordActivationAudit(db, {
            actorUserId: ctx.user.id,
            operation: "prepare",
            programmeId: input.programmeId,
            correlationId,
            outcome: "failure",
            details: { error: error instanceof Error ? error.message.slice(0, 300) : "unknown" },
          });
        } catch {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Preparation and failure audit both failed." });
        }
        throw error;
      }
    }),
  adminProgrammeActivationReadiness: adminProcedure
    .input(z.object({ programmeId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const correlationId = randomUUID();
      const [programme] = await db.select().from(programmes).where(eq(programmes.id, input.programmeId)).limit(1);
      const rows = programme ? await activationRows(db, input.programmeId) : [];
      const mappings = await activationMappings(db, rows.map(row => row.id));
      const blockers = readinessForProgramme(programme, rows, mappings);
      try {
        await recordActivationAudit(db, {
          actorUserId: ctx.user.id,
          operation: "readiness",
          programmeId: input.programmeId,
          correlationId,
          outcome: blockers.length ? "blocked" : "success",
          details: { blockerCount: blockers.length, sessionCount: rows.length },
        });
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Readiness audit could not be persisted." });
      }
      return {
        programmeId: input.programmeId,
        manifestVersion: isApprovedActivationProgramme(programme) ? "code-ready-community-bls-acls-2026-12-25-v1" : "duplicated-cycle-v1",
        expectedSessionCount: isApprovedActivationProgramme(programme) ? APPROVED_SESSION_MANIFEST.length : rows.length,
        actualSessionCount: rows.length,
        blockers,
        canPublish: blockers.length === 0,
        checkedAt: new Date(),
        fingerprint: programme ? activationFingerprint(programme, rows) : null,
      };
    }),
  adminPublishProgramme: adminProcedure
    .input(z.object({ programmeId: z.number().int().positive(), confirmation: z.literal(true), fingerprint: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const correlationId = randomUUID();
      try {
        const result = await runCommunityWriteTransaction(db, async tx => {
          const [programme] = await tx.select().from(programmes).where(eq(programmes.id, input.programmeId)).limit(1).for("update");
          const rows = programme ? await activationRows(tx, input.programmeId, true) : [];
          const mappings = await activationMappings(tx, rows.map(row => row.id));
          if (!programme) throw new TRPCError({ code: "NOT_FOUND", message: "Programme not found." });
          if (programme.status !== "draft") throw new TRPCError({ code: "CONFLICT", message: "Programme is no longer a draft." });
          const currentFingerprint = activationFingerprint(programme, rows);
          if (currentFingerprint !== input.fingerprint) throw new TRPCError({ code: "CONFLICT", message: "Programme or session data changed; refresh readiness before publishing." });
          const blockers = readinessForProgramme(programme, rows, mappings);
          if (blockers.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Publication blocked: ${blockers.join(" ")}` });
          await recordActivationAudit(tx, {
            actorUserId: ctx.user.id,
            operation: "publish",
            programmeId: programme.id,
            correlationId,
            outcome: "success",
            details: { sessionCount: rows.length, manifestVersion: "code-ready-community-bls-acls-2026-12-25-v1" },
          });
          await tx.update(programmes).set({ status: "published" }).where(and(eq(programmes.id, programme.id), eq(programmes.status, "draft")));
          return { success: true, programmeId: programme.id, correlationId };
        });
        return result;
      } catch (error) {
        try {
          await recordActivationAudit(db, {
            actorUserId: ctx.user.id,
            operation: "publish",
            programmeId: input.programmeId,
            correlationId,
            outcome: "failure",
            details: { error: error instanceof Error ? error.message.slice(0, 300) : "unknown" },
          });
        } catch {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Publication failed and failure audit could not be persisted." });
        }
        throw error;
      }
    }),
  listProgrammes: publicProcedure.query(async () => {
    const db = dbOrThrow(await getDb());
    return db
      .select()
      .from(programmes)
      .where(eq(programmes.status, "published"))
      .orderBy(asc(programmes.startsOn));
  }),
  listSessions: publicProcedure
    .input(
      z
        .object({
          programmeId: z.number().int().positive().optional(),
          from: z.coerce.date().optional(),
        })
        .optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      const where = [eq(sessions.status, "scheduled")];
      if (input?.programmeId)
        where.push(eq(sessions.programmeId, input.programmeId));
      if (input?.from) where.push(gte(sessions.startsAt, input.from));
      return db
        .select({
          session: sessions,
          programmeName: programmes.name,
          programmeSlug: programmes.slug,
        })
        .from(sessions)
        .innerJoin(programmes, eq(programmes.id, sessions.programmeId))
        .where(and(...where, eq(programmes.status, "published")))
        .orderBy(asc(sessions.startsAt));
    }),
  getRegistrationProfile: protectedProcedure.query(async ({ ctx }) => {
    const db = dbOrThrow(await getDb());
    const [user] = await db.select({ id: users.id, name: users.name, email: users.email, phone: users.phone, cadre: users.cadre, cadreOther: users.cadreOther }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "Account not found." });
    const [profile] = await db.select().from(codeReadyParticipantProfiles).where(eq(codeReadyParticipantProfiles.userId, ctx.user.id)).limit(1);
    const [provider, staff, membership, institution] = await Promise.all([
      db.select().from(providerProfiles).where(eq(providerProfiles.userId, ctx.user.id)).limit(1),
      db.select().from(institutionalStaffMembers).where(and(eq(institutionalStaffMembers.userId, ctx.user.id), isNull(institutionalStaffMembers.removedAt))).orderBy(desc(institutionalStaffMembers.updatedAt)).limit(1),
      db.select({ request: facilityMembershipRequests, facility: careFacilities })
        .from(facilityMembershipRequests)
        .innerJoin(careFacilities, eq(careFacilities.id, facilityMembershipRequests.careFacilityId))
        .where(and(eq(facilityMembershipRequests.userId, ctx.user.id), eq(facilityMembershipRequests.status, "approved")))
        .orderBy(desc(facilityMembershipRequests.updatedAt)).limit(1),
      db.select().from(institutionalAccounts).where(eq(institutionalAccounts.userId, ctx.user.id)).orderBy(desc(institutionalAccounts.updatedAt)).limit(1),
    ]);
    const providerRow = provider[0];
    const staffRow = staff[0];
    const membershipRow = membership[0];
    const institutionRow = institution[0] ?? (staffRow?.institutionalAccountId
      ? (await db.select().from(institutionalAccounts).where(eq(institutionalAccounts.id, staffRow.institutionalAccountId)).limit(1))[0]
      : undefined);
    const [providerFacility, institutionFacility] = await Promise.all([
      providerRow?.facilityId
        ? db.select().from(careFacilities).where(eq(careFacilities.id, providerRow.facilityId)).limit(1)
        : Promise.resolve([]),
      institutionRow?.kmhflFacilityId
        ? db.select().from(kmhflFacilities).where(eq(kmhflFacilities.id, institutionRow.kmhflFacilityId)).limit(1)
        : Promise.resolve([]),
    ]);
    const providerFacilityRow = providerFacility[0];
    const institutionFacilityRow = institutionFacility[0];
    const staffCadre = staffRoleCadre(staffRow?.staffRole);
    const resolved = resolveCommunityRegistrationPrefill({
      account: user,
      participant: profile,
      provider: providerRow ? {
        source: "provider_profile",
        cadre: undefined,
        institution: providerFacilityRow?.name ?? providerRow.facilityName,
        county: providerFacilityRow?.county ?? providerRow.facilityRegion,
        country: providerFacilityRow?.country ?? providerRow.facilityCountry,
        affiliationStatus: providerRow.facilityId || providerRow.facilityName ? "self_declared" : null,
        facilityId: providerFacilityRow?.id ?? providerRow.facilityId,
        facilityCode: providerFacilityRow?.mflCode,
      } : null,
      membership: membershipRow ? {
        source: "approved_membership",
        cadre: staffCadre.cadre,
        cadreOther: staffCadre.cadreOther,
        institution: membershipRow.facility.name,
        county: membershipRow.facility.county,
        country: membershipRow.facility.country,
        affiliationStatus: "self_declared",
        facilityId: membershipRow.facility.id,
        facilityCode: membershipRow.facility.mflCode,
      } : staffRow ? {
        source: "approved_membership",
        cadre: staffCadre.cadre,
        cadreOther: staffCadre.cadreOther,
        affiliationStatus: null,
      } : null,
      institution: institutionRow ? {
        source: "institution_account",
        institution: institutionFacilityRow?.name ?? institutionRow.companyName,
        county: institutionFacilityRow?.county,
        country: institutionFacilityRow ? "Kenya" : null,
        affiliationStatus: "self_declared",
        kmhflFacilityId: institutionRow.kmhflFacilityId,
        facilityCode: institutionFacilityRow?.code,
      } : null,
    });
    return resolved;
  }),
  myUnclaimedRegistrations: protectedProcedure.query(async ({ ctx }) => {
    const db = dbOrThrow(await getDb());
    const email = normalizeEmailForAuth(ctx.user.email ?? "");
    if (!email) return [];
    return db.select({
      id: registrations.id,
      sessionId: registrations.sessionId,
      fullName: registrations.fullName,
      emailVerifiedAt: registrations.emailVerifiedAt,
      topic: sessions.topic,
      startsAt: sessions.startsAt,
    }).from(registrations)
      .innerJoin(sessions, eq(sessions.id, registrations.sessionId))
      .where(and(eq(registrations.normalizedEmail, email), isNull(registrations.userId), eq(registrations.status, "registered"), eq(registrations.emailVerificationStatus, "verified")))
      .orderBy(desc(registrations.createdAt))
      .limit(20);
  }),
  myProgrammeEnrollments: protectedProcedure.query(async ({ ctx }) => {
    const db = dbOrThrow(await getDb());
    return db.select({
      id: programmeEnrollments.id,
      programmeId: programmeEnrollments.programmeId,
      status: programmeEnrollments.status,
      timezone: programmeEnrollments.timezone,
      consentedAt: programmeEnrollments.consentedAt,
      programmeName: programmes.name,
    }).from(programmeEnrollments)
      .innerJoin(programmes, eq(programmes.id, programmeEnrollments.programmeId))
      .where(eq(programmeEnrollments.userId, ctx.user.id))
      .orderBy(desc(programmeEnrollments.consentedAt));
  }),
  cancelProgrammeEnrollment: protectedProcedure
    .input(z.object({ enrollmentId: z.number().int().positive(), reason: z.string().trim().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      return db.transaction(async tx => {
        const [enrollment] = await tx.select().from(programmeEnrollments).where(and(eq(programmeEnrollments.id, input.enrollmentId), eq(programmeEnrollments.userId, ctx.user.id))).limit(1).for("update");
        if (!enrollment) throw new TRPCError({ code: "NOT_FOUND", message: "Programme enrolment not found." });
        return cancelCommunityProgrammeEnrollment(tx, Number(enrollment.id), input.reason ?? "Participant cancelled the series");
      });
    }),
  cancelMySession: protectedProcedure
    .input(z.object({ registrationId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const result = await db.update(registrations).set({ status: "cancelled" }).where(and(eq(registrations.id, input.registrationId), eq(registrations.userId, ctx.user.id), eq(registrations.status, "registered")));
      if (Number((result as any).affectedRows ?? 0) !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Session registration not found." });
      await db.execute(sql`UPDATE codeReadyCommunityReminderDeliveries SET status = 'cancelled', leaseOwner = NULL, leaseExpiresAt = NULL WHERE registrationId = ${input.registrationId} AND status IN ('pending','failed_retryable')`);
      return { success: true };
    }),
  registerForSession: protectedProcedure
    .input(z.object({
      sessionId: z.number().int().positive(),
      fullName: z.string().trim().min(2).max(255),
      phone: z.string().trim().max(32).optional(),
      professionalCategory: cadreInput,
      cadreOther: z.string().trim().max(128).optional(),
      locationType: z.enum(["kenya", "international"]).default("kenya"),
      country: z.string().trim().min(2).max(120).default("Kenya"),
      county: z.string().trim().max(120).optional(),
      institution: z.string().trim().max(255).optional(),
      promotionalConsent: z.boolean().default(false),
      joinAllRemaining: z.boolean().default(false),
      confirmation: z.literal(true),
      campaignSource: z.string().max(120).optional(),
      campaignMedium: z.string().max(120).optional(),
      campaignName: z.string().max(160).optional(),
      campaignTerm: z.string().max(160).optional(),
      campaignContent: z.string().max(160).optional(),
      referralCode: z.string().trim().max(120).optional(),
    }).superRefine((input, issue) => {
      if (input.locationType === "kenya" && (!input.county || !validKenyaCounties.has(input.county))) issue.addIssue({ code: z.ZodIssueCode.custom, path: ["county"], message: "Select one of Kenya’s 47 counties." });
      if (input.locationType === "international" && input.country === "Kenya") issue.addIssue({ code: z.ZodIssueCode.custom, path: ["country"], message: "Choose the participant’s country." });
    }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const accountEmail = normalizeEmailForAuth(ctx.user.email ?? "");
      if (!accountEmail) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Add and verify an email address to your account before registering." });
      const normalizedPhone = input.phone ? normalizeUserPhone({ mode: "intl", value: input.phone }) : null;
      try {
        const result = await db.transaction(async tx => {
        const [rowWithSession] = await tx.select().from(sessions).innerJoin(programmes, eq(programmes.id, sessions.programmeId)).where(and(eq(sessions.id, input.sessionId), eq(sessions.status, "scheduled"), eq(programmes.status, "published"))).limit(1);
        if (!rowWithSession) throw new TRPCError({ code: "NOT_FOUND", message: "Session not found or no longer open." });
        const session = rowWithSession.codeReadyCommunitySessions;
        const [existing] = await tx.select({ id: registrations.id, status: registrations.status, calendarDeliveryGeneration: registrations.calendarDeliveryGeneration, programmeEnrollmentId: registrations.programmeEnrollmentId }).from(registrations).where(and(eq(registrations.sessionId, input.sessionId), eq(registrations.userId, ctx.user.id))).limit(1);
        if (existing?.status === "registered") return { registrationId: existing.id, duplicate: true, joinUrl: session.meetUrl ?? null, sessionTitle: session.topic ?? "Code Ready Community readiness session", startsAt: session.startsAt };
        const identityConditions = [eq(registrations.normalizedEmail, accountEmail)];
        if (normalizedPhone) identityConditions.push(eq(registrations.normalizedPhone, normalizedPhone));
        const [identityDuplicate] = await tx.select({ id: registrations.id, userId: registrations.userId, status: registrations.status }).from(registrations).where(and(eq(registrations.sessionId, input.sessionId), or(...identityConditions))).limit(1);
        if (identityDuplicate && identityDuplicate.userId !== ctx.user.id) throw new TRPCError({ code: "CONFLICT", message: "This email or phone number is already registered for this session." });
        const profileStatus: "self_declared" | "not_provided" = input.institution ? "self_declared" : "not_provided";
        const generation = Number(existing?.calendarDeliveryGeneration ?? 0) + 1;
        const registrationValues = {
          fullName: input.fullName, email: ctx.user.email ?? accountEmail, phone: input.phone ?? null,
          professionalCategory: input.professionalCategory, cadre: input.professionalCategory,
          cadreOther: input.cadreOther ?? null, cadreTaxonomyVersion: COMMUNITY_CADRE_TAXONOMY_VERSION,
          kmhflFacilityId: null, facilityNameSnapshot: input.institution ?? null, facilityCountySnapshot: input.county ?? null,
          affiliationStatusSnapshot: profileStatus, affiliationLabelSnapshot: input.institution ?? null, profileSource: "claimed_profile_review" as const,
          county: input.county ?? "International", locationType: input.locationType, country: input.country, institution: input.institution ?? null,
          promotionalConsent: input.promotionalConsent ? 1 : 0, normalizedEmail: accountEmail, normalizedPhone,
          campaignSource: input.campaignSource, campaignMedium: input.campaignMedium, campaignName: input.campaignName,
          campaignTerm: input.campaignTerm, campaignContent: input.campaignContent, referralCode: input.referralCode,
          emailVerificationStatus: "verified" as const, emailVerifiedAt: new Date(), emailVerificationVersion: generation, calendarDeliveryGeneration: generation,
        };
        const [created] = existing ? [{ id: existing.id }] : await tx.insert(registrations).values({ sessionId: input.sessionId, userId: ctx.user.id, ...registrationValues }).$returningId();
        const registrationId = created.id;
        if (existing) {
          await tx.update(registrations).set({ ...registrationValues, status: "registered" }).where(eq(registrations.id, existing.id));
          await tx.update(attendance).set({ state: "registered" }).where(eq(attendance.registrationId, existing.id));
        } else {
          await tx.insert(attendance).values({ registrationId });
        }
        const identityHmac = protectCommunityValue(accountEmail, process.env.COMMUNITY_VERIFICATION_SECRET ?? "account-email");
        const [identity] = await tx.insert(emailIdentities).values({ registrationId, identityVersion: generation, normalizedEmail: accountEmail, emailHmac: identityHmac, verifiedAt: new Date(), deliveryGeneration: generation }).$returningId();
        await tx.insert(emailIdentityEvents).values({ emailIdentityId: identity.id, eventType: "verified", occurredAt: new Date(), reason: "signed_in_account_confirmation" });
        const [mapping] = await tx.select().from(calendarMappings).where(and(eq(calendarMappings.sessionId, input.sessionId), eq(calendarMappings.isCurrent, 1), eq(calendarMappings.verificationStatus, "verified"))).limit(1);
        if (mapping) await tx.insert(calendarInvitations).values({ registrationId, sessionId: input.sessionId, deliveryGeneration: generation, emailIdentityId: identity.id, recipientEmailHmac: identityHmac, calendarId: mapping.calendarId, calendarEventId: mapping.calendarEventId, mappingId: mapping.id, status: "pending" });
        let series = null;
        if (input.joinAllRemaining && !existing?.programmeEnrollmentId) {
          const enrollmentId = await createCommunityProgrammeEnrollment(tx, {
            programmeId: session.programmeId,
            sourceRegistrationId: registrationId,
            userId: ctx.user.id,
            normalizedEmail: accountEmail,
            active: true,
          });
          await tx.update(registrations).set({ programmeEnrollmentId: enrollmentId }).where(eq(registrations.id, registrationId));
          series = await activateCommunityProgrammeEnrollment(tx, enrollmentId);
        }
        await updateParticipantProfileOnDb(tx, {
          userId: ctx.user.id, actorUserId: ctx.user.id, changeSource: "profile_edit",
          changeReason: `Confirmed participant details while registering for community session ${input.sessionId}. Historical registration snapshots remain unchanged.`,
          cadre: input.professionalCategory, cadreOther: input.cadreOther ?? null, cadreTaxonomyVersion: COMMUNITY_CADRE_TAXONOMY_VERSION,
          county: input.county ?? null, affiliationStatus: profileStatus, affiliationLabel: input.institution ?? null,
        });
        await tx.update(users).set({ name: input.fullName, phone: input.phone ?? ctx.user.phone ?? null, cadre: input.professionalCategory, cadreOther: input.cadreOther ?? null }).where(eq(users.id, ctx.user.id));
        return { registrationId, duplicate: false, reactivated: !!existing, joinUrl: session.meetUrl ?? null, sessionTitle: session.topic ?? "Code Ready Community readiness session", startsAt: session.startsAt, calendarInvitationStatus: mapping ? "pending" : "pending_configuration", series };
        });
      const { sessionTitle, startsAt, ...publicResult } = result;
      let joinEmailSent = false;
      if (result.joinUrl) {
        const joinEmail = await sendEmail(accountEmail, "code-ready-community-session-link", {
          fullName: input.fullName,
          sessionTitle,
          startsAt: new Intl.DateTimeFormat("en-KE", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(new Date(startsAt)),
          meetUrl: result.joinUrl,
          confirmationId: String(result.registrationId),
        });
        joinEmailSent = joinEmail.success;
        if (!joinEmail.success) console.warn("[Community] Signed-in session-link email failed", joinEmail.error ?? "unknown email delivery error");
      }
      await trackEvent({ eventType: "community", eventName: "code_ready_community_signed_in_registration", eventData: { sessionId: input.sessionId, joinEmailSent }, sessionId: `community:${result.registrationId}` }).catch(() => {});
      return { ...publicResult, joinEmailSent };
      } catch (error: any) {
        if (error?.code === "ER_DUP_ENTRY" || error?.errno === 1062) throw new TRPCError({ code: "CONFLICT", message: "This account is already registered for this session. Refresh the page to see your registration." });
        throw error;
      }
    }),
  registerGuest: publicProcedure
    .input(
      z.object({
        sessionId: z.number().int().positive(),
        fullName: z.string().trim().min(2).max(255),
        email: z.string().trim().email(),
        phone: z.string().trim().max(32).optional(),
        professionalCategory: cadreInput,
        cadreOther: z.string().trim().max(128).optional(),
        locationType: z.enum(["kenya", "international"]).default("kenya"),
        country: z.string().trim().min(2).max(120).default("Kenya"),
        county: z.string().trim().max(120).optional(),
        institution: z.string().trim().max(255).optional(),
        promotionalConsent: z.boolean().default(false),
        joinAllRemaining: z.boolean().default(false),
        campaignSource: z.string().max(120).optional(),
        campaignMedium: z.string().max(120).optional(),
        campaignName: z.string().max(160).optional(),
        campaignTerm: z.string().max(160).optional(),
        campaignContent: z.string().max(160).optional(),
        referralCode: z.string().trim().max(120).optional(),
      })
      .superRefine((input, ctx) => {
        if (input.locationType === "kenya" && (!input.county || !validKenyaCounties.has(input.county))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["county"], message: "Select one of Kenya’s 47 counties." });
        if (input.locationType === "international" && input.country === "Kenya") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["country"], message: "Choose the participant’s country." });
      })
    )
    .mutation(async ({ ctx, input }) => {
      limitGuest(ip(ctx));
      const db = dbOrThrow(await getDb());
      const c = contact(input);
      const verificationSecret = process.env.COMMUNITY_VERIFICATION_SECRET;
      if (!verificationSecret) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Email verification is not configured." });
      }
      const [session] = await db
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.id, input.sessionId),
            eq(sessions.status, "scheduled")
          )
        )
        .limit(1);
      if (!session)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Session not found or no longer open.",
        });
      if (session.capacity) {
        const [{ count }] = await db
          .select({ count: sql<number>`count(*)` })
          .from(registrations)
          .where(
            and(
              eq(registrations.sessionId, input.sessionId),
              eq(registrations.status, "registered")
            )
          );
        if (Number(count) >= session.capacity)
          throw new TRPCError({
            code: "CONFLICT",
            message: "This session is full.",
          });
      }
      const existing = await db
        .select({ id: registrations.id })
        .from(registrations)
        .where(
          and(
            eq(registrations.sessionId, input.sessionId),
            eq(registrations.status, "registered"),
            or(
              ...([
                c.email
                  ? eq(registrations.normalizedEmail, c.email)
                  : undefined,
                c.phone
                  ? eq(registrations.normalizedPhone, c.phone)
                  : undefined,
              ].filter(Boolean) as any[])
            )
          )
        )
        .limit(1);
      if (existing[0])
        return { registrationId: existing[0].id, duplicate: true };
      const [row] = await db
        .insert(registrations)
        .values({
          sessionId: input.sessionId,
          fullName: input.fullName,
          email: input.email ?? null,
          phone: input.phone ?? null,
          professionalCategory: input.professionalCategory,
          cadre: input.professionalCategory,
          cadreOther: input.cadreOther ?? null,
          cadreTaxonomyVersion: COMMUNITY_CADRE_TAXONOMY_VERSION,
          county: input.county ?? "International",
          locationType: input.locationType,
          country: input.country,
          institution: input.institution ?? null,
          promotionalConsent: input.promotionalConsent ? 1 : 0,
          normalizedEmail: c.email,
          normalizedPhone: c.phone,
          campaignSource: input.campaignSource,
          campaignMedium: input.campaignMedium,
          campaignName: input.campaignName,
          campaignTerm: input.campaignTerm,
          campaignContent: input.campaignContent,
          referralCode: input.referralCode,
        })
        .$returningId();
      await db.insert(attendance).values({ registrationId: row.id });
      if (input.joinAllRemaining) {
        const enrollmentId = await createCommunityProgrammeEnrollment(db, {
          programmeId: session.programmeId,
          sourceRegistrationId: row.id,
          normalizedEmail: c.email,
          active: false,
        });
        await db.update(registrations).set({ programmeEnrollmentId: enrollmentId }).where(eq(registrations.id, row.id));
      }
      const challenge = createEmailVerificationChallenge(input.email, verificationSecret);
      const [challengeRow] = await db.insert(verificationChallenges).values({
        registrationId: row.id,
        emailVersion: 1,
        emailHmac: challenge.emailHmac,
        tokenHash: challenge.tokenHash,
        expiresAt: challenge.expiresAt,
        status: "pending",
        requestedIpHmac: null,
      }).$returningId();
      await db.update(registrations).set({
        emailVerificationStatus: "pending",
        emailVerificationVersion: 1,
      }).where(eq(registrations.id, row.id));
      const verifyUrl = `${process.env.PUBLIC_APP_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000"}/code-ready-community/verify-email?token=${encodeURIComponent(challenge.token)}`;
      await db.insert(verificationOutbox).values({
        challengeId: challengeRow.id,
        registrationId: row.id,
        recipientEmailHmac: challenge.emailHmac,
        tokenCiphertext: encryptVerificationToken(challenge.token, verificationSecret),
        templateId: "code-ready-community-email-verification",
        status: "processing",
        leaseOwner: `registration:${row.id}`,
        leaseExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        attemptCount: 1,
      });
      const emailResult = await sendEmail(input.email, "code-ready-community-email-verification", {
        fullName: input.fullName,
        confirmationId: String(row.id),
        verifyUrl,
        expiryMinutes: "30",
      });
      await db.update(verificationOutbox).set({
        status: emailResult.success ? "sent" : "failed_retryable",
        providerMessageId: emailResult.messageId ?? null,
        lastErrorRedacted: emailResult.error?.slice(0, 1000) ?? null,
        sentAt: emailResult.success ? new Date() : null,
        leaseOwner: null,
        leaseExpiresAt: null,
        nextAttemptAt: emailResult.success ? null : new Date(Date.now() + 15 * 60 * 1000),
      }).where(eq(verificationOutbox.challengeId, challengeRow.id));
      await trackEvent({
        eventType: "community",
        eventName: "code_ready_community_guest_registration",
        eventData: {
          sessionId: input.sessionId,
          campaignSource: input.campaignSource ?? null,
        },
        sessionId: `community:${row.id}`,
      }).catch(() => {});
      return { registrationId: row.id, duplicate: false, verificationRequired: true };
    }),
  verifyEmail: publicProcedure
    .input(z.object({ token: z.string().trim().min(20).max(200) }))
    .mutation(async ({ input }) => {
      const secret = process.env.COMMUNITY_VERIFICATION_SECRET;
      if (!secret) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Email verification is not configured." });
      const db = dbOrThrow(await getDb());
      const challengeRows = await db.execute(sql`
        SELECT * FROM codeReadyCommunityEmailVerificationChallenges
        WHERE tokenHash = SHA2(${input.token}, 256) LIMIT 1
      `);
      const challenge = rowsOf(challengeRows)[0];
      if (!challenge || challenge.status !== "pending" || new Date(challenge.expiresAt).getTime() <= Date.now()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This verification link is invalid or expired." });
      }
      const [registration] = await db.select().from(registrations).where(eq(registrations.id, Number(challenge.registrationId))).limit(1);
      if (!registration || !registration.normalizedEmail) throw new TRPCError({ code: "NOT_FOUND", message: "Registration not found." });
      const verifiedAt = new Date();
      await db.update(verificationChallenges).set({ status: "consumed", consumedAt: verifiedAt }).where(eq(verificationChallenges.id, Number(challenge.id)));
      const [identity] = await db.insert(emailIdentities).values({
        registrationId: registration.id,
        identityVersion: Number(challenge.emailVersion),
        normalizedEmail: normalizeCommunityEmail(registration.normalizedEmail),
        emailHmac: String(challenge.emailHmac),
        verifiedAt,
        deliveryGeneration: Number(registration.calendarDeliveryGeneration ?? 0) + 1,
      }).$returningId();
      await db.insert(emailIdentityEvents).values({
        emailIdentityId: identity.id,
        eventType: "verified",
        occurredAt: verifiedAt,
        reason: "public_email_verification",
      });
      await db.update(registrations).set({
        emailVerificationStatus: "verified",
        emailVerifiedAt: verifiedAt,
        calendarDeliveryGeneration: Number(registration.calendarDeliveryGeneration ?? 0) + 1,
      }).where(eq(registrations.id, registration.id));
      const [mapping] = await db.select().from(calendarMappings).where(and(eq(calendarMappings.sessionId, registration.sessionId), eq(calendarMappings.isCurrent, 1), eq(calendarMappings.verificationStatus, "verified"))).limit(1);
      if (mapping) {
        await db.insert(calendarInvitations).values({
          registrationId: registration.id,
          sessionId: registration.sessionId,
          deliveryGeneration: Number(registration.calendarDeliveryGeneration ?? 0) + 1,
          emailIdentityId: identity.id,
          recipientEmailHmac: String(challenge.emailHmac),
          calendarId: mapping.calendarId,
          calendarEventId: mapping.calendarEventId,
          mappingId: mapping.id,
          status: "pending",
        }).onDuplicateKeyUpdate({ set: { status: "pending", mappingId: mapping.id } });
      }
      const [session] = await db
        .select({ topic: sessions.topic, startsAt: sessions.startsAt, meetUrl: sessions.meetUrl })
        .from(sessions)
        .where(eq(sessions.id, registration.sessionId))
        .limit(1);
      let joinEmailSent = false;
      if (registration.email && session?.meetUrl) {
        const joinEmail = await sendEmail(registration.email, "code-ready-community-session-link", {
          fullName: registration.fullName,
          sessionTitle: session.topic ?? "Code Ready Community readiness session",
          startsAt: new Intl.DateTimeFormat("en-KE", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(new Date(session.startsAt)),
          meetUrl: session.meetUrl,
          confirmationId: String(registration.id),
        });
        joinEmailSent = joinEmail.success;
      }
      const [seriesEnrollment] = await db.select().from(programmeEnrollments).where(eq(programmeEnrollments.sourceRegistrationId, registration.id)).limit(1);
      const series = seriesEnrollment ? await activateCommunityProgrammeEnrollment(db, Number(seriesEnrollment.id)) : null;
      return {
        verified: true,
        registrationId: registration.id,
        calendarInvitationStatus: mapping ? "pending" as const : "pending_configuration" as const,
        joinUrl: session?.meetUrl ?? null,
        joinEmailSent,
        series,
      };
    }),
  recordInterest: publicProcedure
    .input(
      z.object({
        registrationId: z.number().int().positive(),
        interestStatus: z.enum(["interested", "enquiry", "application"]),
        interestNote: z.string().trim().max(500).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      const result = await db
        .update(registrations)
        .set({
          interestStatus: input.interestStatus,
          interestAt: new Date(),
          interestNote: input.interestNote ?? null,
        })
        .where(
          and(
            eq(registrations.id, input.registrationId),
            eq(registrations.status, "registered")
          )
        );
      if (Number((result as any).affectedRows ?? 0) === 0)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Registration not found.",
        });
      await trackEvent({
        eventType: "community",
        eventName: "code_ready_community_interest",
        eventData: {
          registrationId: input.registrationId,
          interestStatus: input.interestStatus,
        },
        sessionId: `community:${input.registrationId}`,
      }).catch(() => {});
      return { success: true };
    }),
  claimRegistration: protectedProcedure
    .input(
      z.object({
        registrationId: z.number().int().positive(),
        evidenceType: z.enum(["email", "phone"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const value =
        input.evidenceType === "email"
          ? normalizeEmailForAuth(ctx.user.email ?? "")
          : normalizeUserPhone({ mode: "intl", value: ctx.user.phone ?? "" });
      if (!value) throw new TRPCError({ code: "FORBIDDEN", message: "The signed-in account has no usable contact for this claim." });

      try {
        return await db.transaction(async tx => {
          const [r] = await tx.select().from(registrations).where(eq(registrations.id, input.registrationId)).limit(1);
          if (!r || r.status !== "registered") throw new TRPCError({ code: "NOT_FOUND", message: "Registration not found." });
          const expected = input.evidenceType === "email" ? r.normalizedEmail : r.normalizedPhone;
          if (!expected || value !== expected) throw new TRPCError({ code: "FORBIDDEN", message: "The signed-in account does not match the registration contact." });

          const [currentProfile] = await tx.select().from(codeReadyParticipantProfiles).where(eq(codeReadyParticipantProfiles.userId, ctx.user.id)).limit(1);
          const affiliationStatus = (r.affiliationStatusSnapshot ?? currentProfile?.affiliationStatus ?? "not_provided") as "not_provided" | "not_affiliated" | "self_declared";
          const rawFacilityId = r.kmhflFacilityId ?? currentProfile?.kmhflFacilityId ?? null;
          const rawAffiliationLabel = r.affiliationLabelSnapshot ?? r.institution ?? currentProfile?.affiliationLabel ?? null;
          const facilityId = affiliationStatus === "self_declared" ? rawFacilityId : null;
          const affiliationLabel = affiliationStatus === "self_declared" ? rawAffiliationLabel : null;
          const safeAffiliationStatus = affiliationStatus === "self_declared" && !facilityId && !affiliationLabel ? "not_provided" : affiliationStatus;

          const result = await tx.update(registrations).set({ userId: ctx.user.id, claimedAt: new Date() }).where(and(eq(registrations.id, r.id), isNull(registrations.userId)));
          if (Number((result as any).affectedRows ?? 0) === 0) throw new TRPCError({ code: "CONFLICT", message: "Registration has already been claimed." });

          const profile = await updateParticipantProfileOnDb(tx, {
            userId: ctx.user.id,
            actorUserId: ctx.user.id,
            changeSource: "community_claim",
            changeReason: `Verified community registration claim ${r.id}; existing profile values were retained where present.`,
            idempotencyKey: `community-claim-profile:${r.id}:${ctx.user.id}`,
            cadre: currentProfile?.cadre ?? r.cadre,
            cadreOther: currentProfile?.cadreOther ?? r.cadreOther,
            cadreTaxonomyVersion: currentProfile?.cadreTaxonomyVersion ?? r.cadreTaxonomyVersion,
            county: currentProfile?.county ?? r.county,
            affiliationStatus: safeAffiliationStatus,
            kmhflFacilityId: facilityId,
            affiliationLabel,
          });

          await tx.insert(claims).values({ registrationId: r.id, userId: ctx.user.id, evidenceType: input.evidenceType, evidenceValue: value });
          return { success: true, registrationId: r.id, userId: ctx.user.id, profileRevisionId: profile.revision?.id ?? null };
        });
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The registration could not be linked to the account. No claim was saved." });
      }
    }),
  recoverConfirmationId: protectedProcedure.mutation(async ({ ctx }) => {
    limitConfirmationRecovery(ctx.user.id);
    const email = normalizeEmailForAuth(ctx.user.email ?? "");
    if (!email) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Your account needs a verified email address before we can recover a confirmation ID.",
      });
    }
    const db = dbOrThrow(await getDb());
    const rows = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(and(eq(registrations.normalizedEmail, email), eq(registrations.status, "registered")))
      .orderBy(desc(registrations.id));
    if (rows.length) {
      await sendEmail(ctx.user.email!, "code-ready-community-confirmation-recovery", {
        fullName: ctx.user.name ?? "there",
        confirmationIds: rows.map(row => String(row.id)).join(", "),
      });
    }
    return {
      success: true,
      message: "If a community registration matches your account email, its confirmation ID has been sent there.",
    };
  }),
  myConversions: protectedProcedure.query(async ({ ctx }) => {
    const db = dbOrThrow(await getDb());
    const [cr] = await db
      .select({
        paidKes: codeReadyEnrollments.paidKes,
        createdAt: codeReadyEnrollments.createdAt,
      })
      .from(codeReadyEnrollments)
      .where(eq(codeReadyEnrollments.userId, ctx.user.id))
      .limit(1);
    const codeReadyPayments = await db
      .select({
        amountKes: codeReadyPaymentEntries.amountKes,
        kind: codeReadyPaymentEntries.kind,
        createdAt: codeReadyPaymentEntries.createdAt,
      })
      .from(codeReadyPaymentEntries)
      .where(eq(codeReadyPaymentEntries.userId, ctx.user.id));
    const courseEnrollments = await db
      .select({
        id: enrollments.id,
        programType: enrollments.programType,
        paymentStatus: enrollments.paymentStatus,
        createdAt: enrollments.createdAt,
      })
      .from(enrollments)
      .where(eq(enrollments.userId, ctx.user.id));
    const paid = await db
      .select({
        id: payments.id,
        enrollmentId: payments.enrollmentId,
        amount: payments.amount,
        status: payments.status,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.userId, ctx.user.id));
    return {
      codeReady: cr ?? null,
      codeReadyPayments,
      enrollments: courseEnrollments,
      payments: paid,
    };
  }),
  adminListProgrammes: adminProcedure.query(async () =>
    dbOrThrow(await getDb())
      .select()
      .from(programmes)
      .orderBy(desc(programmes.createdAt))
  ),
  adminListSessions: adminProcedure
    .input(
      z
        .object({ programmeId: z.number().int().positive().optional() })
        .optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      return db
        .select({ session: sessions, programmeName: programmes.name })
        .from(sessions)
        .innerJoin(programmes, eq(programmes.id, sessions.programmeId))
        .where(
          input?.programmeId
            ? eq(sessions.programmeId, input.programmeId)
            : undefined
        )
        .orderBy(desc(sessions.startsAt));
    }),
  adminListCalendarMappings: adminProcedure.query(async () => {
    const db = dbOrThrow(await getDb());
    return db
      .select()
      .from(calendarMappings)
      .where(eq(calendarMappings.isCurrent, 1))
      .orderBy(desc(calendarMappings.updatedAt));
  }),
  adminListRegistrations: adminProcedure
    .input(
      z.object({ sessionId: z.number().int().positive().optional() }).optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      return db
        .select({ registration: registrations, attendance: attendance })
        .from(registrations)
        .leftJoin(attendance, eq(attendance.registrationId, registrations.id))
        .where(
          input?.sessionId
            ? eq(registrations.sessionId, input.sessionId)
            : undefined
        )
        .orderBy(desc(registrations.createdAt));
    }),
  adminListInvitationDeliveries: adminProcedure
    .input(z.object({ sessionId: z.number().int().positive().optional() }).optional())
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      return db.select().from(calendarInvitations).where(input?.sessionId ? eq(calendarInvitations.sessionId, input.sessionId) : undefined).orderBy(desc(calendarInvitations.updatedAt));
    }),
  adminRetryInvitation: adminProcedure
    .input(z.object({ deliveryId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const result = await db.update(calendarInvitations).set({ status: "pending", nextAttemptAt: new Date(), leaseOwner: null, leaseExpiresAt: null, lastErrorCode: null, lastErrorMessageRedacted: null }).where(and(eq(calendarInvitations.id, input.deliveryId), eq(calendarInvitations.status, "failed_retryable")));
      if (Number((result as any).affectedRows ?? 0) !== 1) throw new TRPCError({ code: "CONFLICT", message: "Only retryable invitation deliveries can be retried." });
      await recordActivationAudit(db, { actorUserId: ctx.user.id, operation: "invitation_retry", programmeId: null, correlationId: randomUUID(), outcome: "success", details: { deliveryId: input.deliveryId } });
      return { success: true };
    }),
  adminResolveInvitation: adminProcedure
    .input(z.object({ deliveryId: z.number().int().positive(), resolution: z.enum(["confirmed_by_readback", "failed_permanent", "cancelled"]), reason: z.string().trim().min(3).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const result = await db.update(calendarInvitations).set({ status: input.resolution, completionDisposition: input.resolution === "confirmed_by_readback" ? "normal" : "late_external_failure", lastErrorCode: input.resolution === "failed_permanent" ? "manual_resolution" : null, lastErrorMessageRedacted: input.reason }).where(and(eq(calendarInvitations.id, input.deliveryId), eq(calendarInvitations.status, "blocked_manual_review")));
      if (Number((result as any).affectedRows ?? 0) !== 1) throw new TRPCError({ code: "CONFLICT", message: "Only blocked manual-review deliveries can be resolved here." });
      await recordActivationAudit(db, { actorUserId: ctx.user.id, operation: "invitation_manual_resolution", programmeId: null, correlationId: randomUUID(), outcome: "success", details: { deliveryId: input.deliveryId, resolution: input.resolution, reason: input.reason } });
      return { success: true };
    }),
  adminAnalytics: adminProcedure
    .input(
      z
        .object({
          from: z.coerce.date().optional(),
          to: z.coerce.date().optional(),
          campaignSource: z.string().trim().max(120).optional(),
          campaignName: z.string().trim().max(160).optional(),
          groupBy: z
            .enum([
              "cadre",
              "county",
              "institution",
              "campaignSource",
              "campaignName",
              "referralCode",
            ])
            .default("cadre"),
        })
        .optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      const from =
        input?.from ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      const to = input?.to ?? new Date();
      const sourceClause = input?.campaignSource
        ? sql` AND r.campaignSource = ${input.campaignSource}`
        : sql``;
      const campaignClause = input?.campaignName
        ? sql` AND r.campaignName = ${input.campaignName}`
        : sql``;
      const groupByColumn = {
        cadre: "COALESCE(r.cadre, '__unresolved__')",
        county: "COALESCE(r.county, '__unknown__')",
        institution: "COALESCE(r.institution, '__unknown__')",
        campaignSource: "COALESCE(r.campaignSource, '__unknown__')",
        campaignName: "COALESCE(r.campaignName, '__unknown__')",
        referralCode: "COALESCE(r.referralCode, '__unknown__')",
      }[input?.groupBy ?? "cadre"];
      const groupBySql = sql.raw(groupByColumn);
      const grouped = rowsOf(
        await db.execute(sql`
          SELECT
            ${groupBySql} AS groupLabel,
            COUNT(*) AS registrations,
            COUNT(DISTINCT CASE WHEN r.userId IS NOT NULL THEN r.userId END) AS linkedParticipants,
            COUNT(DISTINCT CASE WHEN a.state = 'attended' AND r.userId IS NOT NULL THEN r.userId END) AS uniqueAttendees,
            COUNT(DISTINCT CASE WHEN r.interestStatus <> 'none' AND r.userId IS NOT NULL THEN r.userId END) AS interestedParticipants,
            COUNT(DISTINCT CASE WHEN e.paidKes > 0 AND r.userId IS NOT NULL THEN r.userId END) AS paidEnrolments,
            COUNT(DISTINCT CASE WHEN e.paidKes > 0 AND r.userId IS NOT NULL AND e.createdAt >= r.createdAt AND e.createdAt <= DATE_ADD(r.createdAt, INTERVAL 90 DAY) THEN r.userId END) AS paidWithin90Days,
            COUNT(DISTINCT CASE WHEN e.paidKes > 0 AND r.userId IS NOT NULL AND e.createdAt >= r.createdAt AND e.createdAt <= DATE_ADD(r.createdAt, INTERVAL 90 DAY) AND r.interestStatus <> 'none' THEN r.userId END) AS interestToPaidWithin90Days,
            COUNT(DISTINCT CASE WHEN e.paidKes > 0 AND a.state = 'attended' AND r.userId IS NOT NULL AND e.createdAt >= r.createdAt AND e.createdAt <= DATE_ADD(r.createdAt, INTERVAL 90 DAY) THEN r.userId END) AS attendanceToPaidWithin90Days,
            MIN(CASE WHEN e.paidKes > 0 AND r.userId IS NOT NULL AND e.createdAt >= r.createdAt THEN TIMESTAMPDIFF(DAY, r.createdAt, e.createdAt) END) AS timeToFirstPaymentDays,
            COUNT(DISTINCT CASE WHEN h.status = 'completed' AND hr.signedOffAt IS NOT NULL AND r.userId IS NOT NULL THEN r.userId END) AS completedTraining
          FROM codeReadyCommunityRegistrations r
          LEFT JOIN codeReadyCommunityAttendance a ON a.registrationId = r.id
          LEFT JOIN codeReadyEnrollments e ON e.userId = r.userId
          LEFT JOIN codeReadyTeamMembers tm ON tm.activeUserId = r.userId AND tm.status = 'active'
          LEFT JOIN codeReadyHandsOnDays h ON h.teamId = tm.teamId
          LEFT JOIN codeReadyHandsOnResults hr ON hr.dayId = h.id AND hr.userId = r.userId
          WHERE r.status = 'registered' AND r.createdAt >= ${from} AND r.createdAt < ${to}${sourceClause}${campaignClause}
          GROUP BY ${groupBySql}
          ORDER BY registrations DESC
        `)
      );
      const coverage = rowsOf(
        await db.execute(sql`
          SELECT
            COUNT(DISTINCT CASE WHEN r.userId IS NOT NULL THEN r.userId END) AS linkedCommunityParticipants,
            COUNT(DISTINCT CASE WHEN r.userId IS NULL THEN r.id END) AS unclaimedRegistrations,
            (SELECT COUNT(DISTINCT e2.userId) FROM codeReadyEnrollments e2 WHERE e2.paidKes > 0 AND NOT EXISTS (SELECT 1 FROM codeReadyCommunityRegistrations r2 WHERE r2.userId = e2.userId)) AS unlinkedPaidLearners,
            COUNT(DISTINCT CASE WHEN r.cadre IS NULL THEN r.id END) AS unresolvedClassifications
          FROM codeReadyCommunityRegistrations r
          WHERE r.status = 'registered' AND r.createdAt >= ${from} AND r.createdAt < ${to}${sourceClause}${campaignClause}
        `)
      );
      return {
        window: { from, to, conversionDays: 90 },
        rows: grouped.map(row => ({
          groupLabel: row.groupLabel,
          registrations: Number(row.registrations ?? 0),
          linkedParticipants: Number(row.linkedParticipants ?? 0),
          uniqueAttendees: Number(row.uniqueAttendees ?? 0),
          interestedParticipants: Number(row.interestedParticipants ?? 0),
          paidEnrolments: Number(row.paidEnrolments ?? 0),
          paidWithin90Days: Number(row.paidWithin90Days ?? 0),
          interestToPaidWithin90Days: Number(row.interestToPaidWithin90Days ?? 0),
          attendanceToPaidWithin90Days: Number(row.attendanceToPaidWithin90Days ?? 0),
          timeToFirstPaymentDays:
            row.timeToFirstPaymentDays == null ? null : Number(row.timeToFirstPaymentDays),
          completedTraining: Number(row.completedTraining ?? 0),
          paidWithin90DaysRate: Number(row.registrations ?? 0)
            ? Number(row.paidWithin90Days ?? 0) / Number(row.registrations ?? 0)
            : 0,
          interestToPaidWithin90DaysRate: Number(row.interestedParticipants ?? 0)
            ? Number(row.interestToPaidWithin90Days ?? 0) / Number(row.interestedParticipants ?? 0)
            : 0,
          attendanceToPaidWithin90DaysRate: Number(row.uniqueAttendees ?? 0)
            ? Number(row.attendanceToPaidWithin90Days ?? 0) / Number(row.uniqueAttendees ?? 0)
            : 0,
        })),
        coverage: {
          linkedCommunityParticipants: Number(coverage[0]?.linkedCommunityParticipants ?? 0),
          unclaimedRegistrations: Number(coverage[0]?.unclaimedRegistrations ?? 0),
          unlinkedPaidLearners: Number(coverage[0]?.unlinkedPaidLearners ?? 0),
          unresolvedClassifications: Number(coverage[0]?.unresolvedClassifications ?? 0),
        },
      };
    }),
  adminCreateProgramme: adminProcedure
    .input(programmeInput)
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      if (input.slug === APPROVED_PROGRAMME.slug) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Use the approved Code Ready Community activation workflow for this programme.",
        });
      }
      const [row] = await db
        .insert(programmes)
        .values({
          slug: input.slug,
          name: input.name,
          description: input.description ?? null,
          status: input.status,
          recurrenceFrequency: input.recurrenceFrequency,
          recurrenceInterval: input.recurrenceInterval,
          recurrenceWeekday: input.recurrenceWeekday ?? null,
          recurrenceDayOfMonth: input.recurrenceDayOfMonth ?? null,
          startsOn: input.startsOn ? new Date(input.startsOn) : null,
          endsOn: input.endsOn ? new Date(input.endsOn) : null,
          createdByUserId: ctx.user.id,
        })
        .$returningId();
      return { id: row.id };
    }),
  adminUpdateProgramme: adminProcedure
    .input(programmeInput.extend({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      await runCommunityWriteTransaction(db, async tx => {
        const existing = await lockProgrammeForCommunityWrite(tx, input.id);
        if (isApprovedActivationProgramme(existing)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Use the approved Code Ready Community activation workflow for this programme.",
          });
        }
        await tx
          .update(programmes)
          .set({
            slug: input.slug,
            name: input.name,
            description: input.description ?? null,
            status: input.status,
            recurrenceFrequency: input.recurrenceFrequency,
            recurrenceInterval: input.recurrenceInterval,
            recurrenceWeekday: input.recurrenceWeekday ?? null,
            recurrenceDayOfMonth: input.recurrenceDayOfMonth ?? null,
            startsOn: input.startsOn ? new Date(input.startsOn) : null,
            endsOn: input.endsOn ? new Date(input.endsOn) : null,
          })
          .where(eq(programmes.id, input.id));
      });
      return { success: true };
    }),
  adminCreateSession: adminProcedure
    .input(sessionInput)
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      return runCommunityWriteTransaction(db, async tx => {
        await lockProgrammeForCommunityWrite(tx, input.programmeId);
        const [row] = await tx
          .insert(sessions)
          .values({
            ...input,
            topic: input.topic ?? null,
            description: input.description ?? null,
            endsAt: input.endsAt ?? null,
            status: input.status ?? "scheduled",
            capacity: input.capacity ?? null,
            facilitatorUserId: input.facilitatorUserId ?? null,
            createdByUserId: ctx.user.id,
          })
          .$returningId();
        return { id: row.id };
      });
    }),
  adminUpdateSession: adminProcedure
    .input(sessionInput.extend({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      return runCommunityWriteTransaction(db, async tx => {
        const { lockedProgrammes } = await lockSessionProgrammeForCommunityWrite(tx, input.id, input.programmeId);
        if (!lockedProgrammes.has(input.programmeId)) {
          throw new SessionParentChangedError();
        }
        await tx
          .update(sessions)
          .set({
            ...input,
            id: undefined,
            topic: input.topic ?? null,
            description: input.description ?? null,
            endsAt: input.endsAt ?? null,
            status: input.status ?? "scheduled",
            capacity: input.capacity ?? null,
            facilitatorUserId: input.facilitatorUserId ?? null,
          })
          .where(eq(sessions.id, input.id));
        return { success: true };
      });
    }),
  adminMaterialize: adminProcedure
    .input(
      z.object({
        programmeId: z.number().int().positive(),
        from: z.coerce.date(),
        until: z.coerce.date(),
        weekday: z.number().int().min(0).max(6).optional(),
        startsHour: z.number().int().min(0).max(23).default(18),
        durationMinutes: z.number().int().min(15).max(720).default(90),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      return runCommunityWriteTransaction(db, async tx => {
        const p = await lockProgrammeForCommunityWrite(tx, input.programmeId);
        const made: number[] = [];
        for (
          let d = new Date(input.from);
          d <= input.until && made.length < 200;
          d.setUTCDate(d.getUTCDate() + 1)
        ) {
          const ok =
            p.recurrenceFrequency === "weekly"
              ? d.getUTCDay() === (input.weekday ?? p.recurrenceWeekday ?? 0)
              : p.recurrenceFrequency === "monthly"
                ? d.getUTCDate() === (p.recurrenceDayOfMonth ?? 1)
                : d.getTime() === input.from.getTime();
          if (!ok) continue;
          const startsAt = new Date(
            Date.UTC(
              d.getUTCFullYear(),
              d.getUTCMonth(),
              d.getUTCDate(),
              input.startsHour
            )
          );
          const occurrenceKey = startsAt.toISOString().slice(0, 10);
          const existing = await tx
            .select({ id: sessions.id })
            .from(sessions)
            .where(
              and(
                eq(sessions.programmeId, p.id),
                eq(sessions.occurrenceKey, occurrenceKey)
              )
            )
            .limit(1);
          if (!existing[0]) {
            const [r] = await tx
              .insert(sessions)
              .values({
                programmeId: p.id,
                occurrenceKey,
                startsAt,
                endsAt: new Date(
                  startsAt.getTime() + input.durationMinutes * 60000
                ),
                createdByUserId: ctx.user.id,
              })
              .$returningId();
            made.push(r.id);
          }
        }
        return { createdSessionIds: made };
      });
    }),
  adminUpdateMeet: adminProcedure
    .input(
      z.object({
        sessionId: z.number().int().positive(),
        meetUrl: z.string().url().max(512).nullable(),
        reason: z.string().max(255).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      return runCommunityWriteTransaction(db, async tx => {
        const { session } = await lockSessionProgrammeForCommunityWrite(tx, input.sessionId);
        await tx
          .update(sessions)
          .set({
            meetUrl: input.meetUrl,
            meetUpdatedAt: new Date(),
            meetUpdatedByUserId: ctx.user.id,
          })
          .where(eq(sessions.id, session.id));
        await tx.insert(meetHistory).values({
          sessionId: session.id,
          meetUrl: input.meetUrl,
          changedByUserId: ctx.user.id,
          reason: input.reason ?? null,
        });
        return { success: true };
      });
    }),
  adminSetCalendarMapping: adminProcedure
    .input(z.object({ sessionId: z.number().int().positive(), calendarId: z.string().trim().min(1).max(255), calendarEventId: z.string().trim().min(1).max(255), expectedMeetCode: z.string().trim().min(5).max(64), reason: z.string().trim().min(3).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [session] = await db.select().from(sessions).where(eq(sessions.id, input.sessionId)).limit(1);
      if (!session) throw new TRPCError({ code: "NOT_FOUND", message: "Session not found." });
      const [current] = await db.select({ maxVersion: sql<number>`COALESCE(MAX(${calendarMappings.mappingVersion}), 0)` }).from(calendarMappings).where(eq(calendarMappings.sessionId, input.sessionId));
      const mappingVersion = Number(current?.maxVersion ?? 0) + 1;
      await db.update(calendarMappings).set({ isCurrent: 0 }).where(and(eq(calendarMappings.sessionId, input.sessionId), eq(calendarMappings.isCurrent, 1)));
      const [mapping] = await db.insert(calendarMappings).values({ sessionId: input.sessionId, mappingVersion, isCurrent: 1, calendarId: input.calendarId, calendarEventId: input.calendarEventId, expectedMeetCode: input.expectedMeetCode, expectedStartsAt: session.startsAt, expectedEndsAt: session.endsAt, verificationStatus: "pending", changedByUserId: ctx.user.id, changeReason: input.reason }).$returningId();
      await recordActivationAudit(db, { actorUserId: ctx.user.id, operation: "calendar_mapping_set", programmeId: session.programmeId, sessionId: session.id, correlationId: randomUUID(), outcome: "success", details: { mappingId: mapping.id, mappingVersion } });
      return { mappingId: mapping.id, mappingVersion, verificationStatus: "pending" as const };
    }),
  adminVerifyCalendarMapping: adminProcedure
    .input(z.object({ mappingId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [mapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.id, input.mappingId)).limit(1);
      if (!mapping) throw new TRPCError({ code: "NOT_FOUND", message: "Calendar mapping not found." });
      try {
        const event = await getCommunityCalendarProvider().readEvent({ calendarId: mapping.calendarId, eventId: mapping.calendarEventId });
        assertAuthoritativeMapping({ calendarId: mapping.calendarId, calendarEventId: mapping.calendarEventId, expectedMeetCode: mapping.expectedMeetCode, expectedStartsAt: new Date(mapping.expectedStartsAt) }, event);
        await db.update(calendarMappings).set({ verificationStatus: "verified", verifiedAt: new Date(), verifiedByUserId: ctx.user.id, lastVerifiedEventEtag: event.etag ?? null, lastErrorCode: null, lastErrorMessageRedacted: null }).where(eq(calendarMappings.id, mapping.id));
        return { verified: true, etag: event.etag ?? null };
      } catch (error) {
        const redactedError = redactCalendarProviderError(error);
        console.warn("[Code Ready Calendar] mapping verification failed", {
          mappingId: mapping.id,
          diagnostic: redactedError,
        });
        await db.update(calendarMappings).set({ verificationStatus: "mismatch", lastErrorCode: "mapping_verification_failed", lastErrorMessageRedacted: redactedError }).where(eq(calendarMappings.id, mapping.id));
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Calendar event identity could not be verified; delivery remains blocked." });
      }
    }),
  adminSetAttendance: adminProcedure
    .input(
      z.object({
        registrationId: z.number().int().positive(),
        state: z.enum([
          "registered",
          "checked_in",
          "attended",
          "no_show",
          "cancelled",
        ]),
        note: z.string().max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [old] = await db
        .select({ state: attendance.state })
        .from(attendance)
        .where(eq(attendance.registrationId, input.registrationId))
        .limit(1);
      await db.insert(attendanceHistory).values({
        registrationId: input.registrationId,
        fromState: old?.state ?? null,
        toState: input.state,
        changedByUserId: ctx.user.id,
        note: input.note ?? null,
      });
      await db
        .insert(attendance)
        .values({
          registrationId: input.registrationId,
          state: input.state,
          changedByUserId: ctx.user.id,
          note: input.note ?? null,
        })
        .onDuplicateKeyUpdate({
          set: {
            state: input.state,
            changedByUserId: ctx.user.id,
            note: input.note ?? null,
            changedAt: new Date(),
          },
        });
      return { success: true };
    }),
  adminIssueAttendanceCertificates: adminProcedure
    .input(z.object({ sessionId: z.number().int().positive(), cpdPoints: z.string().regex(/^\d+(\.\d)?$/).default("1.0") }))
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [session] = await db.select().from(sessions).where(eq(sessions.id, input.sessionId)).limit(1);
      if (!session) throw new TRPCError({ code: "NOT_FOUND", message: "Session not found." });
      if (session.status !== "completed") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Mark the session completed before issuing certificates." });
      }
      const rows = await db.select({ registration: registrations, attendance: attendance })
        .from(registrations)
        .innerJoin(attendance, eq(attendance.registrationId, registrations.id))
        .where(and(eq(registrations.sessionId, input.sessionId), eq(attendance.state, "attended")));
      const eligibleRows = rows.filter(row => isEligibleCommunityCertificate({ sessionStatus: session.status, attendanceState: row.attendance.state }));
      let issued = 0;
      let emailed = 0;
      const baseUrl = process.env.PUBLIC_APP_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000";
      for (const row of eligibleRows) {
        const [existing] = await db.select().from(communityCertificates).where(eq(communityCertificates.registrationId, row.registration.id)).limit(1);
        if (existing) continue;
        const token = randomUUID() + randomUUID();
        const tokenHash = hashCommunityCertificateToken(token);
        const certificateNumber = `PR-CRC-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
        const verificationCode = `CRC-${randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
        const [created] = await db.insert(communityCertificates).values({
          registrationId: row.registration.id,
          sessionId: input.sessionId,
          certificateNumber,
          verificationCode,
          downloadTokenHash: tokenHash,
          cpdPoints: input.cpdPoints,
        }).$returningId();
        issued += 1;
        const certificateUrl = `${baseUrl}/api/code-ready-community/certificate/${token}`;
        if (row.registration.email) {
          const result = await sendEmail(row.registration.email, "code-ready-community-attendance-certificate", {
            fullName: row.registration.fullName,
            sessionTitle: session.topic ?? "Code Ready Community session",
            cpdPoints: input.cpdPoints,
            certificateUrl,
          });
          if (result.success) {
            emailed += 1;
            await db.update(communityCertificates).set({ emailedAt: new Date() }).where(eq(communityCertificates.id, created.id));
          }
        }
      }
      await recordActivationAudit(db, {
        actorUserId: ctx.user.id,
        operation: "attendance_certificates_issue",
        programmeId: session.programmeId,
        sessionId: session.id,
        correlationId: randomUUID(),
        outcome: "success",
        details: { attended: eligibleRows.length, issued, emailed, cpdPoints: input.cpdPoints },
      });
      return { success: true, attended: eligibleRows.length, issued, emailed };
    }),
  adminExport: adminProcedure
    .input(
      z.object({ sessionId: z.number().int().positive().optional() }).optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      const rows = await db
        .select({
          registrationId: registrations.id,
          sessionId: registrations.sessionId,
          fullName: registrations.fullName,
          userId: registrations.userId,
          email: registrations.email,
          phone: registrations.phone,
          professionalCategory: registrations.professionalCategory,
          cadre: registrations.cadre,
          cadreOther: registrations.cadreOther,
          cadreTaxonomyVersion: registrations.cadreTaxonomyVersion,
          county: registrations.county,
          institution: registrations.institution,
          promotionalConsent: registrations.promotionalConsent,
          status: registrations.status,
          attendance: attendance.state,
          campaignSource: registrations.campaignSource,
          campaignMedium: registrations.campaignMedium,
          campaignName: registrations.campaignName,
          referralCode: registrations.referralCode,
          interestStatus: registrations.interestStatus,
          interestAt: registrations.interestAt,
          createdAt: registrations.createdAt,
        })
        .from(registrations)
        .leftJoin(attendance, eq(attendance.registrationId, registrations.id))
        .where(
          input?.sessionId
            ? eq(registrations.sessionId, input.sessionId)
            : undefined
        )
        .orderBy(desc(registrations.createdAt));
      return {
        filename: "code-ready-community-registrations.csv",
        contentType: "text/csv",
        csv: csv(rows),
      };
    }),
  adminMeetHistory: adminProcedure
    .input(z.object({ sessionId: z.number().int().positive() }))
    .query(async ({ input }) =>
      dbOrThrow(await getDb())
        .select()
        .from(meetHistory)
        .where(eq(meetHistory.sessionId, input.sessionId))
        .orderBy(desc(meetHistory.changedAt))
    ),
});
