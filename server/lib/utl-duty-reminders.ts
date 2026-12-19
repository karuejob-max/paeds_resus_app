import { and, eq, gte, gt, inArray } from "drizzle-orm";
import { inAppNotifications, shiftUtlRosters, users } from "../../drizzle/schema";
import { sendEmail } from "../email";
import { getDb } from "../db";

const DAY_MS = 24 * 60 * 60 * 1000;
const REMIND_EVERY_DAYS = 3;
const MAX_PER_RUN = 100;

export type UtlDutyRow = { userId: number; date: string; shiftType: string };

function ordinalSuffix(day: number): string {
  if (day % 100 >= 11 && day % 100 <= 13) return "th";
  if (day % 10 === 1) return "st";
  if (day % 10 === 2) return "nd";
  if (day % 10 === 3) return "rd";
  return "th";
}

export function formatUtlDutyDate(date: string, shiftType: string): string {
  // Shift dates are facility-local roster dates. Noon in Nairobi prevents a
  // date-only value from moving to the previous day in another timezone.
  const parsed = new Date(`${date}T12:00:00+03:00`);
  const day = Number(new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "Africa/Nairobi" }).format(parsed));
  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Nairobi",
  }).format(parsed);
  const shiftLabel = /^(morning|day)$/i.test(shiftType.trim()) ? "Day Shift" : `${shiftType.trim().replace(/\b\w/g, c => c.toUpperCase())} Shift`;
  return dateLabel.replace(/^(\w+), (\w+)/, `$1, $2${ordinalSuffix(day)}`) + ` ${shiftLabel}`;
}

/** Groups future unanswered duties per person (earliest first). */
export function groupPendingByPerson(rows: UtlDutyRow[]): Map<number, UtlDutyRow[]> {
  const out = new Map<number, UtlDutyRow[]>();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const list = out.get(r.userId) ?? [];
    list.push(r);
    out.set(r.userId, list);
  }
  return out;
}

export function buildUtlReminder(duties: UtlDutyRow[], baseUrl: string): { subject: string; text: string; html: string; link: string } {
  const link = `${baseUrl.replace(/\/$/, "")}/my-shift`;
  const first = duties[0];
  const n = duties.length;
  const subject = n === 1 ? "Please accept or decline your unit team leader (UTL) duty" : `Please respond: ${n} unit team leader (UTL) duties`;
  const list = duties.slice(0, 5).map(d => formatUtlDutyDate(d.date, d.shiftType)).join(", ") + (n > 5 ? ` and ${n - 5} more` : "");
  const text = `You have been scheduled as unit team leader (UTL) on ${list}. Your first duty is ${formatUtlDutyDate(first.date, first.shiftType)}. The page explains what is expected of you (crash-cart check, receiving ERT activations, your ERT role). You can accept in one tap, or decline with a reason so your department can find cover: ${link}\n\nPaeds Resus`;
  const html = `<p>You have been scheduled as unit team leader (UTL) on <strong>${list}</strong>.</p><p>The page explains what is expected of you: the crash-cart check, receiving ERT activations, and your ERT role. Accept in one tap, or decline with a reason so your department can find cover.</p><p><a href="${link}">Accept or decline my duty</a></p><p>Paeds Resus</p>`;
  return { subject, text, html, link };
}

/** Emails (and notifies in-app) people with unanswered future UTL duties, at most every few days. */
export async function runUtlDutyReminders(): Promise<{ people: number; sent: number; failed: number; skipped: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const rows = await db.select({ userId: shiftUtlRosters.utlUserId, date: shiftUtlRosters.shiftDate, shiftType: shiftUtlRosters.shiftType })
    .from(shiftUtlRosters)
    .where(and(eq(shiftUtlRosters.assignmentStatus, "pending_acceptance"), gte(shiftUtlRosters.shiftDate, today)));
  const grouped = groupPendingByPerson(rows.map(r => ({ userId: r.userId as number, date: r.date.toISOString().slice(0, 10), shiftType: String(r.shiftType) })));
  const ids = [...grouped.keys()];
  const result = { people: ids.length, sent: 0, failed: 0, skipped: 0 };
  if (!ids.length) return result;
  const recent = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications)
    .where(and(eq(inAppNotifications.type, "utl_duty_reminder"), inArray(inAppNotifications.userId, ids), gt(inAppNotifications.createdAt, new Date(Date.now() - REMIND_EVERY_DAYS * DAY_MS))));
  const recentSet = new Set(recent.map(r => r.userId));
  const people = await db.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, ids));
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  for (const p of people) {
    if (result.sent + result.failed >= MAX_PER_RUN) break;
    if (!p.email || recentSet.has(p.id)) { result.skipped++; continue; }
    const msg = buildUtlReminder(grouped.get(p.id)!, baseUrl);
    const sent = await sendEmail({ to: p.email, subject: msg.subject, textBody: msg.text, htmlBody: msg.html });
    if (!sent.success) { result.failed++; continue; }
    result.sent++;
    await db.insert(inAppNotifications).values({ userId: p.id, type: "utl_duty_reminder", title: "Please respond to your UTL duty", body: msg.text.split("\n")[0], actionUrl: "/my-shift", read: false });
  }
  return result;
}
