import { and, eq, gt, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { inAppNotifications, institutionDutyEntries, institutionDutyRotas, institutionalStaffMembers, users } from "../../drizzle/schema";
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
