import { and, eq, gt, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { inAppNotifications, institutionDutyEntries, institutionDutyRotas, institutionalStaffMembers, professionalCredentials, users } from "../../drizzle/schema";
import { nairobiToday, nextDay } from "../../shared/duty-rota";
import { sendEmail } from "../email";
import { getDb } from "../db";
import { isRegisteredRnProfile } from "./iers-provider-eligibility";
import { utlEligibleLicences } from "./licence-facts";

const DAY_MS = 24 * 60 * 60 * 1000;
const REMIND_EVERY_DAYS = 7;
const MAX_PER_RUN = 100;
const WINDOW_DAYS = 30;
const TYPE = "licence_for_rota_reminder";

export function buildLicenceRotaReminder(baseUrl: string): { subject: string; text: string; html: string; link: string } {
  const link = `${baseUrl.replace(/\/$/, "")}/provider-profile?returnTo=%2Fmy-shift#professional-credentials`;
  const subject = "Please add your nursing licence so you can lead with your team";
  const text = `You are on your department's duty rota. Please add your nursing licence (an expired one is fine) so you can take your turn as unit team leader (UTL) and in the emergency response team (ERT), supporting your pole and department. It takes a minute: upload a photo of your licence and we will remind you when it needs renewing. ${link}\n\nPaeds Resus`;
  const html = `<p>You are on your department's duty rota.</p><p>Please add your <strong>nursing licence</strong> (an expired one is fine) so you can take your turn as unit team leader (UTL) and in the emergency response team (ERT), supporting your pole and department.</p><p>It takes a minute: upload a photo of your licence and we will remind you when it needs renewing.</p><p><a href="${link}">Add my licence</a></p><p>Paeds Resus</p>`;
  return { subject, text, html, link };
}

/** Emails (and notifies in-app) rota nurses with no licence on file, at most once a week each. */
export async function runLicenceRotaReminders(): Promise<{ onRota: number; missing: number; sent: number; failed: number; skipped: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const today = nairobiToday();
  let last = today;
  for (let i = 1; i < WINDOW_DAYS; i++) last = nextDay(last);
  const rows = await db
    .selectDistinct({ userId: institutionDutyEntries.userId, email: users.email, staffRole: institutionalStaffMembers.staffRole, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
    .from(institutionDutyEntries)
    .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
    .innerJoin(institutionalStaffMembers, eq(institutionalStaffMembers.id, institutionDutyEntries.staffMemberId))
    .innerJoin(users, eq(users.id, institutionDutyEntries.userId))
    .where(and(eq(institutionDutyEntries.kind, "work"), isNotNull(institutionDutyEntries.userId), gte(institutionDutyEntries.dutyDate, today), lte(institutionDutyEntries.dutyDate, last)));
  const nurses = rows.filter(r => r.userId != null && isRegisteredRnProfile(r));
  const ids = [...new Set(nurses.map(r => r.userId as number))];
  const result = { onRota: ids.length, missing: 0, sent: 0, failed: 0, skipped: 0 };
  if (!ids.length) return result;
  const { eligible } = await utlEligibleLicences(db, ids);
  const missingIds = ids.filter(id => !eligible.has(id));
  result.missing = missingIds.length;
  if (!missingIds.length) return result;
  const recent = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications)
    .where(and(eq(inAppNotifications.type, TYPE), inArray(inAppNotifications.userId, missingIds), gt(inAppNotifications.createdAt, new Date(Date.now() - REMIND_EVERY_DAYS * DAY_MS))));
  const recentSet = new Set(recent.map(r => r.userId));
  const emails = new Map(nurses.map(r => [r.userId as number, r.email]));
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  const msg = buildLicenceRotaReminder(baseUrl);
  for (const id of missingIds) {
    if (result.sent + result.failed >= MAX_PER_RUN) break;
    const email = emails.get(id);
    if (!email || recentSet.has(id)) { result.skipped++; continue; }
    const sent = await sendEmail({ to: email, subject: msg.subject, textBody: msg.text, htmlBody: msg.html });
    if (!sent.success) { result.failed++; continue; }
    result.sent++;
    await db.insert(inAppNotifications).values({ userId: id, type: TYPE, title: "Add your nursing licence", body: "You are on the duty rota. Add your licence (an expired one is fine) so you can take your turn as unit team leader and in the emergency response team.", actionUrl: "/provider-profile?returnTo=%2Fmy-shift#professional-credentials", read: false });
  }
  return result;
}


const ALL_NURSES_TYPE = "licence_update_reminder";
const ALL_NURSES_MAX_PER_RUN = 150;

export function buildLicenceUpdateReminder(baseUrl: string): { subject: string; text: string; html: string; link: string } {
  const link = `${baseUrl.replace(/\/$/, "")}/provider-profile#professional-credentials`;
  const subject = "Please update your nursing licence on Paeds Resus";
  const text = `Please add or renew your nursing licence on your Paeds Resus profile. It keeps your profile current, lets your department include you in unit team leader (UTL) and emergency response turns, and lets us remind you before it expires. It takes a minute: upload a photo of your licence. ${link}\n\nPaeds Resus`;
  const html = `<p>Please add or renew your <strong>nursing licence</strong> on your Paeds Resus profile.</p><p>It keeps your profile current, lets your department include you in unit team leader (UTL) and emergency response turns, and lets us remind you before it expires.</p><p>It takes a minute: upload a photo of your licence.</p><p><a href="${link}">Update my licence</a></p><p>Paeds Resus</p>`;
  return { subject, text, html, link };
}

/**
 * Every nurse account (admins excluded) with no licence on file, or only an expired one, gets one email and one in-app
 * notice, at most once a week each. A licence waiting for review or a current one means they have already updated it.
 */
export async function runLicenceUpdateReminders(): Promise<{ nurses: number; needing: number; sent: number; failed: number; skipped: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const rows = await db
    .select({ userId: users.id, email: users.email, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
    .from(users)
    .where(and(eq(users.role, "user"), isNotNull(users.email)));
  const nurses = rows.filter(r => isRegisteredRnProfile({ providerType: r.providerType, cadre: r.cadre, cadreOther: r.cadreOther }));
  const ids = nurses.map(r => r.userId);
  const result = { nurses: ids.length, needing: 0, sent: 0, failed: 0, skipped: 0 };
  if (!ids.length) return result;
  const creds = await db.select({ userId: professionalCredentials.userId, status: professionalCredentials.status, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials)
    .where(and(inArray(professionalCredentials.userId, ids), eq(professionalCredentials.credentialType, "regulatory_license"), inArray(professionalCredentials.status, ["verified", "pending"])));
  const now = Date.now();
  const upToDate = new Set(creds.filter(c => c.status === "pending" || !c.expiresAt || c.expiresAt.getTime() >= now).map(c => c.userId));
  const needing = nurses.filter(n => !upToDate.has(n.userId));
  result.needing = needing.length;
  if (!needing.length) return result;
  const recent = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications)
    .where(and(eq(inAppNotifications.type, ALL_NURSES_TYPE), inArray(inAppNotifications.userId, needing.map(n => n.userId)), gt(inAppNotifications.createdAt, new Date(Date.now() - REMIND_EVERY_DAYS * DAY_MS))));
  const recentSet = new Set(recent.map(r => r.userId));
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  const msg = buildLicenceUpdateReminder(baseUrl);
  for (const n of needing) {
    if (result.sent + result.failed >= ALL_NURSES_MAX_PER_RUN) break;
    if (!n.email || recentSet.has(n.userId)) { result.skipped++; continue; }
    const sent = await sendEmail({ to: n.email, subject: msg.subject, textBody: msg.text, htmlBody: msg.html });
    if (!sent.success) { result.failed++; continue; }
    result.sent++;
    await db.insert(inAppNotifications).values({ userId: n.userId, type: ALL_NURSES_TYPE, title: "Update your nursing licence", body: "Add or renew your nursing licence so your profile is current and your department can include you in UTL and emergency response turns.", actionUrl: "/provider-profile#professional-credentials", read: false });
  }
  return result;
}
