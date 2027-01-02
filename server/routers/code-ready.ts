import { z } from "zod";
import { and, asc, desc, eq, gte, like, sql } from "drizzle-orm";
import { randomInt, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { adminProcedure, protectedProcedure, router, publicProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { assertTrainingWorkspaceOrAdmin } from "../lib/training-workspace-guard";
import { codeReadyEnrollments, codeReadyPaymentEntries, codeReadyEnrolmentSnapshots, codeReadyTeamSessions, codeReadyTeams, codeReadyEvents, codeReadyAclsBridges, codeReadyAclsBridgeAttempts, institutionalAccounts, users } from "../../drizzle/schema";
import { SPONSOR_REFERENCE_PREFIX, sponsorInstitutionId, sponsoredByLabel } from "@shared/code-ready-sponsor";
import {
  CodeReadyError,
  codeReadyTeamsEnabled,
  createTeam,
  creditPayment,
  getActiveMembership,
  seatsTaken,
  getPaidKes,
  joinOrRemember,
  leaveTeam,
  listOpenTeams,
  colleagueView,
  ensureTeamFor,
  memberIds,
  myTeamView,
  pullInColleagues,
  renameTeam,
  takeSeat,
  teamPreview,
} from "../lib/code-ready-teams";
import { applyMove, applyMoveAll, previewMove } from "../lib/code-ready-move";
import { carryNewMoney, invitedUserIds, inviteToSwitch, switchOffer, switchToCodeReady } from "../lib/code-ready-switch";
import { resolveTeamPlace, wardsForFacility } from "../lib/code-ready-team-place";
import { codeReadyLockedMessage, codeReadyOpened } from "../lib/code-ready-access";
import { sendWelcomeNote } from "../lib/code-ready-welcome";
import { pendingTeamUpdates, sendTeamUpdateNote, sendTeamUpdatesToAll } from "../lib/code-ready-team-update";
import { buildFounderTeams } from "../lib/code-ready-teams";
import { applyGrandfather, previewGrandfather } from "../lib/code-ready-grandfather";
import { pendingGrandfatherNotes, sendGrandfatherNotes } from "../lib/code-ready-grandfather-note";
import { backfillColleagueCredits, firstNameOf, rewardSummary } from "../lib/code-ready-reward";
import { codeReadyPaymentStatus, startCodeReadyPayment } from "../lib/code-ready-checkout";
import { readCodeReadyReconciliation } from "../lib/code-ready-reconciliation";
import { readCodeReadySponsorships } from "../lib/code-ready-sponsorship";
import { updateParticipantProfile } from "../lib/code-ready-participant-profile";
import { createPaidEnrolmentSnapshot } from "../lib/code-ready-enrolment-snapshots";
import { cardPrices, setCardRate } from "../lib/code-ready-rate";
import { adminCardOrders, cardOrderStatus, markCardIssued, myCardOrders, startCardOrder } from "../lib/code-ready-cards";
import { countQualifiedReferrals, referralCodeForUser, userIdFromReferralCode, REFERRALS_FOR_NRP, REFERRALS_FOR_PALS } from "../lib/complete-four-referrals";
import { getCompleteFourSteps } from "../lib/complete-four";
import { readFunnel, readReferrals } from "../lib/code-ready-funnel";
import { hasIerp, hasNerp, oldSignUpsClosed } from "../lib/code-ready-launch";
import {
  adminHandsOnOverview, canReview, dayVideos, handsOnDayDetail, instructorDays, learnerSteps, liftInstructorHold, markInstructorPaid,
  myHandsOnDay, recordReview, requestHandsOnDay, reviewQueue, saveAssessment, scheduleHandsOnDay, setDayStatus, signOffLearner,
} from "../lib/code-ready-handson";
import { publicTeamReadiness, teamReadinessFor } from "../lib/code-ready-readiness";
import { canChooseCard, CARD_CHOICE_MESSAGES, movedPayment } from "@shared/code-ready-move";
import { BLS_ONLY_TOTAL_KES, CODE_READY_TOTAL_KES, paidStage, unlockedFeatures, blsOnlyStage, blsOnlyUnlockedFeatures, nextBlsOnlyStep, nextStep, moveLegacyLearner } from "@shared/code-ready-pricing";
import { TEAM_MIN_FOR_ROOM, handsOnBookable, isTeamCode, normaliseTeamCode, pickOpenTeam, teamFillLine, type TeamMode } from "@shared/code-ready-teams";
import { TEAM_ROOM_CODE_ALPHABET, TEAM_ROOM_ROLES, teamRoomScenarios } from "@shared/acls-team-room";
import type { AdultAclsScenarioId } from "@shared/adult-acls-simulation-world";
import { storageGet, storagePut } from "../storage";

const code = z.string().transform(normaliseTeamCode).refine(isTeamCode, "That is not a team code");
const mode = z.enum(["ward", "open_local", "open_online"]);

/** Turns a rules failure into a clean tRPC error; anything else is a real fault and is left to surface. */
async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof CodeReadyError) {
      const trpcCode = e.block === "not_found" ? "NOT_FOUND" : e.block === "not_organiser" ? "FORBIDDEN" : e.block === "bad_request" ? "BAD_REQUEST" : "CONFLICT";
      throw new TRPCError({ code: trpcCode, message: e.message });
    }
    throw e;
  }
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

const learnerProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  assertTrainingWorkspaceOrAdmin(ctx.user);
  if (!codeReadyTeamsEnabled(ctx.user)) throw new TRPCError({ code: "NOT_FOUND", message: "Code Ready teams are not open yet." });
  return next();
});

const newRoomCode = () => Array.from({ length: 6 }, () => TEAM_ROOM_CODE_ALPHABET[randomInt(TEAM_ROOM_CODE_ALPHABET.length)]).join("");

const ACLS_BRIDGE_PASS_MARK = 70;
const MAX_ACLS_BRIDGE_FILE_BYTES = 10 * 1024 * 1024;
const ACLS_BRIDGE_EXTERNAL_COURSE_URL = process.env.CODE_READY_ACLS_BRIDGE_URL || "https://elearning.heart.org/";
const bridgeWeakArea = z.enum(["rhythm_recognition", "pharmacology", "general_concepts", "other"]);

async function requireAclsBridgeLearner(db: any, userId: number) {
  const [enrolment] = await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  const sponsorship = await readCodeReadySponsorships(db, userId);
  const effectivePaidKes = Math.min(CODE_READY_TOTAL_KES, Number(enrolment?.paidKes ?? 0) + sponsorship.sponsoredKes);
  if (!enrolment || (effectivePaidKes < 1000 && (enrolment.openedStage ?? 0) < 1)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Complete Stage 1/BLS first. The ACLS preparation bridge opens while you save for the KES 2,000 Stage 2 payment." });
  }
  return enrolment;
}

function decodeBridgeFile(file: { fileName: string; contentType: "application/pdf" | "image/jpeg" | "image/png"; dataBase64: string }) {
  const bytes = Buffer.from(file.dataBase64.replace(/^data:[^;]+;base64,/, ""), "base64");
  if (!bytes.length || bytes.length > MAX_ACLS_BRIDGE_FILE_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "Each evidence file must be between 1 byte and 10 MB." });
  return { bytes, safeName: file.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180) };
}

function parseWeakAreas(value: string | null): string[] {
  if (!value) return [];
  try { return z.array(bridgeWeakArea).parse(JSON.parse(value)); } catch { return []; }
}

export const codeReadyRouter = router({
  /** Bonus progress for current Code Ready learners; qualifying referrals require the existing paid threshold. */
  bonusStatus: learnerProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const [enrolment] = await db.select({ id: codeReadyEnrollments.id }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, ctx.user.id)).limit(1);
    if (!enrolment) return { referrals: 0, forPals: REFERRALS_FOR_PALS, forNrp: REFERRALS_FOR_NRP, steps: [] };
    const [{ steps }, referrals] = await Promise.all([
      getCompleteFourSteps(db, ctx.user.id),
      countQualifiedReferrals(db, ctx.user.id),
    ]);
    return { referrals, forPals: REFERRALS_FOR_PALS, forNrp: REFERRALS_FOR_NRP, steps };
  }),

  /** Where the learner stands: what they have paid, which step is next, and their team. */
  me: learnerProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const [seat] = await db.select({ reference: codeReadyPaymentEntries.reference }).from(codeReadyPaymentEntries)
      .where(and(eq(codeReadyPaymentEntries.userId, ctx.user.id), like(codeReadyPaymentEntries.reference, `${SPONSOR_REFERENCE_PREFIX}%`))).limit(1);
    const sponsorId = seat ? sponsorInstitutionId(seat.reference) : null;
    const [sponsor] = sponsorId ? await db.select({ name: institutionalAccounts.companyName }).from(institutionalAccounts).where(eq(institutionalAccounts.id, sponsorId)).limit(1) : [];
    const sponsoredBy = sponsoredByLabel(sponsor?.name);
    const read = async () => (await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, ctx.user.id)).limit(1))[0];
    let enrolment = await read();
    // A payment still in flight on the old page when they switched is picked up here.
    if (enrolment?.movedAt && (await carryNewMoney(db, ctx.user.id))) enrolment = await read();
    const paidKes = enrolment?.paidKes ?? 0;
    const sponsorship = await readCodeReadySponsorships(db, ctx.user.id);
    const sponsoredKes = sponsorship.sponsoredKes;
    const effectivePaidKes = Math.min(CODE_READY_TOTAL_KES, paidKes + sponsoredKes);
    const openedStage = enrolment?.openedStage ?? 0;
    const pathway = enrolment?.pathway ?? "code_ready";
    const bridgeEligible = pathway === "code_ready" && !!enrolment && (effectivePaidKes >= 1000 || openedStage >= 1);
    const [bridge] = bridgeEligible
      ? await db.select().from(codeReadyAclsBridges).where(eq(codeReadyAclsBridges.userId, ctx.user.id)).limit(1)
      : [];
    const bridgeAttempts = bridge
      ? await db.select().from(codeReadyAclsBridgeAttempts).where(eq(codeReadyAclsBridgeAttempts.bridgeId, bridge.id)).orderBy(desc(codeReadyAclsBridgeAttempts.attemptNumber))
      : [];
    // Their old deal is intact, so it is priced at the reference rate, never a later dollar rate.
    const legacy = enrolment?.movedAt
      ? { from: enrolment.movedFrom, keepsAclsCard: enrolment.keepsAclsCard ?? true, cardBought: !!enrolment.aclsCardBoughtAt, pay: movedPayment({ paidKes, keepsAclsCard: enrolment.keepsAclsCard ?? true, openedStage }), ...moveLegacyLearner({ paidKes, keepsAclsCard: enrolment.keepsAclsCard ?? true, alreadyOpenedStage: openedStage }) }
      : null;
    const reconciliation = await readCodeReadyReconciliation(db, ctx.user.id);
    const team = await myTeamView(db, ctx.user.id);
    const features = pathway === "bls_only"
      ? blsOnlyUnlockedFeatures(effectivePaidKes)
      : unlockedFeatures(effectivePaidKes, { alreadyOpenedStage: openedStage, cohortHandsOnReady: team ? handsOnBookable(team.members.map((m: { paidKes: number }) => m.paidKes)).ready : false });
    return {
      enrolled: !!enrolment,
      paidKes,
      sponsoredKes,
      effectivePaidKes,
      sponsorships: sponsorship.sponsorships,
      pathway,
      totalKes: pathway === "bls_only" ? BLS_ONLY_TOTAL_KES : CODE_READY_TOTAL_KES,
      sponsoredBy,
      stage: pathway === "bls_only" ? blsOnlyStage(effectivePaidKes) : Math.max(paidStage(effectivePaidKes), openedStage),
      legacy,
      reconciliation,
      features,
      nextStep: pathway === "bls_only" ? nextBlsOnlyStep(effectivePaidKes)?.wording ?? null : nextStep(effectivePaidKes)?.wording ?? null,
      aclsBridge: bridgeEligible ? {
        passMark: ACLS_BRIDGE_PASS_MARK,
        unlimitedAttempts: true,
        externalCourseUrl: ACLS_BRIDGE_EXTERNAL_COURSE_URL,
        nextPaymentKes: effectivePaidKes < 3000 ? Math.max(0, 3000 - effectivePaidKes) : null,
        status: bridge?.status ?? "not_started",
        externalEmail: bridge?.externalEmail ?? null,
        videoPreworkCompleted: !!bridge?.videoPreworkCompletedAt,
        selfAssessmentStarted: !!bridge?.selfAssessmentStartedAt,
        attempts: bridgeAttempts.map(a => ({ id: a.id, attemptNumber: a.attemptNumber, score: a.score, passMark: a.passThreshold, passed: a.score >= a.passThreshold, weakAreas: parseWeakAreas(a.weakAreas), status: a.status, hasScoreEvidence: !!a.scoreEvidenceKey, hasCompletionEvidence: !!a.completionEvidenceKey, createdAt: a.createdAt })),
      } : null,
      team,
      colleagues: await colleagueView(db, ctx.user.id, !!team, team?.team.id),
      refCode: referralCodeForUser(ctx.user.id),
      firstName: await firstNameOf(db, ctx.user.id),
      rewards: await rewardSummary(db, ctx.user.id),
      teamLine: team ? teamFillLine(team.members.length) : null,
      handsOn: team ? handsOnBookable(team.members.map((m: { paidKes: number }) => m.paidKes)) : null,
    };
  }),

  /** Start or update free ACLS preparation while the learner saves for Stage 2. */
  startAclsBridge: learnerProcedure
    .input(z.object({
      externalEmail: z.string().trim().email().max(320).optional(),
      videoPreworkCompleted: z.boolean().optional(),
      selfAssessmentStarted: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const enrolment = await requireAclsBridgeLearner(db, ctx.user.id);
      const [existing] = await db.select().from(codeReadyAclsBridges).where(eq(codeReadyAclsBridges.userId, ctx.user.id)).limit(1);
      const values = {
        externalEmail: input.externalEmail ?? existing?.externalEmail ?? null,
        videoPreworkCompletedAt: input.videoPreworkCompleted ? new Date() : existing?.videoPreworkCompletedAt ?? null,
        selfAssessmentStartedAt: input.selfAssessmentStarted ? new Date() : existing?.selfAssessmentStartedAt ?? null,
        status: existing?.status === "accepted" ? "accepted" as const : "in_progress" as const,
      };
      if (existing) await db.update(codeReadyAclsBridges).set(values).where(eq(codeReadyAclsBridges.id, existing.id));
      else await db.insert(codeReadyAclsBridges).values({ userId: ctx.user.id, codeReadyEnrollmentId: enrolment.id, ...values });
      return { ok: true, message: "Your free ACLS preparation bridge is saved. It does not replace the KES 2,000 Stage 2 payment." };
    }),

  /** Record every external self-assessment attempt; attempts are intentionally unlimited. */
  submitAclsBridgeAttempt: learnerProcedure
    .input(z.object({
      externalEmail: z.string().trim().email().max(320).optional(),
      score: z.number().int().min(0).max(100),
      weakAreas: z.array(bridgeWeakArea).max(4).default([]),
      idempotencyKey: z.string().trim().min(8).max(128),
      videoPreworkCompleted: z.boolean().default(false),
      selfAssessmentStarted: z.boolean().default(true),
      documents: z.array(z.object({
        documentType: z.enum(["score", "completion"]),
        fileName: z.string().trim().min(1).max(255),
        contentType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
        dataBase64: z.string().min(1).max(20_000_000),
      })).max(2).default([]),
    }).superRefine((value, ctx) => {
      const types = value.documents.map(d => d.documentType);
      if (new Set(types).size !== types.length) ctx.addIssue({ code: "custom", message: "Upload each evidence type at most once." });
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const enrolment = await requireAclsBridgeLearner(db, ctx.user.id);
      let [bridge] = await db.select().from(codeReadyAclsBridges).where(eq(codeReadyAclsBridges.userId, ctx.user.id)).limit(1);
      if (!bridge) {
        await db.insert(codeReadyAclsBridges).values({ userId: ctx.user.id, codeReadyEnrollmentId: enrolment.id, externalEmail: input.externalEmail ?? null, status: "in_progress" });
        [bridge] = await db.select().from(codeReadyAclsBridges).where(eq(codeReadyAclsBridges.userId, ctx.user.id)).limit(1);
      }
      if (!bridge) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Could not create ACLS Bridge record." });
      const [duplicate] = await db.select().from(codeReadyAclsBridgeAttempts).where(eq(codeReadyAclsBridgeAttempts.idempotencyKey, input.idempotencyKey)).limit(1);
      if (duplicate) return { attemptId: duplicate.id, attemptNumber: duplicate.attemptNumber, passed: duplicate.score >= duplicate.passThreshold, duplicate: true };

      const files: { scoreEvidenceKey?: string; scoreEvidenceFileName?: string; completionEvidenceKey?: string; completionEvidenceFileName?: string } = {};
      for (const document of input.documents) {
        const decoded = decodeBridgeFile(document);
        const key = `code-ready/acls-bridge/${ctx.user.id}/${bridge.id}/${document.documentType}/${randomUUID()}-${decoded.safeName}`;
        const stored = await storagePut(key, decoded.bytes, document.contentType);
        if (document.documentType === "score") { files.scoreEvidenceKey = stored.key; files.scoreEvidenceFileName = document.fileName; }
        else { files.completionEvidenceKey = stored.key; files.completionEvidenceFileName = document.fileName; }
      }
      const [latest] = await db.select({ attemptNumber: codeReadyAclsBridgeAttempts.attemptNumber }).from(codeReadyAclsBridgeAttempts).where(eq(codeReadyAclsBridgeAttempts.bridgeId, bridge.id)).orderBy(desc(codeReadyAclsBridgeAttempts.attemptNumber)).limit(1);
      const attemptNumber = (latest?.attemptNumber ?? 0) + 1;
      await db.insert(codeReadyAclsBridgeAttempts).values({ bridgeId: bridge.id, userId: ctx.user.id, attemptNumber, score: input.score, passThreshold: ACLS_BRIDGE_PASS_MARK, weakAreas: JSON.stringify(input.weakAreas), idempotencyKey: input.idempotencyKey, ...files });
      await db.update(codeReadyAclsBridges).set({ externalEmail: input.externalEmail ?? bridge.externalEmail, videoPreworkCompletedAt: input.videoPreworkCompleted ? new Date() : bridge.videoPreworkCompletedAt, selfAssessmentStartedAt: input.selfAssessmentStarted ? new Date() : bridge.selfAssessmentStartedAt, status: "submitted", lastSubmittedAt: new Date() }).where(eq(codeReadyAclsBridges.id, bridge.id));
      const [saved] = await db.select({ id: codeReadyAclsBridgeAttempts.id }).from(codeReadyAclsBridgeAttempts).where(eq(codeReadyAclsBridgeAttempts.idempotencyKey, input.idempotencyKey)).limit(1);
      return { attemptId: saved?.id ?? null, attemptNumber, passed: input.score >= ACLS_BRIDGE_PASS_MARK, passMark: ACLS_BRIDGE_PASS_MARK, unlimitedAttempts: true, duplicate: false };
    }),

  /** Admin-only review queue; external evidence remains separate from paid ACLS competence. */
  aclsBridgeReviewQueue: adminProcedure.query(async () => {
    const db = await requireDb();
    return db.select().from(codeReadyAclsBridgeAttempts).where(eq(codeReadyAclsBridgeAttempts.status, "submitted")).orderBy(asc(codeReadyAclsBridgeAttempts.createdAt));
  }),

  aclsBridgeEvidence: adminProcedure
    .input(z.object({ attemptId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = await requireDb();
      const [attempt] = await db.select().from(codeReadyAclsBridgeAttempts).where(eq(codeReadyAclsBridgeAttempts.id, input.attemptId)).limit(1);
      if (!attempt) throw new TRPCError({ code: "NOT_FOUND", message: "ACLS Bridge attempt not found." });
      return {
        attemptId: attempt.id,
        score: attempt.score,
        passMark: attempt.passThreshold,
        scoreEvidence: attempt.scoreEvidenceKey ? { fileName: attempt.scoreEvidenceFileName, ...(await storageGet(attempt.scoreEvidenceKey)) } : null,
        completionEvidence: attempt.completionEvidenceKey ? { fileName: attempt.completionEvidenceFileName, ...(await storageGet(attempt.completionEvidenceKey)) } : null,
      };
    }),

  reviewAclsBridgeAttempt: adminProcedure
    .input(z.object({ attemptId: z.number().int().positive(), decision: z.enum(["accepted", "revision_requested"]), note: z.string().trim().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [attempt] = await db.select().from(codeReadyAclsBridgeAttempts).where(eq(codeReadyAclsBridgeAttempts.id, input.attemptId)).limit(1);
      if (!attempt) throw new TRPCError({ code: "NOT_FOUND", message: "ACLS Bridge attempt not found." });
      await db.update(codeReadyAclsBridgeAttempts).set({ status: input.decision }).where(eq(codeReadyAclsBridgeAttempts.id, input.attemptId));
      await db.update(codeReadyAclsBridges).set({ status: input.decision, reviewedAt: new Date(), reviewedByUserId: ctx.user.id, reviewerNote: input.note ?? null }).where(eq(codeReadyAclsBridges.id, attempt.bridgeId));
      return { ok: true, decision: input.decision };
    }),

  /** Whether the learner's team is Code Ready, and which of the four checks are still open. */
  readiness: learnerProcedure.query(async ({ ctx }) => teamReadinessFor(await requireDb(), ctx.user.id)),

  /** A learner moved from NERP or IERP keeps the ACLS card by default and may drop it until it is bought. */
  setCardChoice: learnerProcedure.input(z.object({ keep: z.boolean() })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const [e] = await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, ctx.user.id)).limit(1);
    const can = canChooseCard({ movedFromLegacy: !!e?.movedAt, cardBought: !!e?.aclsCardBoughtAt, dropping: !input.keep, paidKes: e?.paidKes ?? 0 });
    if (!can.ok) throw new TRPCError({ code: "CONFLICT", message: CARD_CHOICE_MESSAGES[can.block] });
    await db.update(codeReadyEnrollments).set({ keepsAclsCard: input.keep }).where(eq(codeReadyEnrollments.userId, ctx.user.id));
    await db.insert(codeReadyEvents).values({ teamId: null, userId: ctx.user.id, kind: input.keep ? "card_kept" : "card_dropped" });
    return { keepsAclsCard: input.keep };
  }),

  /** For a NERP or IERP learner: whether they can switch, and what it would mean. Null for everyone else. */
  switchOffer: learnerProcedure.query(async ({ ctx }) => switchOffer(await requireDb(), ctx.user)),

  /** The learner moves themselves into Code Ready, keeping or dropping the AHA ACLS card. */
  switch: learnerProcedure.input(z.object({ keepsAclsCard: z.boolean() })).mutation(async ({ ctx, input }) => guard(async () => switchToCodeReady(await requireDb(), ctx.user, input.keepsAclsCard))),

  /** The public page and the signed-in home. CODE_READY_PAGES_OPEN=false hides them again. */
  pagesOpen: publicProcedure.query(({ ctx }) => ({ open: process.env.CODE_READY_PAGES_OPEN !== "false" || ctx.user?.role === "admin" })),

  /** Selects the learner's journey once; both journeys keep the same account, ledger and dashboard. */
  choosePathway: learnerProcedure
    .input(z.object({ pathway: z.enum(["code_ready", "bls_only"]) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [existing] = await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, ctx.user.id)).limit(1);
      if (existing?.pathway === "bls_only" && input.pathway === "code_ready") {
        await db.update(codeReadyEnrollments).set({ pathway: "code_ready" }).where(eq(codeReadyEnrollments.id, existing.id));
        return { pathway: "code_ready" as const, upgraded: true as const };
      }
      if (existing?.paidKes || existing?.openedStage) {
        if (existing.pathway !== input.pathway) throw new TRPCError({ code: "CONFLICT", message: "Your pathway cannot be changed after payment or access has opened. BLS-only can only be upgraded to Code Ready." });
        return { pathway: existing.pathway };
      }
      if (!existing) {
        await db.insert(codeReadyEnrollments).values({ userId: ctx.user.id, source: "direct", pathway: input.pathway });
      } else {
        await db.update(codeReadyEnrollments).set({ pathway: input.pathway }).where(eq(codeReadyEnrollments.id, existing.id));
      }
      return { pathway: input.pathway };
    }),

  /** Which closed programmes this visitor is already in, so their old pages keep working for them. */
  oldProgrammes: publicProcedure.query(async ({ ctx }) => {
    if (!oldSignUpsClosed() || ctx.user?.role === "admin") return { open: true, nerp: true, ierp: true };
    if (!ctx.user) return { open: false, nerp: false, ierp: false };
    const db = await requireDb();
    return { open: false, nerp: await hasNerp(db, ctx.user.id), ierp: await hasIerp(db, ctx.user.id) };
  }),

  /** Public: each AHA card add-on in dollars with today's shillings. */
  cardPrices: publicProcedure.query(async () => cardPrices(await getDb())),

  orderCard: learnerProcedure
    .input(z.object({ card: z.enum(["bls", "acls", "pals"]), phoneNumber: z.string().trim().min(9).max(16) }))
    .mutation(async ({ ctx, input }) => guard(async () => startCardOrder(await requireDb(), ctx.user.id, input))),

  cardOrderStatus: learnerProcedure
    .input(z.object({ orderId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => guard(async () => cardOrderStatus(await requireDb(), ctx.user.id, input.orderId))),

  myCards: learnerProcedure.query(async ({ ctx }) => myCardOrders(await requireDb(), ctx.user.id)),

  adminCardOrders: adminProcedure.query(async () => adminCardOrders(await requireDb())),

  adminMarkCardIssued: adminProcedure
    .input(z.object({ orderId: z.number().int().positive() }))
    .mutation(async ({ input }) => markCardIssued(await requireDb(), input.orderId)),

  adminSetCardRate: adminProcedure
    .input(z.object({ kesPerUsd: z.number().min(50).max(500), palsAvailable: z.boolean() }))
    .mutation(async ({ input }) => setCardRate(await requireDb(), { kesPerUsd: input.kesPerUsd, palsAvailable: input.palsAvailable })),

  /** Sends the M-Pesa prompt: the next step by default, or a larger amount up to the balance. */
  pay: learnerProcedure
    .input(z.object({ phoneNumber: z.string().trim().min(9).max(16), amountKes: z.number().int().positive().max(100_000).optional() }))
    .mutation(async ({ ctx, input }) => guard(async () => startCodeReadyPayment(await requireDb(), ctx.user.id, { phoneNumber: input.phoneNumber, amountKes: input.amountKes }))),

  paymentStatus: learnerProcedure
    .input(z.object({ paymentId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => guard(async () => codeReadyPaymentStatus(await requireDb(), ctx.user.id, input.paymentId))),

  /** Confirms the paid learner's current profile and records an immutable paid-entry snapshot. */
  confirmParticipantProfile: learnerProcedure
    .input(z.object({
      cadre: z.string().trim().min(1).max(128),
      cadreOther: z.string().trim().max(128).optional(),
      county: z.string().trim().max(120).optional(),
      affiliationStatus: z.enum(["not_provided", "not_affiliated", "self_declared"]),
      affiliationLabel: z.string().trim().max(255).optional(),
      kmhflFacilityId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => guard(async () => {
      const db = await requireDb();
      const [enrolment] = await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, ctx.user.id)).limit(1);
      const sponsorship = await readCodeReadySponsorships(db, ctx.user.id);
      const effectivePaidKes = Math.min(CODE_READY_TOTAL_KES, Number(enrolment?.paidKes ?? 0) + sponsorship.sponsoredKes);
      if (!enrolment || effectivePaidKes <= 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Receive your first Code Ready payment or sponsorship before confirming your participant profile." });
      const profile = await updateParticipantProfile({
        userId: ctx.user.id,
        actorUserId: ctx.user.id,
        changeSource: "paid_enrolment",
        changeReason: "Participant confirmed profile for paid Code Ready enrolment.",
        cadre: input.cadre,
        cadreOther: input.cadreOther,
        cadreTaxonomyVersion: "cpd-v1",
        county: input.county,
        affiliationStatus: input.affiliationStatus,
        affiliationLabel: input.affiliationLabel,
        kmhflFacilityId: input.kmhflFacilityId,
      });
      const [previousSnapshot] = await db.select({ id: codeReadyEnrolmentSnapshots.id })
        .from(codeReadyEnrolmentSnapshots)
        .where(eq(codeReadyEnrolmentSnapshots.codeReadyEnrollmentId, enrolment.id))
        .orderBy(desc(codeReadyEnrolmentSnapshots.confirmedAt)).limit(1);
      const snapshotId = await createPaidEnrolmentSnapshot({
        userId: ctx.user.id,
        codeReadyEnrollmentId: enrolment.id,
        snapshotType: previousSnapshot ? "profile_refresh" : "initial_enrolment",
        sourceRoute: "direct_paid",
        profileRevisionId: profile.revision?.id ?? null,
        cadre: input.cadre,
        cadreOther: input.cadreOther,
        cadreTaxonomyVersion: "cpd-v1",
        county: input.county,
        affiliationStatus: input.affiliationStatus,
        affiliationLabel: input.affiliationLabel,
        kmhflFacilityId: input.kmhflFacilityId,
        facilityNameSnapshot: input.affiliationLabel,
        confirmedByUserId: ctx.user.id,
      });
      return { profileRevisionId: profile.revision?.id ?? null, snapshotId };
    })),

  /** What anyone holding a link may see about a team. */
  preview: learnerProcedure.input(z.object({ code })).query(async ({ input }) => guard(async () => teamPreview(await requireDb(), input.code))),

  createTeam: learnerProcedure
    .input(z.object({ name: z.string().trim().min(2).max(120), facilityId: z.number().int().positive().optional(), wardName: z.string().trim().max(160).optional(), county: z.string().trim().max(80).optional(), mode }))
    .mutation(async ({ ctx, input }) => guard(async () => {
      const db = await requireDb();
      return createTeam(db, ctx.user.id, { ...(await resolveTeamPlace(db, input)), mode: input.mode as TeamMode });
    })),

  wards: learnerProcedure
    .input(z.object({ facilityId: z.number().int().positive().optional() }))
    .query(async ({ input }) => guard(async () => wardsForFacility(await requireDb(), input.facilityId))),

  /** Makes the learner's own team ("Rachel's team") real now and brings in anyone who already followed their link. */
  startMyTeam: learnerProcedure.mutation(async ({ ctx }) => guard(async () => {
    const db = await requireDb();
    const made = await ensureTeamFor(db, ctx.user.id);
    await pullInColleagues(db, ctx.user.id);
    return { teamId: made.teamId, code: made.code };
  })),

  renameTeam: learnerProcedure.input(z.object({ name: z.string().max(80) })).mutation(async ({ ctx, input }) => guard(async () => renameTeam(await requireDb(), ctx.user.id, input.name))),

  /** Public: whether a team is Code Ready right now, by its code. First names only. */
  publicReadiness: publicProcedure.input(z.object({ code: z.string().regex(/^[0-9a-zA-Z]{3,16}$/) })).query(async ({ input }) => publicTeamReadiness(await requireDb(), input.code)),

  /** Public: who a shared link came from, by first name only, so the landing page can say so. */
  inviter: publicProcedure.input(z.object({ ref: z.string().regex(/^[0-9a-zA-Z]{3,12}$/) })).query(async ({ input }) => {
    const id = userIdFromReferralCode(input.ref);
    if (!id) return null;
    const db = await requireDb();
    const first = await firstNameOf(db, id);
    // How many people are already in the sharer's team, a number only: it tells the visitor they would not be the first.
    const m = await getActiveMembership(db, id);
    const teamSize = m ? await seatsTaken(db, m.teamId) : 0;
    return { firstName: first, teamSize };
  }),

  /** Join by link. If the first payment is not in yet, the team is remembered and joined when the payment lands. */
  join: learnerProcedure.input(z.object({ code })).mutation(async ({ ctx, input }) => guard(async () => {
    const db = await requireDb();
    const joined = await joinOrRemember(db, ctx.user.id, input.code);
    if (joined.joined) await pullInColleagues(db, ctx.user.id);
    return joined;
  })),

  move: learnerProcedure.input(z.object({ code })).mutation(async ({ ctx, input }) => guard(async () => takeSeat(await requireDb(), ctx.user.id, input.code, true))),

  leave: learnerProcedure.mutation(async ({ ctx }) => guard(async () => leaveTeam(await requireDb(), ctx.user.id))),

  /** Open teams a solo learner could join, nearest first. */
  openTeams: learnerProcedure.input(z.object({ county: z.string().trim().max(80).optional() }).optional()).query(async ({ input }) => {
    const db = await requireDb();
    const teams = await listOpenTeams(db, input?.county ?? null);
    return teams.map(({ id: _id, createdAtMs: _c, ...t }) => t);
  }),

  /** One tap for a learner with no colleagues: the best open team near them, or online. */
  joinOpenTeam: learnerProcedure.input(z.object({ county: z.string().trim().max(80).optional() }).optional()).mutation(async ({ ctx, input }) =>
    guard(async () => {
      const db = await requireDb();
      const teams = await listOpenTeams(db, null);
      const pick = pickOpenTeam(teams, input?.county ?? null);
      if (!pick) throw new CodeReadyError("not_found", "No open team has a seat right now. You can start one and others will find it.");
      return joinOrRemember(db, ctx.user.id, pick.code);
    })),

  /** Organiser books a simulation time for the team. */
  scheduleSession: learnerProcedure
    .input(z.object({ scheduledFor: z.coerce.date(), scenarioId: z.string().max(64).optional() }))
    .mutation(async ({ ctx, input }) =>
      guard(async () => {
        const db = await requireDb();
        const view = await myTeamView(db, ctx.user.id);
        if (!view) throw new CodeReadyError("not_found", "You are not in a team.");
        if (view.team.organiserUserId !== ctx.user.id) throw new CodeReadyError("not_organiser", "Only the team organiser books simulation times.");
        if (view.members.length < TEAM_MIN_FOR_ROOM) throw new CodeReadyError("bad_request", `A simulation room needs at least ${TEAM_MIN_FOR_ROOM} people in the team.`);
        if (input.scheduledFor.getTime() < Date.now() - 60_000) throw new CodeReadyError("bad_request", "Pick a time in the future.");
        if (input.scenarioId && !teamRoomScenarios().includes(input.scenarioId as AdultAclsScenarioId)) throw new CodeReadyError("bad_request", "That case is not available for team play.");
        await db.insert(codeReadyTeamSessions).values({ teamId: view.team.id, scheduledFor: input.scheduledFor, scenarioId: input.scenarioId ?? null, createdByUserId: ctx.user.id });
        await db.insert(codeReadyEvents).values({ teamId: view.team.id, userId: ctx.user.id, kind: "session_scheduled", detail: input.scheduledFor.toISOString() });
        return { ok: true as const };
      })),

  mySessions: learnerProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const m = await getActiveMembership(db, ctx.user.id);
    if (!m) return [];
    return db
      .select({ id: codeReadyTeamSessions.id, scheduledFor: codeReadyTeamSessions.scheduledFor, scenarioId: codeReadyTeamSessions.scenarioId, roomCode: codeReadyTeamSessions.roomCode, status: codeReadyTeamSessions.status })
      .from(codeReadyTeamSessions)
      .where(and(eq(codeReadyTeamSessions.teamId, m.teamId), gte(codeReadyTeamSessions.scheduledFor, sql`(NOW() - INTERVAL 1 DAY)`)))
      .orderBy(asc(codeReadyTeamSessions.scheduledFor))
      .limit(20);
  }),

  /** Opens the simulation room for a booked session. The room code stays private to the team (see acls-team join). */
  openSessionRoom: learnerProcedure
    .input(z.object({ sessionId: z.number().int().positive(), role: z.enum(TEAM_ROOM_ROLES) }))
    .mutation(async ({ ctx, input }) =>
      guard(async () => {
        const db = await requireDb();
        const m = await getActiveMembership(db, ctx.user.id);
        const [s] = await db.select().from(codeReadyTeamSessions).where(eq(codeReadyTeamSessions.id, input.sessionId)).limit(1);
        if (!m || !s || s.teamId !== m.teamId) throw new CodeReadyError("not_found", "That session is not one of your team's.");
        if (s.status === "cancelled") throw new CodeReadyError("bad_request", "That session was cancelled.");
        if (ctx.user.role !== "admin") {
          const opened = await codeReadyOpened(db, ctx.user.id);
          if (!opened.features.includes("acls_team_simulations")) throw new CodeReadyError("bad_request", codeReadyLockedMessage(opened.paidKes));
        }
        if (s.roomCode) return { roomCode: s.roomCode, created: false as const };
        const scenarioId = (s.scenarioId as AdultAclsScenarioId | null) ?? teamRoomScenarios()[0];
        for (let attempt = 0; attempt < 5; attempt++) {
          const c = newRoomCode();
          try {
            const res = (await db.execute(sql`INSERT INTO acls_team_rooms (code, scenario_id, seed, host_id) VALUES (${c}, ${scenarioId}, ${randomInt(1, 2_000_000_000)}, ${ctx.user.id})`)) as unknown as any[];
            await db.execute(sql`INSERT INTO acls_team_members (room_id, user_id, role) VALUES (${Number(res[0].insertId)}, ${ctx.user.id}, ${input.role})`);
            const claimed = await db.update(codeReadyTeamSessions).set({ roomCode: c, status: "open" }).where(and(eq(codeReadyTeamSessions.id, s.id), sql`${codeReadyTeamSessions.roomCode} IS NULL`));
            if (Number((claimed as any)[0]?.affectedRows ?? 0) !== 1) {
              const [again] = await db.select().from(codeReadyTeamSessions).where(eq(codeReadyTeamSessions.id, s.id)).limit(1);
              return { roomCode: again?.roomCode ?? c, created: false as const };
            }
            await db.insert(codeReadyEvents).values({ teamId: s.teamId, userId: ctx.user.id, kind: "room_opened", detail: c });
            return { roomCode: c, created: true as const };
          } catch (e) {
            if (attempt === 4) throw e;
          }
        }
        throw new CodeReadyError("bad_request", "Could not open the room. Try again.");
      })),

  /** Admin: the dry run for moving NERP and IERP learners. Writes nothing. */
  adminMovePreview: adminProcedure.query(async () => {
    const db = await requireDb();
    const rows = await previewMove(db);
    const invited = await invitedUserIds(db, rows.map((r) => r.userId));
    return rows.map((r) => ({ ...r, invited: invited.has(r.userId) }));
  }),

  /** Admin: move the named learners. There is deliberately no "move everyone". Safe to repeat. */
  adminMoveApply: adminProcedure.input(z.object({ userIds: z.array(z.number().int().positive()).min(1).max(100) })).mutation(async ({ ctx, input }) => guard(async () => applyMove(await requireDb(), input.userIds, ctx.user.id))),

  /** Admin: move everyone who can be moved safely; flagged learners are listed for a person. Safe to repeat. */
  adminMoveAll: adminProcedure.mutation(async ({ ctx }) => guard(async () => applyMoveAll(await requireDb(), ctx.user.id))),

  /** Admin: how many moved learners have not had the team update, and sending it (one, or everyone left). */
  adminTeamUpdatePending: adminProcedure.query(async () => ({ pending: (await pendingTeamUpdates(await requireDb())).length })),
  adminSendTeamUpdate: adminProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => guard(async () => sendTeamUpdateNote(await requireDb(), input.userId, ctx.user.id))),
  adminSendTeamUpdates: adminProcedure.mutation(async ({ ctx }) => guard(async () => sendTeamUpdatesToAll(await requireDb(), ctx.user.id))),

  /** Admin: who invited whom, and where each invited colleague stands. Names are shown to admins only. */
  adminReferrals: adminProcedure.query(async () => readReferrals(await requireDb())),

  /** Admin: makes the team, with their colleagues in it, for every moved learner who already invited someone. Safe to repeat. */
  adminBuildFounderTeams: adminProcedure.mutation(async () => buildFounderTeams(await requireDb())),

  /** Admin: learners who already finished BLS or ACLS with us, and what Code Ready would count them as having paid. */
  adminGrandfatherPreview: adminProcedure.query(async () => previewGrandfather(await requireDb())),
  adminGrandfatherApply: adminProcedure.mutation(async ({ ctx }) => applyGrandfather(await requireDb(), ctx.user.id)),
  adminGrandfatherNotePending: adminProcedure.query(async () => ({ pending: (await pendingGrandfatherNotes(await requireDb())).length })),
  adminSendGrandfatherNotes: adminProcedure.mutation(async ({ ctx }) => guard(async () => sendGrandfatherNotes(await requireDb(), ctx.user.id))),

  /** Admin: applies the colleague credit for everyone who already qualifies. Safe to repeat. */
  adminBackfillCredits: adminProcedure.mutation(async () => backfillColleagueCredits(await requireDb())),

  /** Admin: let the named learners see the switch card. Sends nothing. */
  adminInviteSwitch: adminProcedure.input(z.object({ userIds: z.array(z.number().int().positive()).min(1).max(100) })).mutation(async ({ ctx, input }) => inviteToSwitch(await requireDb(), input.userIds, ctx.user.id)),

  /** Admin: their AHA card is already bought, so it can no longer be dropped. */
  adminMarkCardBought: adminProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ input }) => {
    const db = await requireDb();
    const res = await db.update(codeReadyEnrollments).set({ aclsCardBoughtAt: new Date(), keepsAclsCard: true }).where(eq(codeReadyEnrollments.userId, input.userId));
    if (Number((res as any)[0]?.affectedRows ?? 0) !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "That learner has not been moved yet." });
    return { ok: true as const };
  }),

  /** Admin: send one moved learner the approved welcome note. Once per learner. */
  adminSendWelcome: adminProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => guard(async () => sendWelcomeNote(await requireDb(), input.userId, ctx.user.id))),

  /** Admin: record a payment received outside M-Pesa checkout (bank, cash) or carry one over. Idempotent on the reference. */
  adminRecordPayment: adminProcedure
    .input(z.object({ userId: z.number().int().positive(), amountKes: z.number().int().positive().max(100_000), kind: z.enum(["bank", "cash", "carried_over", "admin_credit"]), reference: z.string().trim().min(3).max(120), note: z.string().trim().max(255).optional() }))
    .mutation(async ({ ctx, input }) => guard(async () => creditPayment(await requireDb(), { ...input, recordedByUserId: ctx.user.id }))),

  /** Admin: the funnel from new account to signed-off, with the people stuck at each step. Read-only. */
  adminFunnel: adminProcedure.input(z.object({ days: z.number().int().min(1).max(365).default(30) }).optional()).query(async ({ input }) => readFunnel(await requireDb(), input?.days ?? 30)),

  /** Admin: where every team stands, for the operational brief. No learner contact details. */
  adminOverview: adminProcedure.query(async () => {
    const db = await requireDb();
    const teams = await db.select().from(codeReadyTeams).orderBy(sql`${codeReadyTeams.createdAt} DESC`).limit(200);
    const out = [];
    for (const t of teams) {
      const ids = await memberIds(db, t.id);
      const paid = ids.length
        ? await db.select({ paidKes: codeReadyEnrollments.paidKes }).from(codeReadyEnrollments).where(sql`${codeReadyEnrollments.userId} IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`)
        : [];
      const [org] = await db.select({ name: users.name }).from(users).where(eq(users.id, t.organiserUserId)).limit(1);
      out.push({ id: t.id, code: t.code, name: t.name, facilityName: t.facilityName, wardName: t.wardName, county: t.county, mode: t.mode, status: t.status, members: ids.length, organiser: org?.name ?? "", hands_on: handsOnBookable(paid.map((p: any) => p.paidKes)), createdAt: t.createdAt });
    }
    return out;
  }),

  /** Admin read-only reconciliation queue. It never changes enrolments, payments, or evidence. */
  adminReconciliation: adminProcedure
    .input(z.object({
      status: z.enum(["all", "clear", "completion_access_overlap", "legacy_review", "payment_mismatch", "manual_reconciliation_required"]).default("all"),
      limit: z.number().int().min(1).max(500).default(200),
    }).optional())
    .query(async ({ input }) => {
      const db = await requireDb();
      const requestedStatus = input?.status ?? "all";
      const enrolments = await db.select({
        userId: codeReadyEnrollments.userId,
        pathway: codeReadyEnrollments.pathway,
        paidKes: codeReadyEnrollments.paidKes,
        source: codeReadyEnrollments.source,
        movedFrom: codeReadyEnrollments.movedFrom,
        movedAt: codeReadyEnrollments.movedAt,
        keepsAclsCard: codeReadyEnrollments.keepsAclsCard,
        updatedAt: codeReadyEnrollments.updatedAt,
        name: users.name,
        email: users.email,
      }).from(codeReadyEnrollments)
        .leftJoin(users, eq(users.id, codeReadyEnrollments.userId))
        .orderBy(desc(codeReadyEnrollments.updatedAt))
        .limit(input?.limit ?? 200);
      const rows = [];
      for (const enrolment of enrolments) {
        const reconciliation = await readCodeReadyReconciliation(db, enrolment.userId);
        if (requestedStatus !== "all" && reconciliation.status !== requestedStatus) continue;
        const sponsorship = await readCodeReadySponsorships(db, enrolment.userId);
        rows.push({
          userId: enrolment.userId,
          name: enrolment.name ?? "Unnamed learner",
          email: enrolment.email ?? null,
          pathway: enrolment.pathway,
          source: enrolment.source,
          paidKes: enrolment.paidKes,
          sponsoredKes: sponsorship.sponsoredKes,
          effectivePaidKes: Math.min(CODE_READY_TOTAL_KES, enrolment.paidKes + sponsorship.sponsoredKes),
          movedFrom: enrolment.movedFrom,
          movedAt: enrolment.movedAt,
          keepsAclsCard: enrolment.keepsAclsCard,
          updatedAt: enrolment.updatedAt,
          reconciliation,
        });
      }
      return { rows, scanned: enrolments.length, requestedStatus };
    }),

  // ── Hands-on day (stage 5) ───────────────────────────────────────────────

  /** What the learner has finished and what comes next, with links. */
  mySteps: learnerProcedure.query(async ({ ctx }) => learnerSteps(await requireDb(), ctx.user.id)),

  myHandsOnDay: learnerProcedure.query(async ({ ctx }) => myHandsOnDay(await requireDb(), ctx.user.id)),

  requestHandsOnDay: learnerProcedure
    .input(z.object({ preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"), venue: z.string().trim().min(3).max(255), note: z.string().trim().max(500).optional() }))
    .mutation(async ({ ctx, input }) => guard(async () => requestHandsOnDay(await requireDb(), ctx.user.id, { preferredDate: input.preferredDate, venue: input.venue, note: input.note }))),

  /** The days this instructor runs, and whether they also review others. Empty for anyone else. */
  instructorDays: learnerProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    return { days: await instructorDays(db, ctx.user.id), reviewer: await canReview(db, ctx.user) };
  }),

  dayDetail: learnerProcedure.input(z.object({ dayId: z.number().int().positive() })).query(async ({ ctx, input }) => guard(async () => handsOnDayDetail(await requireDb(), input.dayId, ctx.user))),

  saveAssessment: learnerProcedure
    .input(z.object({
      dayId: z.number().int().positive(),
      learnerId: z.number().int().positive(),
      blsMarks: z.record(z.string(), z.boolean()),
      aclsMarks: z.record(z.string(), z.boolean()),
      video: z.object({ contentType: z.string().max(40), dataBase64: z.string().min(1).max(36_000_000) }).optional(),
    }))
    .mutation(async ({ ctx, input }) => guard(async () => saveAssessment(await requireDb(), ctx.user, { dayId: input.dayId, learnerId: input.learnerId, blsMarks: input.blsMarks as Record<string, boolean>, aclsMarks: input.aclsMarks as Record<string, boolean>, video: input.video as { contentType: string; dataBase64: string } | undefined }))),

  signOffLearner: learnerProcedure
    .input(z.object({ dayId: z.number().int().positive(), learnerId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => guard(async () => signOffLearner(await requireDb(), ctx.user, { dayId: input.dayId, learnerId: input.learnerId }))),

  reviewQueue: learnerProcedure.input(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) })).query(async ({ ctx, input }) => {
    const db = await requireDb();
    return (await canReview(db, ctx.user)) ? reviewQueue(db, input.month) : [];
  }),

  dayVideos: learnerProcedure.input(z.object({ dayId: z.number().int().positive() })).query(async ({ ctx, input }) => guard(async () => dayVideos(await requireDb(), input.dayId, ctx.user))),

  recordReview: learnerProcedure
    .input(z.object({ dayId: z.number().int().positive(), outcome: z.enum(["pass", "fail"]), note: z.string().trim().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => guard(async () => recordReview(await requireDb(), ctx.user, { dayId: input.dayId, outcome: input.outcome as "pass" | "fail", note: input.note }))),

  adminHandsOn: adminProcedure.query(async () => adminHandsOnOverview(await requireDb())),

  adminScheduleDay: adminProcedure
    .input(z.object({ teamId: z.number().int().positive(), scheduledFor: z.coerce.date(), venue: z.string().trim().min(3).max(255), instructorUserId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => guard(async () => scheduleHandsOnDay(await requireDb(), ctx.user.id, { teamId: input.teamId, scheduledFor: input.scheduledFor as Date, venue: input.venue, instructorUserId: input.instructorUserId }))),

  adminSetDayStatus: adminProcedure
    .input(z.object({ dayId: z.number().int().positive(), status: z.enum(["cancelled", "completed"]) }))
    .mutation(async ({ input }) => guard(async () => setDayStatus(await requireDb(), input.dayId, input.status as "cancelled" | "completed"))),

  adminLiftHold: adminProcedure.input(z.object({ instructorUserId: z.number().int().positive() })).mutation(async ({ ctx, input }) => liftInstructorHold(await requireDb(), ctx.user.id, input.instructorUserId)),

  adminMarkInstructorPaid: adminProcedure
    .input(z.object({ instructorUserId: z.number().int().positive(), upToResultId: z.number().int().positive() }))
    .mutation(async ({ input }) => markInstructorPaid(await requireDb(), input.instructorUserId, input.upToResultId)),
});
