import { and, eq, gt, inArray } from "drizzle-orm";
import { enrollments, inAppNotifications, userNotificationPreferences, users } from "../../drizzle/schema";
import type { CourseJourney } from "../../shared/training-journey";
import { sendEmail } from "../email";
import { getDb } from "../db";
import { JOURNEY_COURSES, loadCourseJourneysForUser } from "./training-journey-loader";
import { usersWithRecentStageEmail } from "./life-support-milestones";

const DAY_MS = 24 * 60 * 60 * 1000;
const REMIND_EVERY_DAYS = 14;
const MAX_PER_RUN = 60;
const TYPE = "life_support_next_step";

/**
 * The one step to remind a learner about: the first unfinished course that has something the learner can do now.
 * A course waiting only on our verification has no step for the learner, so it is skipped rather than nagged about.
 */
export function pickNextStep(journeys: CourseJourney[]): { journey: CourseJourney; label: string; destination: string } | null {
  for (const j of journeys) {
    if (j.percentComplete >= 100 || !j.next) continue;
    return { journey: j, label: j.next.label, destination: j.next.destination };
  }
  return null;
}

export function buildNextStepNudge(name: string, step: { journey: CourseJourney; label: string; destination: string }, baseUrl: string): { subject: string; text: string; html: string; link: string } {
  const link = `${baseUrl.replace(/\/$/, "")}${step.destination.startsWith("/") ? "" : "/"}${step.destination}`;
  const first = name.trim().split(/\s+/)[0] || "there";
  const course = step.journey.title;
  const left = step.journey.leftToDo.length ? `Still ahead: ${step.journey.leftToDo.join(", ")}.` : "";
  const subject = `Your next step in ${course}: ${step.label}`;
  // A BLS learner may already have done BLS somewhere else. One tap on the dashboard closes this enrolment and stops these emails.
  const elsewhereLink = step.journey.course === "bls" ? `${baseUrl.replace(/\/$/, "")}/learner-dashboard#bls-done-elsewhere` : null;
  const elsewhereText = elsewhereLink ? `\nAlready did BLS somewhere else? Tell us here and we will close this enrolment and stop these emails: ${elsewhereLink}\n` : "";
  const elsewhereHtml = elsewhereLink ? `<p>Already did BLS somewhere else? <a href="${elsewhereLink}">Tell us here</a> and we will close this enrolment and stop these emails.</p>` : "";
  const text = `Hello ${first},\n\nYou are ${step.journey.percentComplete}% of the way through your ${course} life support journey. Your next step is: ${step.label}.\n\n${link}\n${elsewhereText}\n${left}\nIf something is in the way, reply to this email and tell us. We would rather help you move than have you stuck.\n\nPaeds Resus`;
  const html = `<p>Hello ${first},</p><p>You are <strong>${step.journey.percentComplete}%</strong> of the way through your ${course} life support journey. Your next step is: <strong>${step.label}</strong>.</p><p><a href="${link}">Continue here</a></p>${left ? `<p>${left}</p>` : ""}${elsewhereHtml}<p>If something is in the way, reply to this email and tell us. We would rather help you move than have you stuck.</p><p>Paeds Resus</p>`;
  return { subject, text, html, link };
}

/** Emails and notifies learners who have started a life support course, with their next step. At most once every 14 days each. */
export async function runNextStepNudges(): Promise<{ candidates: number; sent: number; failed: number; skipped: number; noStep: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const rows = await db
    .selectDistinct({ userId: enrollments.userId, name: users.name, email: users.email })
    .from(enrollments)
    .innerJoin(users, eq(users.id, enrollments.userId))
    .where(and(
      inArray(enrollments.programType, JOURNEY_COURSES),
      eq(enrollments.enrollmentStatus, "active"),
      eq(enrollments.practicalSkillsSignedOff, false),
      eq(users.role, "user"),
    ));
  const people = rows.filter(r => r.email?.trim());
  const result = { candidates: people.length, sent: 0, failed: 0, skipped: 0, noStep: 0 };
  if (!people.length) return result;
  const recent = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications)
    .where(and(eq(inAppNotifications.type, TYPE), inArray(inAppNotifications.userId, people.map(p => p.userId)), gt(inAppNotifications.createdAt, new Date(Date.now() - REMIND_EVERY_DAYS * DAY_MS))));
  const recentSet = new Set(recent.map(r => r.userId));
  // A stage-completion email already carried the next step, so the reminder waits its turn.
  for (const id of await usersWithRecentStageEmail(db, people.map(p => p.userId))) recentSet.add(id);
  // Respect learners who switched off email or course updates.
  const prefs = await db.select({ userId: userNotificationPreferences.userId, email: userNotificationPreferences.emailNotifications, course: userNotificationPreferences.courseUpdates })
    .from(userNotificationPreferences).where(inArray(userNotificationPreferences.userId, people.map(p => p.userId)));
  const optedOut = new Set(prefs.filter(p => !p.email || !p.course).map(p => p.userId));
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  for (const p of people) {
    if (result.sent + result.failed >= MAX_PER_RUN) break;
    if (recentSet.has(p.userId) || optedOut.has(p.userId)) { result.skipped++; continue; }
    let step: ReturnType<typeof pickNextStep> = null;
    try { step = pickNextStep(await loadCourseJourneysForUser(db, p.userId)); } catch (error) { console.warn("[next-step-nudges] journey failed for user", p.userId, error instanceof Error ? error.message : error); result.skipped++; continue; }
    if (!step) { result.noStep++; continue; }
    const msg = buildNextStepNudge(p.name ?? "", step, baseUrl);
    const sent = await sendEmail({ to: p.email!.trim(), subject: msg.subject, textBody: msg.text, htmlBody: msg.html });
    if (!sent.success) { result.failed++; continue; }
    result.sent++;
    await db.insert(inAppNotifications).values({ userId: p.userId, type: TYPE, title: `${step.journey.title}: ${step.label}`, body: `Your next step. ${step.journey.percentComplete}% complete.`, actionUrl: step.destination, read: false });
  }
  return result;
}
