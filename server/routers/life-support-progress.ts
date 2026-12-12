import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { platformSettings } from "../../drizzle/schema";
import { loadCourseJourneysForUser } from "../lib/training-journey-loader";
import { cleanRequestedDates, getRequest, phase3ReadyCourses, saveRequest, summariseOpenRequests, TIME_PREFS, withdrawRequest } from "../lib/phase3-day-requests";
import { getAutoSince, getLastCatchUpResult, getScheduledCatchUp, previewCatchUp, scheduleCatchUp, sendCatchUp, setAutoEnabled } from "../lib/life-support-milestones";
import { loadPhaseCounts } from "../lib/life-support-phase-counts";
import { hasPaidIlsProgramEnrollment } from "../lib/ilsp-provider-path";
import { isPhase2CompleteForCourse } from "../lib/external-training-completion";
import {
  drawQuestions, EXAM_ATTEMPTS_PER_DAY, EXAM_MINUTES, EXAM_PASS_PERCENT, LIFE_SUPPORT_EXAM_BANK, LIFE_SUPPORT_EXAM_BANK_VERSION, markAttempt,
} from "../lib/life-support-exam-bank";
import { EXAM_LIVE_KEY, isExamLive } from "../lib/life-support-exam-live";

const rowsOf = (r: unknown): any[] => (Array.isArray(r) && Array.isArray(r[0]) ? r[0] : (r as any[]) ?? []);
async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}
const examCourse = z.enum(["bls", "acls"]);

/** Option order is shuffled per attempt so the answer key cannot be learnt by position. */
function shuffledOrder(): number[] {
  const o = [0, 1, 2, 3];
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}

async function examEligibility(db: any, userId: number, course: "bls" | "acls") {
  const live = await isExamLive(db);
  const ilsp = await hasPaidIlsProgramEnrollment(db, userId);
  const phase2 = await isPhase2CompleteForCourse(db, userId, course);
  const [passed] = rowsOf(await db.execute(sql`SELECT score FROM final_exam_records WHERE user_id = ${userId} AND program_type = ${course} AND status = 'verified' LIMIT 1`));
  const [today] = rowsOf(await db.execute(sql`SELECT COUNT(*) AS n FROM life_support_exam_attempts WHERE user_id = ${userId} AND course = ${course} AND started_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)`));
  const attemptsToday = Number(today?.n ?? 0);
  const reason = !live ? "The Life Support final exam opens once our clinical team has finished reviewing the questions."
    : !ilsp ? "This exam is for learners on the Paeds Resus Life Support programme. AHA learners take the AHA online exam."
    : !phase2 ? "The exam opens once you have finished Phase 2 (the online simulations) for this course."
    : passed ? "You have already passed this exam."
    : attemptsToday >= EXAM_ATTEMPTS_PER_DAY ? `You can take the exam ${EXAM_ATTEMPTS_PER_DAY} times a day. Please try again tomorrow.`
    : null;
  return { eligible: !reason, reason, passedScore: passed ? Number(passed.score) : null, attemptsToday };
}

export const lifeSupportProgressRouter = router({
  // ── Learner: Phase 3 days ────────────────────────────────────────────────
  myPhase3Request: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const readyCourses = phase3ReadyCourses(await loadCourseJourneysForUser(db, ctx.user.id));
    return { readyCourses, request: await getRequest(db, ctx.user.id) };
  }),

  savePhase3Request: protectedProcedure
    .input(z.object({ dates: z.array(z.string().max(10)).min(1).max(40), timePref: z.enum(TIME_PREFS), note: z.string().trim().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const readyCourses = phase3ReadyCourses(await loadCourseJourneysForUser(db, ctx.user.id));
      if (!readyCourses.length) throw new TRPCError({ code: "FORBIDDEN", message: "You can choose Phase 3 days once Phase 1 and Phase 2 are complete." });
      const dates = cleanRequestedDates(input.dates);
      if (!dates.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose at least one day from tomorrow onward, within the next 90 days." });
      await saveRequest(db, ctx.user.id, readyCourses, dates, input.timePref, input.note?.trim() || null);
      return { ok: true, dates, courses: readyCourses };
    }),

  withdrawPhase3Request: protectedProcedure.mutation(async ({ ctx }) => {
    const db = await requireDb();
    await withdrawRequest(db, ctx.user.id);
    return { ok: true };
  }),

  // ── Learner: Life Support final exam ─────────────────────────────────────
  examStatus: protectedProcedure.input(z.object({ course: examCourse })).query(async ({ ctx, input }) => {
    const db = await requireDb();
    const status = await examEligibility(db, ctx.user.id, input.course);
    return { ...status, minutes: EXAM_MINUTES, passPercent: EXAM_PASS_PERCENT, attemptsPerDay: EXAM_ATTEMPTS_PER_DAY };
  }),

  startExam: protectedProcedure.input(z.object({ course: examCourse })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const status = await examEligibility(db, ctx.user.id, input.course);
    if (!status.eligible) throw new TRPCError({ code: "FORBIDDEN", message: status.reason ?? "Not available" });
    const questions = drawQuestions(input.course).map(q => ({ q, order: shuffledOrder() }));
    const plan = JSON.stringify({ version: LIFE_SUPPORT_EXAM_BANK_VERSION, items: questions.map(x => ({ id: x.q.id, order: x.order })) });
    const expires = new Date(Date.now() + EXAM_MINUTES * 60 * 1000);
    const res: any = await db.execute(sql`INSERT INTO life_support_exam_attempts (user_id, course, question_ids, expires_at) VALUES (${ctx.user.id}, ${input.course}, ${plan}, ${expires})`);
    const attemptId = Number((Array.isArray(res) ? res[0] : res)?.insertId);
    return {
      attemptId,
      expiresAt: expires.toISOString(),
      questions: questions.map(x => ({ id: x.q.id, stem: x.q.stem, options: x.order.map(i => x.q.options[i]) })),
    };
  }),

  submitExam: protectedProcedure
    .input(z.object({ attemptId: z.number().int().positive(), answers: z.record(z.string(), z.number().int().min(0).max(3)) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [a] = rowsOf(await db.execute(sql`SELECT id, course, question_ids, expires_at, submitted_at FROM life_support_exam_attempts WHERE id = ${input.attemptId} AND user_id = ${ctx.user.id} LIMIT 1`));
      if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Exam attempt not found" });
      if (a.submitted_at) throw new TRPCError({ code: "BAD_REQUEST", message: "This attempt has already been submitted." });
      // A two-minute grace covers slow connections at the deadline.
      if (Date.now() > new Date(a.expires_at).getTime() + 2 * 60 * 1000) {
        await db.execute(sql`UPDATE life_support_exam_attempts SET submitted_at = NOW(), score = 0, passed = 0 WHERE id = ${a.id}`);
        throw new TRPCError({ code: "BAD_REQUEST", message: "Time ran out for this attempt. Please start a new one." });
      }
      const plan = JSON.parse(a.question_ids) as { items: Array<{ id: string; order: number[] }> };
      const original: Record<string, number> = {};
      for (const it of plan.items) {
        const shown = input.answers[it.id];
        if (typeof shown === "number" && it.order[shown] !== undefined) original[it.id] = it.order[shown];
      }
      const result = markAttempt(plan.items.map(i => i.id), original);
      await db.execute(sql`UPDATE life_support_exam_attempts SET submitted_at = NOW(), answers_json = ${JSON.stringify(original)}, score = ${result.percent}, passed = ${result.passed ? 1 : 0} WHERE id = ${a.id}`);
      if (result.passed) {
        await db.execute(sql`INSERT INTO final_exam_records (user_id, program_type, score, passed, source, status, reviewed_at)
          VALUES (${ctx.user.id}, ${a.course}, ${result.percent}, 1, 'paeds_resus', 'verified', NOW())
          ON DUPLICATE KEY UPDATE score = VALUES(score), passed = 1, source = 'paeds_resus', status = 'verified', reviewed_at = NOW(), rejection_reason = NULL`);
      }
      // Show which questions were missed and why, without the full key.
      const byId = new Map(LIFE_SUPPORT_EXAM_BANK.map(q => [q.id, q]));
      const missed = plan.items.filter(i => byId.get(i.id)?.answer !== original[i.id]).map(i => ({ stem: byId.get(i.id)!.stem, explanation: byId.get(i.id)!.explanation }));
      return { ...result, passPercent: EXAM_PASS_PERCENT, missed };
    }),

  // ── Admin ────────────────────────────────────────────────────────────────
  adminOverview: adminProcedure.query(async () => {
    const db = await requireDb();
    const [sent] = rowsOf(await db.execute(sql`SELECT COUNT(DISTINCT user_id) AS learners, SUM(sent_at IS NOT NULL) AS stages FROM life_support_stage_emails WHERE kind IN ('catchup','stage')`));
    const [exam] = rowsOf(await db.execute(sql`SELECT COUNT(*) AS attempts, SUM(passed = 1) AS passed FROM life_support_exam_attempts WHERE submitted_at IS NOT NULL`));
    return {
      phaseCounts: await loadPhaseCounts(db),
      requests: await summariseOpenRequests(db),
      stageEmails: { autoSince: (await getAutoSince(db))?.toISOString() ?? null, learnersEmailed: Number(sent?.learners ?? 0), stagesCongratulated: Number(sent?.stages ?? 0), catchUpAt: (await getScheduledCatchUp(db))?.toISOString() ?? null, lastCatchUp: await getLastCatchUpResult(db) },
      exam: { live: await isExamLive(db), version: LIFE_SUPPORT_EXAM_BANK_VERSION, attempts: Number(exam?.attempts ?? 0), passed: Number(exam?.passed ?? 0) },
    };
  }),

  previewCatchUp: adminProcedure.input(z.object({ sampleUserId: z.number().int().positive().optional() }).optional()).query(async ({ input }) => {
    const db = await requireDb();
    return previewCatchUp(db, input?.sampleUserId);
  }),

  /** Sends the one-off catch-up email. Needs an explicit confirmation with the recipient count the admin saw. */
  sendCatchUp: adminProcedure.input(z.object({ confirmRecipients: z.number().int().min(1) })).mutation(async ({ input }) => {
    const db = await requireDb();
    const preview = await previewCatchUp(db);
    if (preview.recipients.length !== input.confirmRecipients) {
      throw new TRPCError({ code: "CONFLICT", message: `The list changed: ${preview.recipients.length} learners would now get the email. Reload and check before sending.` });
    }
    return sendCatchUp(db, preview.recipients.map(r => r.userId));
  }),

  /**
   * Sets when the catch-up goes out (or clears it with null). It is built from live records at that moment, so
   * learners who finish more stages before then see them, and anyone already emailed is skipped.
   */
  scheduleCatchUp: adminProcedure.input(z.object({ sendAt: z.string().datetime({ offset: true }).nullable() })).mutation(async ({ input }) => {
    const db = await requireDb();
    if (!input.sendAt) { await scheduleCatchUp(db, null); return { catchUpAt: null }; }
    const at = new Date(input.sendAt);
    const now = Date.now();
    if (at.getTime() < now - 60_000 || at.getTime() > now + 30 * 24 * 60 * 60 * 1000) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a time between now and 30 days ahead." });
    }
    return { catchUpAt: (await scheduleCatchUp(db, at))?.toISOString() ?? null };
  }),

  setAutoStageEmails: adminProcedure.input(z.object({ enabled: z.boolean() })).mutation(async ({ input }) => {
    const db = await requireDb();
    const since = await setAutoEnabled(db, input.enabled);
    return { autoSince: since?.toISOString() ?? null };
  }),

  /**
   * User 360: what the learner has been sent, what they can switch off, their hands-on bookings, the Phase 3 days
   * they asked for and their Life Support exam attempts. Read-only.
   */
  adminUserFollowUp: adminProcedure.input(z.object({ userId: z.number().int().positive() })).query(async ({ input }) => {
    const db = await requireDb();
    const id = input.userId;
    const safe = async (q: ReturnType<typeof sql>) => { try { return rowsOf(await db.execute(q)); } catch (error) { console.warn("[user360 follow-up]", error instanceof Error ? error.message : error); return []; } };
    const [prefs] = await safe(sql`SELECT emailNotifications AS email, courseUpdates AS course, achievementNotifications AS achievement, smsNotifications AS sms FROM userNotificationPreferences WHERE userId = ${id} LIMIT 1`);
    const messages = await safe(sql`SELECT type, title, createdAt, \`read\` AS isRead FROM inAppNotifications WHERE userId = ${id} ORDER BY createdAt DESC LIMIT 25`);
    const stageEmails = await safe(sql`SELECT course, stage, completed_at AS completedAt, kind, sent_at AS sentAt FROM life_support_stage_emails WHERE user_id = ${id} ORDER BY created_at DESC`);
    const bookings = await safe(sql`
      SELECT a.id, a.attendanceStatus AS status, a.createdAt AS bookedAt, s.scheduledDate AS sessionDate, s.startTime, s.location, s.trainingType, s.status AS sessionStatus, c.programType AS course
      FROM trainingAttendance a JOIN trainingSchedules s ON s.id = a.trainingScheduleId JOIN courses c ON c.id = s.courseId
      WHERE a.staffMemberId = ${id} ORDER BY s.scheduledDate DESC LIMIT 20`);
    const examAttempts = await safe(sql`SELECT course, score, passed, started_at AS startedAt, submitted_at AS submittedAt FROM life_support_exam_attempts WHERE user_id = ${id} ORDER BY started_at DESC LIMIT 10`);
    const lastActivity = await safe(sql`SELECT programType AS course, MAX(lastActivityAt) AS lastActivityAt FROM enrollments WHERE userId = ${id} AND programType IN ('bls','acls','pals','nrp') GROUP BY programType`);
    return {
      // No row means the defaults: everything on.
      emailSettings: { email: prefs ? Boolean(Number(prefs.email)) : true, courseUpdates: prefs ? Boolean(Number(prefs.course)) : true, achievements: prefs ? Boolean(Number(prefs.achievement)) : true, sms: prefs ? Boolean(Number(prefs.sms)) : true },
      messages: messages.map(m => ({ type: String(m.type), title: String(m.title), createdAt: m.createdAt, read: Boolean(Number(m.isRead)) })),
      stageEmails: stageEmails.map(r => ({ course: String(r.course), stage: String(r.stage), completedAt: r.completedAt, kind: String(r.kind), sentAt: r.sentAt })),
      phase3Request: await getRequest(db, id).catch(() => null),
      bookings: bookings.map(b => ({ id: Number(b.id), course: String(b.course), status: String(b.status), sessionStatus: String(b.sessionStatus), sessionDate: b.sessionDate, startTime: b.startTime ?? null, location: b.location ?? null, trainingType: String(b.trainingType), bookedAt: b.bookedAt })),
      examAttempts: examAttempts.map(e => ({ course: String(e.course), score: e.score == null ? null : Number(e.score), passed: e.passed == null ? null : Boolean(Number(e.passed)), startedAt: e.startedAt, submittedAt: e.submittedAt })),
      lastActivity: lastActivity.map(r => ({ course: String(r.course), lastActivityAt: r.lastActivityAt })),
    };
  }),

  examBank: adminProcedure.query(() => ({ version: LIFE_SUPPORT_EXAM_BANK_VERSION, questions: LIFE_SUPPORT_EXAM_BANK })),

  setExamLive: adminProcedure.input(z.object({ live: z.boolean() })).mutation(async ({ input }) => {
    const db = await requireDb();
    if (input.live) {
      await db.insert(platformSettings).values({ settingKey: EXAM_LIVE_KEY, settingValue: LIFE_SUPPORT_EXAM_BANK_VERSION })
        .onDuplicateKeyUpdate({ set: { settingValue: LIFE_SUPPORT_EXAM_BANK_VERSION } });
    } else {
      await db.delete(platformSettings).where(eq(platformSettings.settingKey, EXAM_LIVE_KEY));
    }
    return { live: input.live };
  }),
});
