import { and, eq, inArray, sql } from "drizzle-orm";
import { inAppNotifications, platformSettings, userNotificationPreferences, users } from "../../drizzle/schema";
import {
  buildStageEmail,
  completedStagesFromJourneys,
  stageKey,
  type CompletedStage,
  type LearnerProgramme,
  type StageKey,
} from "../../shared/life-support-milestones";
import type { JourneyCourse } from "../../shared/training-journey";
import { sendEmail } from "../email";
import type { getDb } from "../db";
import { countQualifiedReferrals, referralCodeForUser } from "./complete-four-referrals";
import { classifyLearner } from "./learner-programme";
import { isExamLive } from "./life-support-exam-live";
import { JOURNEY_COURSES, loadCourseJourneysForUser } from "./training-journey-loader";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const STAGE_EMAIL_TYPE = "life_support_stage";
/** platformSettings key: ISO time from which new stage completions are congratulated automatically. Absent = off. */
export const AUTO_SINCE_KEY = "life_support_stage_emails_auto_since";
const MAX_PER_RUN = 40;

const rowsOf = (r: unknown): any[] => (Array.isArray(r) && Array.isArray(r[0]) ? r[0] : (r as any[]) ?? []);
const toDate = (v: unknown): Date | null => (v ? new Date(v as any) : null);
const minDate = (...ds: Array<Date | null>) => ds.filter((d): d is Date => !!d && !Number.isNaN(d.getTime())).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
const maxDate = (...ds: Array<Date | null>) => ds.filter((d): d is Date => !!d && !Number.isNaN(d.getTime())).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

/**
 * When each stage was finished, from the records the platform keeps. A date can be missing for older records; the
 * email then says "earlier" rather than inventing one.
 */
export async function loadStageDates(db: Db, userId: number): Promise<Map<string, Date | null>> {
  const out = new Map<string, Date | null>();
  const enr = rowsOf(await db.execute(sql`
    SELECT programType AS course, cognitiveModulesCompletedAt AS cog, elearningProofVerifiedAt AS verified, practicalSignedOffAt AS signed
    FROM enrollments WHERE userId = ${userId} AND programType IN ('bls','acls','pals','nrp') AND enrollmentStatus <> 'cancelled'`));
  const certs = rowsOf(await db.execute(sql`
    SELECT programType AS t, MIN(issueDate) AS d FROM certificates WHERE userId = ${userId} GROUP BY programType`));
  const certDate = (t: string) => toDate(certs.find(c => c.t === t)?.d);
  const mastery = rowsOf(await db.execute(sql`
    SELECT programType AS course, MIN(completedAt) AS d FROM phase2MasteryCompletions WHERE userId = ${userId} AND revokedAt IS NULL GROUP BY programType`));
  const external = rowsOf(await db.execute(sql`
    SELECT courseProgramType AS course, MIN(phase2CompletedAt) AS p2, MIN(phase3CompletedAt) AS p3 FROM externalTrainingCompletions
    WHERE userId = ${userId} AND revokedAt IS NULL GROUP BY courseProgramType`));
  const exams = rowsOf(await db.execute(sql`
    SELECT program_type AS course, COALESCE(reviewed_at, updated_at) AS d FROM final_exam_records WHERE user_id = ${userId} AND status = 'verified'`));

  for (const course of JOURNEY_COURSES) {
    const rows = enr.filter(r => r.course === course);
    const cog = minDate(...rows.map(r => toDate(r.cog)), certDate(`${course}_cognitive`));
    const p1 = course === "bls" ? cog : (() => { const v = minDate(...rows.map(r => toDate(r.verified))); return cog && v ? maxDate(cog, v) : null; })();
    out.set(`${course}:phase_1`, p1);
    const ext = external.find(e => e.course === course);
    const p2cert = certDate(course === "bls" ? "paeds_resus_phase2" : `paeds_resus_${course}_phase2`);
    const signed = minDate(...rows.map(r => toDate(r.signed)));
    const p3 = minDate(signed, toDate(ext?.p3), certDate(`paeds_resus_${course}_phase3`));
    out.set(`${course}:phase_2`, minDate(toDate(mastery.find(m => m.course === course)?.d), toDate(ext?.p2), p2cert) ?? (course !== "acls" ? p3 : null));
    out.set(`${course}:phase_3`, p3);
    out.set(`${course}:final_exam`, toDate(exams.find(e => e.course === course)?.d));
  }
  return out;
}

async function sentStageKeys(db: Db, userIds: number[]): Promise<Map<number, Set<string>>> {
  const out = new Map<number, Set<string>>();
  if (!userIds.length) return out;
  const rows = rowsOf(await db.execute(sql`SELECT user_id AS u, course, stage FROM life_support_stage_emails WHERE user_id IN (${sql.join(userIds.map(id => sql`${id}`), sql`, `)})`));
  for (const r of rows) {
    const u = Number(r.u);
    if (!out.has(u)) out.set(u, new Set());
    out.get(u)!.add(`${r.course}:${r.stage}`);
  }
  return out;
}

/** Progress emails go only to learners who have not switched off email or achievement notifications. */
async function optedOutUserIds(db: Db, userIds: number[]): Promise<Set<number>> {
  if (!userIds.length) return new Set();
  const prefs = await db
    .select({ userId: userNotificationPreferences.userId, email: userNotificationPreferences.emailNotifications, ach: userNotificationPreferences.achievementNotifications })
    .from(userNotificationPreferences)
    .where(inArray(userNotificationPreferences.userId, userIds));
  return new Set(prefs.filter(p => !p.email || !p.ach).map(p => p.userId));
}

export type StageEmailDraft = {
  userId: number;
  name: string;
  email: string;
  stages: CompletedStage[];
  newlyCompleted: Array<Pick<CompletedStage, "course" | "stage">>;
  subject: string;
  text: string;
  html: string;
  nextLink: string | null;
  programme: LearnerProgramme;
};

/** Why a learner gets no progress email. */
export type SkipReason = "no_stage" | "free_access" | "programme_unpaid";

function baseUrl() {
  return process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
}

/**
 * Builds one learner's email from their journey, limited to the courses their programme, purchase or waiver covers.
 * Null when there is nothing to send; `out.skipped` says why. Learners who only got in during the free-access
 * period (no programme, purchase or waiver) get nothing, and neither do NERP or IERP members who have not paid.
 */
export async function draftStageEmailForUser(
  db: Db,
  person: { userId: number; name: string | null; email: string },
  kind: "catchup" | "stage",
  onlyStagesNotIn?: Set<string>,
  completedSince?: Date,
  out: { skipped?: SkipReason; programme?: string } = {},
): Promise<StageEmailDraft | null> {
  const all = await loadCourseJourneysForUser(db, person.userId);
  if (!completedStagesFromJourneys(all).length) { out.skipped = "no_stage"; return null; }
  const cls = await classifyLearner(db, person.userId, all.map(j => j.course));
  out.programme = cls.programme;
  if (cls.programme === "free_access" || cls.programme === "programme_unpaid") { out.skipped = cls.programme; return null; }
  const programme = cls.programme;
  const journeys = all.filter(j => cls.entitled.includes(j.course));
  const done = completedStagesFromJourneys(journeys);
  if (!done.length) { out.skipped = "no_stage"; return null; }
  const dates = await loadStageDates(db, person.userId);
  const stages: CompletedStage[] = done.map(s => ({ ...s, completedAt: dates.get(stageKey(s)) ?? null }));
  const newly = kind === "catchup"
    ? []
    : stages.filter(s => !onlyStagesNotIn?.has(stageKey(s)) && s.completedAt && (!completedSince || s.completedAt >= completedSince)).map(s => ({ course: s.course, stage: s.stage }));
  if (kind === "stage" && !newly.length) { out.skipped = "no_stage"; return null; }
  let examTrack: "aha" | "paeds_resus" = "aha";
  try { if (programme === "ilsp" && (await isExamLive(db))) examTrack = "paeds_resus"; } catch { /* AHA wording */ }
  let referral: { code: string; count: number } | null = null;
  if (programme === "nerp" || programme === "ierp") {
    try { referral = { code: referralCodeForUser(person.userId), count: await countQualifiedReferrals(db, person.userId) }; } catch { referral = null; }
  }
  const msg = buildStageEmail({ name: person.name ?? "", journeys, completed: stages, newlyCompleted: newly, baseUrl: baseUrl(), examTrack, kind, programme, referral });
  return { userId: person.userId, name: person.name ?? "", email: person.email, stages, newlyCompleted: newly, programme, ...msg };
}

async function learnersWithProgress(db: Db): Promise<Array<{ userId: number; name: string | null; email: string }>> {
  const rows = rowsOf(await db.execute(sql`
    SELECT DISTINCT u.id AS userId, u.name AS name, u.email AS email
    FROM users u
    WHERE u.role = 'user' AND u.email IS NOT NULL AND u.email <> ''
      AND (
        EXISTS (SELECT 1 FROM enrollments e WHERE e.userId = u.id AND e.programType IN ('bls','acls','pals','nrp') AND e.enrollmentStatus <> 'cancelled'
                AND (e.cognitiveModulesComplete = 1 OR e.practicalSkillsSignedOff = 1))
        OR EXISTS (SELECT 1 FROM externalTrainingCompletions x WHERE x.userId = u.id AND x.revokedAt IS NULL AND x.courseProgramType IN ('bls','acls','pals','nrp'))
      )`));
  return rows.map(r => ({ userId: Number(r.userId), name: r.name ?? null, email: String(r.email).trim() }));
}

export type CatchUpPreview = {
  recipients: Array<{ userId: number; name: string; email: string; programme: LearnerProgramme; stages: string[]; next: string | null }>;
  /** Recipients per programme. */
  byProgramme: Record<LearnerProgramme, number>;
  skippedOptedOut: number;
  skippedAlreadySent: number;
  skippedNoCompletedStage: number;
  /** Finished a stage, but only got in during the free-access period: no programme, purchase or waiver. */
  skippedFreeAccess: number;
  /** On NERP or IERP but the first instalment is not paid yet. */
  skippedProgrammeUnpaid: number;
  sample: { userId: number; subject: string; text: string; html: string } | null;
  /** One sample email per programme, so each wording can be checked. */
  samples: Partial<Record<LearnerProgramme, { userId: number; subject: string; text: string; html: string }>>;
};

/** Who would get the one-off catch-up email, and what it says. Sends nothing. */
export async function previewCatchUp(db: Db, sampleUserId?: number): Promise<CatchUpPreview> {
  const people = await learnersWithProgress(db);
  const ids = people.map(p => p.userId);
  const optedOut = await optedOutUserIds(db, ids);
  const sent = await sentStageKeys(db, ids);
  const out: CatchUpPreview = {
    recipients: [], byProgramme: { ierp: 0, nerp: 0, ilsp: 0, aha_direct: 0 },
    skippedOptedOut: 0, skippedAlreadySent: 0, skippedNoCompletedStage: 0, skippedFreeAccess: 0, skippedProgrammeUnpaid: 0,
    sample: null, samples: {},
  };
  for (const p of people) {
    if (optedOut.has(p.userId)) { out.skippedOptedOut++; continue; }
    if (sent.get(p.userId)?.size) { out.skippedAlreadySent++; continue; }
    let draft: StageEmailDraft | null = null;
    const why: { skipped?: SkipReason } = {};
    try { draft = await draftStageEmailForUser(db, p, "catchup", undefined, undefined, why); } catch (error) { console.warn("[stage-emails] preview failed for", p.userId, error instanceof Error ? error.message : error); }
    if (!draft) {
      if (why.skipped === "free_access") out.skippedFreeAccess++;
      else if (why.skipped === "programme_unpaid") out.skippedProgrammeUnpaid++;
      else out.skippedNoCompletedStage++;
      continue;
    }
    out.recipients.push({ userId: p.userId, name: draft.name, email: draft.email, programme: draft.programme, stages: draft.stages.map(stageKey), next: draft.nextLink });
    out.byProgramme[draft.programme]++;
    const sample = { userId: p.userId, subject: draft.subject, text: draft.text, html: draft.html };
    if (!out.sample || p.userId === sampleUserId) out.sample = sample;
    if (!out.samples[draft.programme] || p.userId === sampleUserId) out.samples[draft.programme] = sample;
  }
  return out;
}

async function recordStages(db: Db, userId: number, stages: CompletedStage[], kind: string, sentAt: Date | null) {
  for (const s of stages) {
    await db.execute(sql`INSERT IGNORE INTO life_support_stage_emails (user_id, course, stage, completed_at, kind, sent_at)
      VALUES (${userId}, ${s.course}, ${s.stage}, ${s.completedAt}, ${kind}, ${sentAt})`);
  }
}

async function deliver(db: Db, draft: StageEmailDraft, kind: "catchup" | "stage"): Promise<boolean> {
  // Claim first so a second run (or a double click) cannot send the same stage twice.
  const toClaim = kind === "catchup" ? draft.stages : draft.stages.filter(s => draft.newlyCompleted.some(n => n.course === s.course && n.stage === s.stage));
  const sentAlready = (await sentStageKeys(db, [draft.userId])).get(draft.userId) ?? new Set();
  if (toClaim.some(s => sentAlready.has(stageKey(s)))) return false;
  await recordStages(db, draft.userId, toClaim, kind, null);
  const result = await sendEmail({ to: draft.email, subject: draft.subject, textBody: draft.text, htmlBody: draft.html });
  if (!result.success) {
    // Release the claim so the next run can try again.
    for (const s of toClaim) await db.execute(sql`DELETE FROM life_support_stage_emails WHERE user_id = ${draft.userId} AND course = ${s.course} AND stage = ${s.stage} AND sent_at IS NULL`);
    return false;
  }
  for (const s of toClaim) await db.execute(sql`UPDATE life_support_stage_emails SET sent_at = NOW() WHERE user_id = ${draft.userId} AND course = ${s.course} AND stage = ${s.stage}`);
  // Stages already finished that this email lists also count as congratulated, so the automatic emails never repeat them.
  if (kind === "stage") await recordStages(db, draft.userId, draft.stages.filter(s => !toClaim.includes(s)), "listed", new Date());
  await db.insert(inAppNotifications).values({
    userId: draft.userId,
    type: STAGE_EMAIL_TYPE,
    title: draft.subject,
    body: "See what you have completed so far and your next step.",
    actionUrl: draft.nextLink ? draft.nextLink.replace(/^https?:\/\/[^/]+/, "") : "/learner-dashboard",
    read: false,
  });
  return true;
}

/** Sends the one-off catch-up email to everyone the preview lists. Idempotent: a learner already emailed is skipped. */
export async function sendCatchUp(db: Db, onlyUserIds?: number[]): Promise<{ sent: number; failed: number; skipped: number }> {
  const people = (await learnersWithProgress(db)).filter(p => !onlyUserIds || onlyUserIds.includes(p.userId));
  const ids = people.map(p => p.userId);
  const optedOut = await optedOutUserIds(db, ids);
  const sent = await sentStageKeys(db, ids);
  const result = { sent: 0, failed: 0, skipped: 0 };
  for (const p of people) {
    if (optedOut.has(p.userId) || sent.get(p.userId)?.size) { result.skipped++; continue; }
    let draft: StageEmailDraft | null = null;
    try { draft = await draftStageEmailForUser(db, p, "catchup"); } catch (error) { console.warn("[stage-emails] catch-up draft failed for", p.userId, error instanceof Error ? error.message : error); }
    if (!draft) { result.skipped++; continue; }
    if (await deliver(db, draft, "catchup")) result.sent++; else result.failed++;
  }
  return result;
}

export async function getAutoSince(db: Db): Promise<Date | null> {
  const [row] = await db.select({ v: platformSettings.settingValue }).from(platformSettings).where(eq(platformSettings.settingKey, AUTO_SINCE_KEY)).limit(1);
  const d = row?.v ? new Date(row.v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

export async function setAutoEnabled(db: Db, enabled: boolean): Promise<Date | null> {
  if (!enabled) {
    await db.delete(platformSettings).where(eq(platformSettings.settingKey, AUTO_SINCE_KEY));
    return null;
  }
  const existing = await getAutoSince(db);
  if (existing) return existing;
  const now = new Date();
  await db.insert(platformSettings).values({ settingKey: AUTO_SINCE_KEY, settingValue: now.toISOString() })
    .onDuplicateKeyUpdate({ set: { settingValue: now.toISOString() } });
  return now;
}

export const CATCHUP_AT_KEY = "life_support_catchup_send_at";
export const CATCHUP_RESULT_KEY = "life_support_catchup_last_result";

async function readSetting(db: Db, key: string): Promise<string | null> {
  const [row] = await db.select({ v: platformSettings.settingValue }).from(platformSettings).where(eq(platformSettings.settingKey, key)).limit(1);
  return row?.v ?? null;
}

/** When the one-off catch-up is set to go, if it is scheduled. */
export async function getScheduledCatchUp(db: Db): Promise<Date | null> {
  const v = await readSetting(db, CATCHUP_AT_KEY);
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

export async function getLastCatchUpResult(db: Db): Promise<{ at: string; sent: number; failed: number; skipped: number } | null> {
  const v = await readSetting(db, CATCHUP_RESULT_KEY);
  try { return v ? JSON.parse(v) : null; } catch { return null; }
}

/** Sets (or clears, with null) the time the catch-up goes out. The email is built from live records when it sends. */
export async function scheduleCatchUp(db: Db, at: Date | null): Promise<Date | null> {
  if (!at) {
    await db.delete(platformSettings).where(eq(platformSettings.settingKey, CATCHUP_AT_KEY));
    return null;
  }
  await db.insert(platformSettings).values({ settingKey: CATCHUP_AT_KEY, settingValue: at.toISOString() })
    .onDuplicateKeyUpdate({ set: { settingValue: at.toISOString() } });
  return at;
}

/**
 * Sends the scheduled catch-up once its time has come. The schedule is removed before sending so two runs
 * cannot both send; the ledger also skips anyone already emailed.
 */
export async function runScheduledCatchUp(now = new Date()): Promise<{ due: boolean; sent: number; failed: number; skipped: number }> {
  const { getDb } = await import("../db");
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const at = await getScheduledCatchUp(db);
  if (!at || at.getTime() > now.getTime()) return { due: false, sent: 0, failed: 0, skipped: 0 };
  const claim = await db.execute(sql`DELETE FROM platformSettings WHERE settingKey = ${CATCHUP_AT_KEY} AND settingValue = ${at.toISOString()}`);
  const affected = Number((claim as any)?.[0]?.affectedRows ?? (claim as any)?.affectedRows ?? 0);
  if (affected < 1) return { due: false, sent: 0, failed: 0, skipped: 0 };
  const result = await sendCatchUp(db);
  const record = JSON.stringify({ at: new Date().toISOString(), ...result });
  await db.insert(platformSettings).values({ settingKey: CATCHUP_RESULT_KEY, settingValue: record })
    .onDuplicateKeyUpdate({ set: { settingValue: record } });
  return { due: true, ...result };
}

/**
 * Congratulates stages finished since automatic emails were switched on. Looks only at learners with recent
 * activity, sends at most one email per learner per run, and never repeats a stage.
 */
export async function runStageCongratulations(): Promise<{ enabled: boolean; candidates: number; sent: number; failed: number }> {
  const { getDb } = await import("../db");
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const since = await getAutoSince(db);
  if (!since) return { enabled: false, candidates: 0, sent: 0, failed: 0 };
  const lookback = new Date(Math.max(since.getTime(), Date.now() - 3 * 24 * 60 * 60 * 1000));
  const rows = rowsOf(await db.execute(sql`
    SELECT DISTINCT u.id AS userId, u.name AS name, u.email AS email FROM users u
    WHERE u.role = 'user' AND u.email IS NOT NULL AND u.email <> '' AND u.id IN (
      SELECT userId FROM enrollments WHERE programType IN ('bls','acls','pals','nrp') AND updatedAt >= ${lookback}
      UNION SELECT userId FROM phase2MasteryCompletions WHERE completedAt >= ${lookback}
      UNION SELECT userId FROM externalTrainingCompletions WHERE updatedAt >= ${lookback}
      UNION SELECT user_id FROM final_exam_records WHERE updated_at >= ${lookback}
    )`));
  const people = rows.map(r => ({ userId: Number(r.userId), name: r.name ?? null, email: String(r.email).trim() }));
  const ids = people.map(p => p.userId);
  const optedOut = await optedOutUserIds(db, ids);
  const sent = await sentStageKeys(db, ids);
  const result = { enabled: true, candidates: people.length, sent: 0, failed: 0 };
  for (const p of people) {
    if (result.sent + result.failed >= MAX_PER_RUN) break;
    if (optedOut.has(p.userId)) continue;
    let draft: StageEmailDraft | null = null;
    try { draft = await draftStageEmailForUser(db, p, "stage", sent.get(p.userId) ?? new Set(), since); } catch (error) { console.warn("[stage-emails] draft failed for", p.userId, error instanceof Error ? error.message : error); }
    if (!draft) continue;
    if (await deliver(db, draft, "stage")) result.sent++; else result.failed++;
  }
  return result;
}

/** True when a learner got a stage email recently, so the 14-day next-step reminder can stay quiet. */
export async function usersWithRecentStageEmail(db: Db, userIds: number[], days = 14): Promise<Set<number>> {
  if (!userIds.length) return new Set();
  const rows = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications)
    .where(and(eq(inAppNotifications.type, STAGE_EMAIL_TYPE), inArray(inAppNotifications.userId, userIds), sql`${inAppNotifications.createdAt} >= ${new Date(Date.now() - days * 24 * 60 * 60 * 1000)}`));
  return new Set(rows.map(r => r.userId));
}

export type { StageKey, JourneyCourse };
