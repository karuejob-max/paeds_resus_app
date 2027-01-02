import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  codeReadyDayReviews,
  codeReadyEnrollments,
  codeReadyEvents,
  codeReadyHandsOnDays,
  codeReadyHandsOnResults,
  codeReadyTeams,
  enrollments,
  inAppNotifications,
  users,
} from "../../drizzle/schema";
import { ACLS_SKILLS_CHECKLIST_VERSION, evaluateAclsSkills } from "@shared/acls-skills-checklist";
import { BLS_SKILLS_CHECKLIST_VERSION, evaluateBlsSkills } from "@shared/bls-skills-checklist";
import { handsOnBookable } from "@shared/code-ready-teams";
import { BLS_ONLY_TOTAL_KES, CODE_READY_TOTAL_KES } from "@shared/code-ready-pricing";
import {
  HANDS_ON_VIDEO_TYPES,
  INSTRUCTOR_PAY_PER_LEARNER_KES,
  MAX_HANDS_ON_VIDEO_BYTES,
  reviewSample,
  signOffBlocks,
} from "@shared/code-ready-handson";
import { storageGet, storagePut } from "../storage";
import { signOffPracticalSkills } from "../certificates";
import { isInstructorQualifiedForCourse } from "./instructor-qualifications";
import { isPhase2CompleteForCourse } from "./external-training-completion";
import { reconcilePhase2Completion } from "./phase2-completion";
import { CodeReadyError, myTeamView } from "./code-ready-teams";

/**
 * The Code Ready hands-on day: a team asks, an admin confirms the date and instructor, the instructor marks the same
 * skills checklists for everyone, uploads a short video and signs each learner off. A sample of days is reviewed
 * each month; a failed review stops that instructor signing anyone off until it is lifted.
 */
type Db = any;

const bad = (message: string) => new CodeReadyError("bad_request", message);

async function notify(db: Db, userIds: number[], title: string, message: string, actionUrl: string) {
  if (!userIds.length) return;
  try {
    await db.insert(inAppNotifications).values(userIds.map((userId) => ({ userId, type: "code_ready_hands_on", title, message, actionUrl })));
  } catch (error) {
    console.warn("[CodeReady] notification skipped:", error instanceof Error ? error.message : error);
  }
}

export async function isInstructorHeld(db: Db, instructorUserId: number): Promise<boolean> {
  const [row] = await db.select({ id: codeReadyDayReviews.id }).from(codeReadyDayReviews)
    .where(and(eq(codeReadyDayReviews.instructorUserId, instructorUserId), eq(codeReadyDayReviews.outcome, "fail"), isNull(codeReadyDayReviews.liftedAt)))
    .limit(1);
  return !!row;
}

/** Why this person cannot run a hands-on day, or null. */
export async function instructorBlock(db: Db, userId: number): Promise<string | null> {
  const [u] = await db.select({ approvedAt: users.instructorApprovedAt }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u?.approvedAt) return "That person is not an approved instructor.";
  for (const course of ["bls", "acls"]) {
    if (!(await isInstructorQualifiedForCourse(db, userId, course))) return `That instructor is not qualified for ${course.toUpperCase()}.`;
  }
  if (await isInstructorHeld(db, userId)) return "That instructor's sign-off is on hold after a review.";
  return null;
}

const openDay = async (db: Db, teamId: number) =>
  (await db.select().from(codeReadyHandsOnDays).where(and(eq(codeReadyHandsOnDays.teamId, teamId), ne(codeReadyHandsOnDays.status, "cancelled"))).orderBy(desc(codeReadyHandsOnDays.id)).limit(1))[0] ?? null;

export async function myHandsOnDay(db: Db, userId: number) {
  const view = await myTeamView(db, userId);
  if (!view) return null;
  const day = await openDay(db, view.team.id);
  const instructor = day?.instructorUserId ? (await db.select({ name: users.name }).from(users).where(eq(users.id, day.instructorUserId)).limit(1))[0] : null;
  const ready = handsOnBookable(view.members.map((m) => m.paidKes));
  return {
    isOrganiser: view.team.organiserUserId === userId,
    ready: ready.ready,
    readyLine: ready.ready ? null : `${ready.paidInFull} of ${ready.paidInFull + ready.stillNeeded} needed have paid in full.`,
    day: day ? { status: day.status as string, scheduledFor: day.scheduledFor as Date | null, venue: day.venue as string | null, preferredDate: day.preferredDate as string | null, instructorName: (instructor?.name ?? null) as string | null } : null,
  };
}

export async function requestHandsOnDay(db: Db, userId: number, input: { preferredDate: string; venue: string; note?: string }) {
  const view = await myTeamView(db, userId);
  if (!view) throw new CodeReadyError("not_found", "You are not in a team.");
  if (view.team.organiserUserId !== userId) throw new CodeReadyError("not_organiser", "Only the team organiser asks for the hands-on day.");
  if (!handsOnBookable(view.members.map((m) => m.paidKes)).ready) throw bad("The hands-on day opens once 4 of your team have paid in full.");
  const existing = await openDay(db, view.team.id);
  if (existing && existing.status !== "completed") throw bad("Your team already has a hands-on day in progress.");
  await db.insert(codeReadyHandsOnDays).values({ teamId: view.team.id, requestedByUserId: userId, preferredDate: input.preferredDate, venue: input.venue, requestNote: input.note ?? null });
  await db.insert(codeReadyEvents).values({ teamId: view.team.id, userId, kind: "hands_on_requested", detail: input.preferredDate });
  return { ok: true as const };
}

/** Admin: confirm a requested day, or set one up directly for a team (which skips the 4-paid minimum). */
export async function scheduleHandsOnDay(db: Db, adminId: number, input: { teamId: number; scheduledFor: Date; venue: string; instructorUserId: number }) {
  const [team] = await db.select().from(codeReadyTeams).where(eq(codeReadyTeams.id, input.teamId)).limit(1);
  if (!team) throw new CodeReadyError("not_found", "No such team.");
  const block = await instructorBlock(db, input.instructorUserId);
  if (block) throw bad(block);
  const existing = await openDay(db, input.teamId);
  const values = { status: "scheduled" as const, scheduledFor: input.scheduledFor, venue: input.venue, instructorUserId: input.instructorUserId };
  let dayId: number;
  if (existing && existing.status !== "completed") {
    await db.update(codeReadyHandsOnDays).set(values).where(eq(codeReadyHandsOnDays.id, existing.id));
    dayId = existing.id;
  } else {
    const res = await db.insert(codeReadyHandsOnDays).values({ teamId: input.teamId, requestedByUserId: adminId, ...values });
    dayId = Number((res as any)[0]?.insertId);
  }
  await db.update(codeReadyTeams).set({ handsOnLockedAt: new Date() }).where(eq(codeReadyTeams.id, input.teamId));
  await db.insert(codeReadyEvents).values({ teamId: input.teamId, userId: adminId, kind: "hands_on_scheduled", detail: input.scheduledFor.toISOString() });
  const members = await memberList(db, input.teamId);
  const when = input.scheduledFor.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" });
  await notify(db, members.map((m) => m.userId), "Your hands-on day is set", `${when} at ${input.venue}.`, "/code-ready/team");
  await notify(db, [input.instructorUserId], "You have a hands-on day to run", `${team.name}: ${when} at ${input.venue}.`, "/code-ready/instructor");
  return { dayId };
}

export async function setDayStatus(db: Db, dayId: number, status: "cancelled" | "completed") {
  const [day] = await db.select().from(codeReadyHandsOnDays).where(eq(codeReadyHandsOnDays.id, dayId)).limit(1);
  if (!day) throw new CodeReadyError("not_found", "No such day.");
  const signed = (await db.select({ id: codeReadyHandsOnResults.id }).from(codeReadyHandsOnResults).where(and(eq(codeReadyHandsOnResults.dayId, dayId), sql`${codeReadyHandsOnResults.signedOffAt} IS NOT NULL`)).limit(1)).length > 0;
  if (status === "cancelled" && signed) throw bad("Someone has already been signed off on this day, so it cannot be cancelled.");
  await db.update(codeReadyHandsOnDays).set({ status }).where(eq(codeReadyHandsOnDays.id, dayId));
  if (status === "cancelled") await db.update(codeReadyTeams).set({ handsOnLockedAt: null }).where(eq(codeReadyTeams.id, day.teamId));
  return { ok: true as const };
}

async function memberList(db: Db, teamId: number): Promise<{ userId: number; name: string; paidKes: number }[]> {
  const rows = await db.execute(sql`SELECT m.userId AS userId, u.name AS name, e.paidKes AS paidKes FROM codeReadyTeamMembers m
    JOIN users u ON u.id = m.userId LEFT JOIN codeReadyEnrollments e ON e.userId = m.userId
    WHERE m.teamId = ${teamId} AND m.status = 'active' ORDER BY m.joinedAt`);
  return ((rows as any)[0] as any[]).map((r) => ({ userId: Number(r.userId), name: String(r.name ?? "Learner"), paidKes: Number(r.paidKes ?? 0) }));
}

/** A day the person may open: its instructor, or a reviewer (admin or Lead Instructor) for reading. */
async function loadDay(db: Db, dayId: number, user: { id: number; role?: string | null }, forWrite: boolean) {
  const [day] = await db.select().from(codeReadyHandsOnDays).where(eq(codeReadyHandsOnDays.id, dayId)).limit(1);
  const mine = day?.instructorUserId === user.id;
  if (!day || (!mine && (forWrite || !(await canReview(db, user))))) throw new CodeReadyError("not_found", "That hands-on day is not yours.");
  return day;
}

export async function canReview(db: Db, user: { id: number; role?: string | null }): Promise<boolean> {
  if (user.role === "admin") return true;
  const [u] = await db.select({ tier: users.instructorTier }).from(users).where(eq(users.id, user.id)).limit(1);
  return u?.tier === "lead_instructor";
}

const courseRow = async (db: Db, userId: number, programType: "bls" | "acls") =>
  (await db.select({ id: enrollments.id, cognitive: enrollments.cognitiveModulesComplete, signed: enrollments.practicalSkillsSignedOff }).from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.programType, programType))).orderBy(desc(enrollments.id)).limit(1))[0] ?? null;

async function simulationsDone(db: Db, userId: number, programType: "bls" | "acls", enrollmentId: number | null) {
  if (enrollmentId) {
    const { status } = await reconcilePhase2Completion(db, { userId, enrollmentId, programType, source: "phase3Booking" });
    if (status.phase2Ready) return true;
  }
  return isPhase2CompleteForCourse(db, userId, programType);
}

const parseMarks = (raw: string | null | undefined): Record<string, boolean> => {
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
};

async function learnerState(db: Db, dayId: number, learner: { userId: number; paidKes: number }) {
  const [result] = await db.select().from(codeReadyHandsOnResults).where(and(eq(codeReadyHandsOnResults.dayId, dayId), eq(codeReadyHandsOnResults.userId, learner.userId))).limit(1);
  const [enrolment] = await db.select({ pathway: codeReadyEnrollments.pathway }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, learner.userId)).limit(1);
  const blsOnly = enrolment?.pathway === "bls_only";
  const bls = await courseRow(db, learner.userId, "bls");
  const acls = blsOnly ? null : await courseRow(db, learner.userId, "acls");
  const blsMarks = parseMarks(result?.blsMarks);
  const aclsMarks = parseMarks(result?.aclsMarks);
  const blocks = signOffBlocks({
    pathway: blsOnly ? "bls_only" : "code_ready",
    paidInFull: learner.paidKes >= (blsOnly ? BLS_ONLY_TOTAL_KES : CODE_READY_TOTAL_KES),
    blsCourseDone: !!bls?.cognitive,
    aclsCourseDone: blsOnly || !!acls?.cognitive,
    blsSimulationsDone: await simulationsDone(db, learner.userId, "bls", bls?.id ?? null),
    aclsSimulationsDone: blsOnly || await simulationsDone(db, learner.userId, "acls", acls?.id ?? null),
    blsChecklistPassed: evaluateBlsSkills(blsMarks).passed,
    aclsChecklistPassed: blsOnly || evaluateAclsSkills(aclsMarks).passed,
    videoUploaded: !!result?.videoKey,
  });
  return { result, bls, acls, blsMarks, aclsMarks, blocks, blsOnly };
}

export async function handsOnDayDetail(db: Db, dayId: number, user: { id: number; role?: string | null }) {
  const day = await loadDay(db, dayId, user, false);
  const [team] = await db.select({ name: codeReadyTeams.name }).from(codeReadyTeams).where(eq(codeReadyTeams.id, day.teamId)).limit(1);
  const learners = [];
  for (const m of await memberList(db, day.teamId)) {
    const s = await learnerState(db, dayId, m);
    learners.push({ userId: m.userId, name: m.name, blsMarks: s.blsMarks, aclsMarks: s.aclsMarks, hasVideo: !!s.result?.videoKey, signedOff: !!s.result?.signedOffAt, blocks: s.result?.signedOffAt ? [] : s.blocks });
  }
  return { dayId, teamName: (team?.name ?? "") as string, status: day.status as string, scheduledFor: day.scheduledFor as Date | null, venue: day.venue as string | null, yours: day.instructorUserId === user.id, learners };
}

async function assertMember(db: Db, teamId: number, userId: number) {
  const m = (await memberList(db, teamId)).find((x) => x.userId === userId);
  if (!m) throw new CodeReadyError("not_found", "That learner is not in this team.");
  return m;
}

export async function saveAssessment(
  db: Db,
  user: { id: number; role?: string | null },
  input: { dayId: number; learnerId: number; blsMarks: Record<string, boolean>; aclsMarks: Record<string, boolean>; video?: { contentType: string; dataBase64: string } },
) {
  const day = await loadDay(db, input.dayId, user, true);
  if (day.status !== "scheduled") throw bad("This day is not open for assessment.");
  await assertMember(db, day.teamId, input.learnerId);
  if (evaluateBlsSkills(input.blsMarks).unknown.length || evaluateAclsSkills(input.aclsMarks).unknown.length) throw bad("The checklist is out of date. Reload the page and try again.");
  let videoKey: string | undefined;
  if (input.video) {
    if (!(HANDS_ON_VIDEO_TYPES as readonly string[]).includes(input.video.contentType)) throw bad("Upload an MP4, MOV or WebM video.");
    const bytes = Buffer.from(input.video.dataBase64.replace(/^data:[^;]+;base64,/, ""), "base64");
    if (!bytes.length || bytes.length > MAX_HANDS_ON_VIDEO_BYTES) throw bad("The video must be under 25 MB. Record a shorter clip or lower the quality.");
    const ext = input.video.contentType === "video/quicktime" ? "mov" : input.video.contentType.split("/")[1];
    videoKey = (await storagePut(`code-ready/hands-on/${input.dayId}/${input.learnerId}/${randomUUID()}.${ext}`, bytes, input.video.contentType)).key;
  }
  const values = {
    blsMarks: JSON.stringify(input.blsMarks),
    aclsMarks: JSON.stringify(input.aclsMarks),
    checklistVersions: `bls ${BLS_SKILLS_CHECKLIST_VERSION}; acls ${ACLS_SKILLS_CHECKLIST_VERSION}`,
    assessorId: user.id,
    ...(videoKey ? { videoKey } : {}),
  };
  await db.insert(codeReadyHandsOnResults).values({ dayId: input.dayId, userId: input.learnerId, ...values }).onDuplicateKeyUpdate({ set: values });
  return { ok: true as const };
}

/** Signs one learner off for BLS and ACLS through the platform's usual sign-off, and records the instructor's pay. */
export async function signOffLearner(db: Db, user: { id: number; role?: string | null; name?: string | null }, input: { dayId: number; learnerId: number }) {
  const day = await loadDay(db, input.dayId, user, true);
  if (day.status !== "scheduled") throw bad("This day is not open for sign-off.");
  const block = await instructorBlock(db, user.id);
  if (block) throw bad(block);
  const member = await assertMember(db, day.teamId, input.learnerId);
  if (member.userId === user.id) throw bad("You cannot sign yourself off.");
  const s = await learnerState(db, input.dayId, member);
  if (s.result?.signedOffAt) return { ok: true as const, already: true };
  if (s.blocks.length) throw bad(s.blocks.join(". ") + ".");
  if (!s.bls) throw bad("BLS coursework record is missing.");

  // The BLS sign-off needs a passing checklist on file, the same record the instructor portal writes.
  await db.execute(sql`INSERT INTO bls_skills_assessments (enrollment_id, assessor_id, checklist_version, marks, passed, notes)
    VALUES (${s.bls.id}, ${user.id}, ${BLS_SKILLS_CHECKLIST_VERSION}, ${JSON.stringify(s.blsMarks)}, 1, ${`Code Ready hands-on day ${input.dayId}`})`);
  const courses = s.blsOnly ? [s.bls] : [s.bls, s.acls];
  for (const course of courses) {
    if (!course) throw bad("BLS coursework record is missing.");
    if (course.signed) continue;
    const r = await signOffPracticalSkills(course.id, user.id, user.name ?? "Instructor");
    if (!r.success) throw bad(r.error ?? "Sign-off failed.");
  }
  await db.update(codeReadyHandsOnResults).set({ signedOffAt: new Date(), assessorId: user.id, payoutKes: INSTRUCTOR_PAY_PER_LEARNER_KES })
    .where(and(eq(codeReadyHandsOnResults.dayId, input.dayId), eq(codeReadyHandsOnResults.userId, input.learnerId)));
  await db.insert(codeReadyEvents).values({ teamId: day.teamId, userId: input.learnerId, kind: "hands_on_signed_off", detail: `day ${input.dayId}` });
  await notify(db, [input.learnerId], "Hands-on day passed", "Your skills are signed off. Pass the final exam to get your ResusPass courses.", "/code-ready/team");
  return { ok: true as const, already: false };
}

export async function instructorDays(db: Db, userId: number): Promise<{ id: number; teamName: string; status: string; scheduledFor: Date | null; venue: string | null }[]> {
  return db.select({ id: codeReadyHandsOnDays.id, teamName: codeReadyTeams.name, status: codeReadyHandsOnDays.status, scheduledFor: codeReadyHandsOnDays.scheduledFor, venue: codeReadyHandsOnDays.venue })
    .from(codeReadyHandsOnDays).innerJoin(codeReadyTeams, eq(codeReadyTeams.id, codeReadyHandsOnDays.teamId))
    .where(and(eq(codeReadyHandsOnDays.instructorUserId, userId), ne(codeReadyHandsOnDays.status, "cancelled")))
    .orderBy(desc(codeReadyHandsOnDays.scheduledFor)).limit(50);
}

/** This month's sampled days (by scheduled date) with any review already recorded. */
export async function reviewQueue(db: Db, month: string) {
  const days = await db.execute(sql`SELECT d.id AS id, t.name AS teamName, u.name AS instructorName, d.instructorUserId AS instructorUserId
    FROM codeReadyHandsOnDays d JOIN codeReadyTeams t ON t.id = d.teamId LEFT JOIN users u ON u.id = d.instructorUserId
    WHERE DATE_FORMAT(d.scheduledFor, '%Y-%m') = ${month}
      AND EXISTS (SELECT 1 FROM codeReadyHandsOnResults r WHERE r.dayId = d.id AND r.signedOffAt IS NOT NULL)`);
  const rows = (days as any)[0] as any[];
  const sample = reviewSample(rows.map((r) => Number(r.id)), month);
  if (!sample.length) return [];
  const reviews = await db.select().from(codeReadyDayReviews).where(inArray(codeReadyDayReviews.dayId, sample));
  return rows.filter((r) => sample.includes(Number(r.id))).map((r) => {
    const review = reviews.find((x: any) => x.dayId === Number(r.id));
    return { dayId: Number(r.id), teamName: String(r.teamName), instructorName: String(r.instructorName ?? ""), outcome: (review?.outcome ?? null) as string | null, held: review?.outcome === "fail" && !review?.liftedAt, instructorUserId: Number(r.instructorUserId) };
  });
}

export async function dayVideos(db: Db, dayId: number, user: { id: number; role?: string | null }) {
  await loadDay(db, dayId, user, false);
  const rows = await db.select({ userId: codeReadyHandsOnResults.userId, key: codeReadyHandsOnResults.videoKey, name: users.name })
    .from(codeReadyHandsOnResults).innerJoin(users, eq(users.id, codeReadyHandsOnResults.userId)).where(eq(codeReadyHandsOnResults.dayId, dayId));
  const out = [];
  for (const r of rows) if (r.key) out.push({ userId: r.userId as number, name: String(r.name ?? "Learner"), url: (await storageGet(r.key)).url });
  return out;
}

export async function recordReview(db: Db, user: { id: number; role?: string | null }, input: { dayId: number; outcome: "pass" | "fail"; note?: string }) {
  if (!(await canReview(db, user))) throw new CodeReadyError("not_organiser", "Only Lead Instructors and admins review days.");
  const [day] = await db.select().from(codeReadyHandsOnDays).where(eq(codeReadyHandsOnDays.id, input.dayId)).limit(1);
  if (!day?.instructorUserId) throw new CodeReadyError("not_found", "No such day.");
  if (day.instructorUserId === user.id) throw bad("You cannot review your own day.");
  if (input.outcome === "fail" && !input.note?.trim()) throw bad("Say what failed, so the instructor can be retrained.");
  const values = { instructorUserId: day.instructorUserId, reviewerId: user.id, outcome: input.outcome, note: input.note?.trim() || null, liftedAt: null, liftedByUserId: null };
  await db.insert(codeReadyDayReviews).values({ dayId: input.dayId, ...values }).onDuplicateKeyUpdate({ set: values });
  return { ok: true as const };
}

export async function liftInstructorHold(db: Db, adminId: number, instructorUserId: number) {
  await db.update(codeReadyDayReviews).set({ liftedAt: new Date(), liftedByUserId: adminId })
    .where(and(eq(codeReadyDayReviews.instructorUserId, instructorUserId), eq(codeReadyDayReviews.outcome, "fail"), isNull(codeReadyDayReviews.liftedAt)));
  return { ok: true as const };
}

export async function unpaidInstructorPay(db: Db) {
  const rows = await db.execute(sql`SELECT d.instructorUserId AS instructorUserId, u.name AS name, COUNT(*) AS learners, SUM(r.payoutKes) AS amountKes, MAX(r.id) AS upToResultId
    FROM codeReadyHandsOnResults r JOIN codeReadyHandsOnDays d ON d.id = r.dayId LEFT JOIN users u ON u.id = d.instructorUserId
    WHERE r.payoutKes IS NOT NULL AND r.payoutPaidAt IS NULL GROUP BY d.instructorUserId, u.name`);
  return ((rows as any)[0] as any[]).map((r) => ({ instructorUserId: Number(r.instructorUserId), name: String(r.name ?? ""), learners: Number(r.learners), amountKes: Number(r.amountKes), upToResultId: Number(r.upToResultId) }));
}

/** Records that the money was sent by hand. `upToResultId` stops a sign-off made meanwhile being marked too. */
export async function markInstructorPaid(db: Db, instructorUserId: number, upToResultId: number) {
  await db.execute(sql`UPDATE codeReadyHandsOnResults r JOIN codeReadyHandsOnDays d ON d.id = r.dayId SET r.payoutPaidAt = NOW()
    WHERE d.instructorUserId = ${instructorUserId} AND r.id <= ${upToResultId} AND r.payoutKes IS NOT NULL AND r.payoutPaidAt IS NULL`);
  return { ok: true as const };
}

export async function adminHandsOnOverview(db: Db) {
  const days = await db.execute(sql`SELECT d.id AS id, d.teamId AS teamId, t.name AS teamName, d.status AS status, d.preferredDate AS preferredDate, d.scheduledFor AS scheduledFor, d.venue AS venue, d.requestNote AS note, u.name AS instructorName
    FROM codeReadyHandsOnDays d JOIN codeReadyTeams t ON t.id = d.teamId LEFT JOIN users u ON u.id = d.instructorUserId
    WHERE d.status <> 'cancelled' ORDER BY (d.status = 'requested') DESC, d.id DESC LIMIT 100`);
  const teams: { id: number; name: string }[] = await db.select({ id: codeReadyTeams.id, name: codeReadyTeams.name }).from(codeReadyTeams).where(ne(codeReadyTeams.status, "closed")).orderBy(desc(codeReadyTeams.id)).limit(200);
  const instructors: { id: number; name: string | null }[] = await db.select({ id: users.id, name: users.name }).from(users).where(sql`${users.instructorApprovedAt} IS NOT NULL`).limit(200);
  const held = await db.execute(sql`SELECT DISTINCT r.instructorUserId AS id, u.name AS name FROM codeReadyDayReviews r LEFT JOIN users u ON u.id = r.instructorUserId WHERE r.outcome = 'fail' AND r.liftedAt IS NULL`);
  return { days: (days as any)[0] as any[], teams, instructors, holds: ((held as any)[0] as any[]).map((h) => ({ instructorUserId: Number(h.id), name: String(h.name ?? "") })), pay: await unpaidInstructorPay(db) };
}

/** Numbers a learner needs for "what next": payments and the team's day. */
export async function learnerSteps(db: Db, userId: number) {
  const [enrol] = await db.select({ paidKes: codeReadyEnrollments.paidKes, pathway: codeReadyEnrollments.pathway }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  if (!enrol) return [];
  const rows = await db.execute(sql`SELECT programType, cognitiveModulesComplete AS cognitive, practicalSkillsSignedOff AS signed, elearningProofVerifiedAt AS proof, elearningProofSubmittedAt AS proofSent
    FROM enrollments WHERE userId = ${userId} AND programType IN ('bls','acls') ORDER BY id`);
  const exams = await db.execute(sql`SELECT program_type AS programType FROM final_exam_records WHERE user_id = ${userId} AND status = 'verified' AND passed = 1`);
  const course = (p: string) => ((rows as any)[0] as any[]).filter((r) => r.programType === p).pop();
  const passed = new Set(((exams as any)[0] as any[]).map((r) => r.programType));
  const out: { key: string; label: string; done: boolean; href: string }[] = [];
  const courses: Array<"bls" | "acls"> = enrol.pathway === "bls_only" ? ["bls"] : ["bls", "acls"];
  for (const p of courses) {
    const c = course(p);
    const P = p.toUpperCase();
    out.push({ key: `${p}-course`, label: `${P} coursework`, done: !!c?.cognitive, href: `/micro-course/${p}?programType=${p}` });
    // Free for everyone: the AHA videos and the self-assessment are stage 2 of Code Ready and phase 2 of AHA Direct.
    if (p === "acls") out.push({ key: "prework", label: c?.proofSent && !c?.proof ? "AHA prework: sent, waiting for review" : "AHA prework: videos, self-assessment, then upload your score", done: !!c?.proof, href: "/code-ready/aha-proof" });
    out.push({ key: `${p}-sims`, label: `${P} online simulations`, done: await simulationsDone(db, userId, p, null), href: `/simulation-hub?pathway=${p}&view=missions` });
  }
  out.push({ key: "hands-on", label: enrol.pathway === "bls_only" ? "BLS hands-on day" : "Hands-on day", done: enrol.pathway === "bls_only" ? !!course("bls")?.signed : !!course("bls")?.signed && !!course("acls")?.signed, href: "/code-ready/team" });
  for (const p of courses) out.push({ key: `${p}-exam`, label: `${p.toUpperCase()} final exam`, done: passed.has(p), href: `/life-support-exam/${p}` });
  return out;
}
