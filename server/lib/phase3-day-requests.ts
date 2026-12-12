import { sql } from "drizzle-orm";
import type { getDb } from "../db";
import { sendEmail } from "../email";
import { inAppNotifications } from "../../drizzle/schema";
import type { CourseJourney, JourneyCourse } from "../../shared/training-journey";
import { loadCourseJourneysForUser } from "./training-journey-loader";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const rowsOf = (r: unknown): any[] => (Array.isArray(r) && Array.isArray(r[0]) ? r[0] : (r as any[]) ?? []);

export const PHASE3_INVITE_TYPE = "phase3_day_match";
export const TIME_PREFS = ["any", "morning", "afternoon"] as const;
export type TimePref = (typeof TIME_PREFS)[number];
const MAX_DATES = 20;
const HORIZON_DAYS = 90;

/** Courses whose Phase 3 is the learner's current step (Phase 1 and 2 done, not yet assessed). */
export function phase3ReadyCourses(journeys: CourseJourney[]): JourneyCourse[] {
  return journeys.filter(j => j.steps.some(s => s.key === "phase_3" && s.status === "current")).map(j => j.course);
}

/** Today's date in Nairobi as YYYY-MM-DD. */
export function nairobiDay(d: Date = new Date()): string {
  return new Date(d.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Keeps valid, unique, future dates within the next 90 days, sorted. */
export function cleanRequestedDates(dates: string[], today: string = nairobiDay()): string[] {
  const end = nairobiDay(new Date(Date.parse(`${today}T00:00:00Z`) + HORIZON_DAYS * 24 * 60 * 60 * 1000));
  const ok = dates
    .map(s => s.trim())
    .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && nairobiDay(new Date(Date.parse(`${s}T00:00:00Z`))) === s)
    .filter(s => s > today && s <= end);
  return Array.from(new Set(ok)).sort().slice(0, MAX_DATES);
}

export type Phase3Request = { id: number; courses: JourneyCourse[]; dates: string[]; timePref: TimePref; note: string | null; status: string; updatedAt: Date };

export async function getRequest(db: Db, userId: number): Promise<Phase3Request | null> {
  const [r] = rowsOf(await db.execute(sql`SELECT id, courses, dates_json, time_pref, note, status, updated_at FROM phase3_day_requests WHERE user_id = ${userId} LIMIT 1`));
  if (!r) return null;
  let dates: string[] = [];
  try { dates = JSON.parse(r.dates_json); } catch { /* empty */ }
  return { id: Number(r.id), courses: String(r.courses).split(",").filter(Boolean) as JourneyCourse[], dates, timePref: (TIME_PREFS as readonly string[]).includes(r.time_pref) ? r.time_pref : "any", note: r.note ?? null, status: String(r.status), updatedAt: new Date(r.updated_at) };
}

export async function saveRequest(db: Db, userId: number, courses: JourneyCourse[], dates: string[], timePref: TimePref, note: string | null) {
  const datesJson = JSON.stringify(dates);
  const c = courses.join(",");
  await db.execute(sql`INSERT INTO phase3_day_requests (user_id, courses, dates_json, time_pref, note, status)
    VALUES (${userId}, ${c}, ${datesJson}, ${timePref}, ${note}, 'open')
    ON DUPLICATE KEY UPDATE courses = VALUES(courses), dates_json = VALUES(dates_json), time_pref = VALUES(time_pref), note = VALUES(note), status = 'open'`);
}

export async function withdrawRequest(db: Db, userId: number) {
  await db.execute(sql`UPDATE phase3_day_requests SET status = 'withdrawn' WHERE user_id = ${userId}`);
}

export type RequestedDay = { date: string; learners: number; byCourse: Record<string, number>; morning: number; afternoon: number; names: string[] };

/** Open requests from learners still waiting for Phase 3, counted by day (today onward). */
export async function summariseOpenRequests(db: Db): Promise<{ learners: number; days: RequestedDay[]; requests: Array<{ userId: number; name: string; courses: string[]; dates: string[]; timePref: string; note: string | null }> }> {
  const rows = rowsOf(await db.execute(sql`
    SELECT r.user_id AS userId, u.name AS name, r.courses, r.dates_json, r.time_pref, r.note
    FROM phase3_day_requests r JOIN users u ON u.id = r.user_id
    WHERE r.status = 'open'
      AND NOT EXISTS (SELECT 1 FROM trainingAttendance a JOIN trainingSchedules s ON s.id = a.trainingScheduleId
        WHERE a.staffMemberId = r.user_id AND a.attendanceStatus <> 'cancelled' AND s.status = 'scheduled' AND s.scheduledDate > NOW() AND s.trainingType IN ('hands_on','hybrid'))
    ORDER BY r.updated_at DESC`));
  // Courses already assessed drop out of the count.
  const signed = rowsOf(await db.execute(sql`SELECT userId, programType FROM enrollments WHERE practicalSkillsSignedOff = 1 AND programType IN ('bls','acls','pals','nrp')`));
  const signedSet = new Set(signed.map(x => `${x.userId}:${x.programType}`));
  const today = nairobiDay();
  const map = new Map<string, RequestedDay>();
  const requests = rows.map(r => {
    let dates: string[] = [];
    try { dates = JSON.parse(r.dates_json); } catch { /* skip */ }
    const courses = String(r.courses).split(",").filter(c => c && !signedSet.has(`${r.userId}:${c}`));
    const future = courses.length ? dates.filter(dt => dt >= today) : [];
    for (const dt of future) {
      const day = map.get(dt) ?? { date: dt, learners: 0, byCourse: {}, morning: 0, afternoon: 0, names: [] };
      day.learners++;
      for (const c of courses) day.byCourse[c] = (day.byCourse[c] ?? 0) + 1;
      if (r.time_pref === "morning") day.morning++;
      if (r.time_pref === "afternoon") day.afternoon++;
      day.names.push(String(r.name ?? "Learner"));
      map.set(dt, day);
    }
    return { userId: Number(r.userId), name: String(r.name ?? ""), courses, dates: future, timePref: String(r.time_pref), note: r.note ?? null };
  }).filter(r => r.dates.length);
  const days = Array.from(map.values()).sort((a, b) => b.learners - a.learners || a.date.localeCompare(b.date));
  return { learners: requests.length, days, requests };
}

/**
 * When a hands-on session exists on a day a learner asked for, for one of their courses, email them a link to book it.
 * Nothing is booked or confirmed for them: booking runs the usual checks. Each learner hears about a session once.
 */
export async function runPhase3RequestInvites(): Promise<{ sessions: number; invited: number; failed: number }> {
  const { getDb } = await import("../db");
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const sessions = rowsOf(await db.execute(sql`
    SELECT s.id, s.scheduledDate, s.endDate, s.startTime, s.location, s.maxCapacity, s.enrolledCount, c.programType AS course
    FROM trainingSchedules s JOIN courses c ON c.id = s.courseId
    WHERE s.status = 'scheduled' AND s.trainingType IN ('hands_on','hybrid') AND s.scheduledDate > NOW()
      AND s.scheduledDate < DATE_ADD(NOW(), INTERVAL 100 DAY) AND COALESCE(s.enrolledCount, 0) < s.maxCapacity
      AND c.programType IN ('bls','acls','pals','nrp')`));
  const result = { sessions: sessions.length, invited: 0, failed: 0 };
  if (!sessions.length) return result;
  const requests = rowsOf(await db.execute(sql`
    SELECT r.user_id AS userId, r.courses, r.dates_json, u.name, u.email FROM phase3_day_requests r JOIN users u ON u.id = r.user_id
    WHERE r.status = 'open' AND u.email IS NOT NULL AND u.email <> ''`));
  const base = (process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com").replace(/\/$/, "");
  for (const s of sessions) {
    const first = nairobiDay(new Date(s.scheduledDate));
    const last = s.endDate ? nairobiDay(new Date(s.endDate)) : first;
    for (const r of requests) {
      const courses = String(r.courses).split(",");
      if (!courses.includes(String(s.course))) continue;
      let dates: string[] = [];
      try { dates = JSON.parse(r.dates_json); } catch { continue; }
      const hit = dates.find(dt => dt >= first && dt <= last);
      if (!hit) continue;
      const already = rowsOf(await db.execute(sql`SELECT 1 FROM phase3_request_invites WHERE user_id = ${r.userId} AND schedule_id = ${s.id} LIMIT 1`));
      if (already.length) continue;
      // Open learners book with their user id as staffMemberId (courses.bookHandsOnSession).
      const booked = rowsOf(await db.execute(sql`SELECT 1 FROM trainingAttendance WHERE staffMemberId = ${r.userId} AND trainingScheduleId = ${s.id} AND attendanceStatus <> 'cancelled' LIMIT 1`));
      if (booked.length) continue;
      // Re-check that Phase 3 is still their current step for this course.
      let ready: JourneyCourse[] = [];
      try { ready = phase3ReadyCourses(await loadCourseJourneysForUser(db, Number(r.userId))); } catch { continue; }
      if (!ready.includes(s.course)) continue;
      await db.execute(sql`INSERT IGNORE INTO phase3_request_invites (user_id, schedule_id) VALUES (${r.userId}, ${s.id})`);
      const msg = buildPhase3InviteEmail(String(r.name ?? ""), String(s.course), hit, s.startTime ? String(s.startTime) : null, s.location ? String(s.location) : null, `${base}/aha-book-session`);
      const sent = await sendEmail({ to: String(r.email).trim(), subject: msg.subject, textBody: msg.text, htmlBody: msg.html });
      if (!sent.success) {
        await db.execute(sql`DELETE FROM phase3_request_invites WHERE user_id = ${r.userId} AND schedule_id = ${s.id}`);
        result.failed++;
        continue;
      }
      await db.insert(inAppNotifications).values({ userId: Number(r.userId), type: PHASE3_INVITE_TYPE, title: `A ${String(s.course).toUpperCase()} hands-on session is on a day you chose`, body: "Book your place while there is space.", actionUrl: "/aha-book-session", read: false });
      result.invited++;
    }
  }
  return result;
}

export function buildPhase3InviteEmail(name: string, course: string, date: string, startTime: string | null, location: string | null, link: string) {
  const first = name.trim().split(/\s+/)[0] || "there";
  const day = new Date(`${date}T12:00:00+03:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" });
  const title = course.toUpperCase();
  const when = `${day}${startTime ? ` at ${startTime}` : ""}${location ? `, ${location}` : ""}`;
  const subject = `A ${title} hands-on session is on a day you chose: ${day}`;
  const text = `Hello ${first},\n\nYou told us you could attend your ${title} hands-on session (Phase 3) on ${day}. A session is now open then: ${when}.\n\nYour place is not reserved until you book it here:\n${link}\n\nIf that day no longer suits you, update your days on the same page and we will keep looking.\n\nPaeds Resus`;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;line-height:1.5"><p>Hello ${esc(first)},</p><p>You told us you could attend your ${title} hands-on session (Phase 3) on ${esc(day)}. A session is now open then: <strong>${esc(when)}</strong>.</p><p>Your place is not reserved until you book it.</p><p><a href="${esc(link)}" style="display:inline-block;background:#4338ca;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Book this session</a></p><p>If that day no longer suits you, update your days on the same page and we will keep looking.</p><p>Paeds Resus</p></div>`;
  return { subject, text, html };
}
