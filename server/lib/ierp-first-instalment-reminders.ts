import { switchedUserIds } from "./code-ready-switch";
import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { ierpInternProfiles, ierpProgramEnrollments, inAppNotifications, users } from "../../drizzle/schema";
import { sendEmail } from "../email";
import { getDb } from "../db";
import { IERP_INSTALMENT_KES, getIerpPaymentAccess } from "./ierp-program-state";

const DAY_MS = 24 * 60 * 60 * 1000;
const REMIND_EVERY_DAYS = 5;
const MAX_PER_RUN = 100;
const TYPE = "ierp_first_instalment_reminder";

export function buildIerpFirstInstalmentReminder(name: string, baseUrl: string): { subject: string; text: string; html: string; link: string } {
  const link = `${baseUrl.replace(/\/$/, "")}/programs/ierp/enroll#ierp-payment`;
  const first = name.trim().split(/\s+/)[0] || "there";
  const subject = "Your IERP learning opens with your first KES 2,500";
  const text = `Hello ${first},\n\nYour IERP place is ready. Your first instalment (from KES ${IERP_INSTALMENT_KES.toLocaleString()}, by M-Pesa) opens the BLS and ACLS coursework and simulation practice, including self-paced scenarios and team sessions. You do not need to wait for your posting letter to be verified.\n\nPay and start here: ${link}\n\nThe rest can follow in instalments (Lipa Mdogo Mdogo); the full fee is needed before Phase 3. Your IERP runs for your internship year.\n\nPaeds Resus`;
  const html = `<p>Hello ${first},</p><p>Your IERP place is ready. Your <strong>first instalment (from KES ${IERP_INSTALMENT_KES.toLocaleString()}, by M-Pesa)</strong> opens the BLS and ACLS coursework and simulation practice, including self-paced scenarios and team sessions. You do not need to wait for your posting letter to be verified.</p><p><a href="${link}">Pay and start here</a></p><p>The rest can follow in instalments (Lipa Mdogo Mdogo); the full fee is needed before Phase 3. Your IERP runs for your internship year.</p><p>Paeds Resus</p>`;
  return { subject, text, html, link };
}

/** Emails and notifies active IERP interns who have not made a first payment (each at most every 5 days). */
export async function runIerpFirstInstalmentReminders(): Promise<{ locked: number; sent: number; failed: number; skipped: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const rows = await db
    .select({ program: ierpProgramEnrollments, profile: ierpInternProfiles, name: users.name, email: users.email })
    .from(ierpProgramEnrollments)
    .innerJoin(ierpInternProfiles, eq(ierpInternProfiles.userId, ierpProgramEnrollments.userId))
    .innerJoin(users, eq(users.id, ierpProgramEnrollments.userId))
    .where(and(eq(ierpProgramEnrollments.lifecycleStatus, "active"), ne(ierpProgramEnrollments.paymentStatus, "not_required"), inArray(ierpInternProfiles.status, ["pending", "verified"])));
  const now = new Date();
  const switched = await switchedUserIds(db, rows.map(r => r.program.userId));
  const locked = rows.filter(r => !switched.has(r.program.userId) && getIerpPaymentAccess({ ...r.program, effectiveCommencementDate: r.profile.effectiveCommencementDate }, now).paymentLockoutActive);
  const result = { locked: locked.length, sent: 0, failed: 0, skipped: 0 };
  if (!locked.length) return result;
  const ids = locked.map(r => r.program.userId);
  const recent = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications)
    .where(and(eq(inAppNotifications.type, TYPE), inArray(inAppNotifications.userId, ids), gt(inAppNotifications.createdAt, new Date(Date.now() - REMIND_EVERY_DAYS * DAY_MS))));
  const recentSet = new Set(recent.map(r => r.userId));
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  for (const r of locked) {
    if (result.sent + result.failed >= MAX_PER_RUN) break;
    const email = r.email?.trim();
    if (!email || recentSet.has(r.program.userId)) { result.skipped++; continue; }
    const msg = buildIerpFirstInstalmentReminder(r.name ?? "", baseUrl);
    const sent = await sendEmail({ to: email, subject: msg.subject, textBody: msg.text, htmlBody: msg.html });
    if (!sent.success) { result.failed++; continue; }
    result.sent++;
    await db.insert(inAppNotifications).values({ userId: r.program.userId, type: TYPE, title: "Pay your first IERP instalment", body: "From KES 2,500 opens your coursework. No need to wait for verification.", actionUrl: "/programs/ierp/enroll#ierp-payment", read: false });
  }
  return result;
}
