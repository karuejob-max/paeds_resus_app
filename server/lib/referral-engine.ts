import { and, eq, gte, gt, inArray } from "drizzle-orm";
import { completeFourReferrals, ierpProgramEnrollments, inAppNotifications, nerpOfferEnrollments, users } from "../../drizzle/schema";
import { sendEmail } from "../email";
import { getDb } from "../db";
import { displayName, NRP_AT, PALS_AT, referralRank, shareMessage, whatsappUrl, withRef } from "../../shared/referral-share";
import { countQualifiedReferrals, hasPaidFirstInstalment, referralCodeForUser } from "./complete-four-referrals";
import { monthKey, nairobiMonthStart } from "./instalment-reminders";

const THANKS_TYPE = "referrer_thanks";
const RALLY_TYPE = "weekly_rally";
const MAX_PER_RUN = 150;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function paidSet(db: any, ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const [nerp, ierp] = await Promise.all([
    db.select({ userId: nerpOfferEnrollments.userId }).from(nerpOfferEnrollments).where(and(inArray(nerpOfferEnrollments.userId, ids), gt(nerpOfferEnrollments.amountPaidKes, "0"))),
    db.select({ userId: ierpProgramEnrollments.userId }).from(ierpProgramEnrollments).where(and(inArray(ierpProgramEnrollments.userId, ids), gt(ierpProgramEnrollments.totalPaidAmount, "0"))),
  ]);
  return new Set([...nerp, ...ierp].map((r: any) => Number(r.userId)));
}

export type LeaderRow = { userId: number; label: string; count: number; rank: string };

/** Top referrers since `since`, counting only colleagues who really paid. Names are shortened to "First L.". */
export async function getLeaderboard(db: any, since: Date, limit = 10): Promise<LeaderRow[]> {
  const rows = await db.select({ referrer: completeFourReferrals.referrerUserId, referred: completeFourReferrals.referredUserId }).from(completeFourReferrals).where(gte(completeFourReferrals.createdAt, since));
  if (!rows.length) return [];
  const paid = await paidSet(db, [...new Set<number>(rows.map((r: any) => Number(r.referred)))]);
  const counts = new Map<number, number>();
  for (const r of rows) {
    if (Number(r.referrer) === Number(r.referred) || !paid.has(Number(r.referred))) continue;
    counts.set(Number(r.referrer), (counts.get(Number(r.referrer)) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  if (!top.length) return [];
  const names = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, top.map(t => t[0])));
  const byId = new Map<number, string>(names.map((n: any) => [Number(n.id), n.name]));
  return top.map(([userId, count]) => ({ userId, label: displayName(byId.get(userId)), count, rank: referralRank(count).title }));
}

function shell(inner: string, footer: string) {
  return `<!doctype html><html><body style="margin:0;background:#f2f6f6;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f6f6;padding:24px 12px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#fff;padding:22px 28px 14px;border-bottom:4px solid #0a5a63"><img src="https://www.paedsresus.com/paeds-resus-logo-brand.png" alt="Paeds Resus" width="150" style="display:block;border:0;height:auto"></td></tr>
${inner}
<tr><td style="background:#f2f6f6;padding:14px 28px;color:#7a8896;font-size:11px;line-height:1.5">Paeds Resus Limited | 0706 781 260 | 0710 606 854 | paedsresus254@gmail.com<br>${esc(footer)}</td></tr></table></td></tr></table></body></html>`;
}

function shareBlock(base: string, code: string, campaign: string) {
  const nurse = withRef(base, "/programs/nerp-acls", code, campaign);
  const intern = withRef(base, "/programs/ierp", code, campaign);
  const group = shareMessage("group", nurse);
  return {
    html: `<div style="background:#eef6f6;border-radius:10px;padding:16px 18px">
<div style="color:#0a5a63;font-size:12px;font-weight:700;letter-spacing:.06em">SHARE IN YOUR GROUP IN ONE TAP</div>
<p style="margin:8px 0 12px;color:#33475b;font-size:14px;line-height:1.5">Ward group, class group or intern cohort: this opens WhatsApp with the message already written.</p>
<a href="${esc(whatsappUrl(shareMessage("nurse", nurse)))}" style="display:inline-block;background:#25a244;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 16px;border-radius:8px;margin:0 8px 8px 0">Share with nurses</a><a href="${esc(whatsappUrl(shareMessage("intern", intern)))}" style="display:inline-block;background:#0a5a63;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 16px;border-radius:8px;margin:0 8px 8px 0">Share with interns</a><a href="${esc(whatsappUrl(group))}" style="display:inline-block;color:#0a5a63;text-decoration:none;font-weight:700;font-size:14px;padding:11px 6px">Rally my whole team</a></div>`,
    text: `Share with nurses: ${whatsappUrl(shareMessage("nurse", nurse))}\nShare with interns: ${whatsappUrl(shareMessage("intern", intern))}\nRally my whole team: ${whatsappUrl(group)}`,
  };
}

export function buildReferrerThanksEmail(opts: { baseUrl: string; referrerName: string; friendFirstName: string; count: number; code: string }) {
  const first = (opts.referrerName || "").trim().split(/\s+/)[0] || "there";
  const rank = referralRank(opts.count);
  const unlocked = opts.count >= NRP_AT ? "You have unlocked PALS and NRP." : opts.count >= PALS_AT ? "You have unlocked PALS." : "";
  const subject = opts.count >= NRP_AT ? `${first}, you unlocked PALS and NRP` : opts.count >= PALS_AT ? `${first}, PALS is unlocked` : `${opts.friendFirstName} just joined through your link`;
  const line = `${opts.friendFirstName} joined Paeds Resus through your link and paid their first instalment. Thank you for bringing a colleague. That is one more provider who will be ready on the day it matters.`;
  const progress = `${opts.count} of ${NRP_AT} colleagues so far. Your rank: ${rank.title}.${rank.next ? ` ${rank.next}.` : ""}`;
  const share = shareBlock(opts.baseUrl, opts.code, "referrer-thanks");
  const html = shell(
    `<tr><td style="padding:26px 28px 8px"><h1 style="margin:0 0 10px;color:#0b3a40;font-size:22px">Thank you, ${esc(first)}.</h1><p style="margin:0;color:#33475b;font-size:15px;line-height:1.6">${esc(line)}</p></td></tr>
<tr><td style="padding:12px 28px"><div style="border:1px solid #dfe7e9;border-radius:10px;padding:14px 18px;background:#fafcfe"><div style="color:#f47b20;font-size:12px;font-weight:700;letter-spacing:.06em">YOUR RANK: ${esc(rank.title.toUpperCase())}</div><p style="margin:6px 0 0;color:#0b3a40;font-size:15px;font-weight:700">${esc(progress)}</p>${unlocked ? `<p style="margin:6px 0 0;color:#33475b;font-size:14px">${esc(unlocked)} It opens after you complete ACLS.</p>` : ""}</div></td></tr>
<tr><td style="padding:8px 28px 22px">${share.html}<p style="margin:16px 0 0;color:#0b3a40;font-size:14px">With thanks,<br><strong>Job Karue</strong><br>CEO, Paeds Resus Limited</p></td></tr>`,
    "You are receiving this because a colleague you referred joined Paeds Resus."
  );
  const text = `Thank you, ${first}.\n\n${line}\n\n${progress}${unlocked ? `\n${unlocked} It opens after you complete ACLS.` : ""}\n\n${share.text}\n\nWith thanks,\nJob Karue, CEO, Paeds Resus Limited`;
  return { subject, html, text };
}

/** Tells a referrer, once per colleague, that the colleague has paid. Safe to run every few minutes. */
export async function runReferrerThanks(): Promise<{ sent: number; failed: number; skipped: number }> {
  const out = { sent: 0, failed: 0, skipped: 0 };
  const db = await getDb();
  if (!db) return out;
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  const since = new Date(Date.now() - 45 * 86_400_000);
  const refs = await db.select().from(completeFourReferrals).where(gte(completeFourReferrals.createdAt, since)).limit(500);
  if (!refs.length) return out;
  const paid = await paidSet(db, refs.map((r: any) => Number(r.referredUserId)));
  const candidates = refs.filter((r: any) => paid.has(Number(r.referredUserId)) && Number(r.referrerUserId) !== Number(r.referredUserId));
  if (!candidates.length) return out;
  const markers = candidates.map((r: any) => `${THANKS_TYPE}:${r.referredUserId}`);
  const done = await db.select({ type: inAppNotifications.type }).from(inAppNotifications).where(inArray(inAppNotifications.type, markers));
  const doneSet = new Set(done.map((d: any) => d.type));
  const todo = candidates.filter((r: any) => !doneSet.has(`${THANKS_TYPE}:${r.referredUserId}`)).slice(0, MAX_PER_RUN);
  for (const r of todo) {
    const referrerId = Number(r.referrerUserId), friendId = Number(r.referredUserId);
    try {
      const [referrer] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, referrerId)).limit(1);
      const [friend] = await db.select({ name: users.name }).from(users).where(eq(users.id, friendId)).limit(1);
      if (!referrer?.email?.trim()) { out.skipped++; continue; }
      const marker = `${THANKS_TYPE}:${friendId}`;
      // Claim first so the same colleague can never be announced twice.
      await db.insert(inAppNotifications).values({ userId: referrerId, type: marker, title: "A colleague joined through your link", body: `${(friend?.name || "A colleague").trim().split(/\s+/)[0]} paid their first instalment.`, actionUrl: "/learn", read: false });
      const count = await countQualifiedReferrals(db, referrerId);
      const mail = buildReferrerThanksEmail({ baseUrl, referrerName: referrer.name ?? "", friendFirstName: (friend?.name || "A colleague").trim().split(/\s+/)[0] || "A colleague", count, code: referralCodeForUser(referrerId) });
      const res = await sendEmail({ to: referrer.email.trim(), subject: mail.subject, htmlBody: mail.html, textBody: mail.text });
      if (!res.success) {
        await db.delete(inAppNotifications).where(and(eq(inAppNotifications.userId, referrerId), eq(inAppNotifications.type, marker)));
        out.failed++;
      } else out.sent++;
    } catch (error) {
      console.error("[ReferrerThanks] failed", referrerId, friendId, error instanceof Error ? error.message : error);
      out.failed++;
    }
  }
  return out;
}

/** Monday key such as "2026-W50" in Nairobi time, so each learner gets one weekly rally per week. */
export function weekKey(d: Date): string {
  const eat = new Date(d.getTime() + 3 * 3_600_000);
  const day = (eat.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(Date.UTC(eat.getUTCFullYear(), eat.getUTCMonth(), eat.getUTCDate() - day));
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, "0")}-${String(monday.getUTCDate()).padStart(2, "0")}`;
}

export function buildRallyEmail(opts: { baseUrl: string; name: string; count: number; code: string; leaders: LeaderRow[]; month: string }) {
  const first = (opts.name || "").trim().split(/\s+/)[0] || "there";
  const rank = referralRank(opts.count);
  const share = shareBlock(opts.baseUrl, opts.code, "weekly-rally");
  const subject = `${first}, this week's rally: who will you bring?`;
  const board = opts.leaders.length
    ? opts.leaders.map((l, i) => `${i + 1}. ${l.label}: ${l.count} colleague${l.count === 1 ? "" : "s"} (${l.rank})`).join("\n")
    : "Nobody has brought a colleague yet this month. The top spot is open.";
  const boardHtml = opts.leaders.length
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${opts.leaders.map((l, i) => `<tr><td style="padding:5px 0;color:#0b3a40;font-size:14px;width:28px;font-weight:700">${i + 1}</td><td style="padding:5px 0;color:#0b3a40;font-size:14px">${esc(l.label)} <span style="color:#7a8896;font-size:12px">${esc(l.rank)}</span></td><td align="right" style="padding:5px 0;color:#0a5a63;font-size:14px;font-weight:700">${l.count}</td></tr>`).join("")}</table>`
    : `<p style="margin:0;color:#33475b;font-size:14px">Nobody has brought a colleague yet this month. The top spot is open.</p>`;
  const status = `${opts.count} of ${NRP_AT} colleagues. Your rank: ${rank.title}.${rank.next ? ` ${rank.next}.` : " You are at the top of the ladder."}`;
  const html = shell(
    `<tr><td style="padding:26px 28px 8px"><h1 style="margin:0 0 10px;color:#0b3a40;font-size:22px">Hello ${esc(first)},</h1><p style="margin:0;color:#33475b;font-size:15px;line-height:1.6">One message in a ward group can change how ready a whole team is. This week, share once. Every colleague who enrols and pays their first instalment moves you up.</p></td></tr>
<tr><td style="padding:12px 28px"><div style="border:1px solid #dfe7e9;border-radius:10px;padding:14px 18px;background:#fafcfe"><div style="color:#f47b20;font-size:12px;font-weight:700;letter-spacing:.06em">YOU</div><p style="margin:6px 0 0;color:#0b3a40;font-size:15px;font-weight:700">${esc(status)}</p></div></td></tr>
<tr><td style="padding:4px 28px 12px"><div style="border:1px solid #dfe7e9;border-radius:10px;padding:14px 18px"><div style="color:#0a5a63;font-size:12px;font-weight:700;letter-spacing:.06em;margin-bottom:6px">TOP REFERRERS, ${esc(opts.month)}</div>${boardHtml}</div></td></tr>
<tr><td style="padding:8px 28px 22px">${share.html}<p style="margin:16px 0 0;color:#5b6b7b;font-size:13px">Reply to this email any time and we will stop the weekly rally.</p><p style="margin:14px 0 0;color:#0b3a40;font-size:14px">With thanks,<br><strong>Job Karue</strong><br>CEO, Paeds Resus Limited</p></td></tr>`,
    "You are receiving this because you are learning with Paeds Resus."
  );
  const text = `Hello ${first},\n\nOne message in a ward group can change how ready a whole team is. This week, share once.\n\nYou: ${status}\n\nTop referrers, ${opts.month}:\n${board}\n\n${share.text}\n\nReply to this email any time and we will stop the weekly rally.\n\nJob Karue, CEO, Paeds Resus Limited`;
  return { subject, html, text };
}

/** Learners on NERP or IERP who have paid at least once and have not yet reached the top of the ladder. */
export async function listRallyRecipients(db: any): Promise<{ userId: number; name: string; email: string }[]> {
  const [nerp, ierp] = await Promise.all([
    db.select({ userId: nerpOfferEnrollments.userId }).from(nerpOfferEnrollments).where(and(eq(nerpOfferEnrollments.status, "active"), gt(nerpOfferEnrollments.amountPaidKes, "0"))),
    db.select({ userId: ierpProgramEnrollments.userId }).from(ierpProgramEnrollments).where(and(eq(ierpProgramEnrollments.lifecycleStatus, "active"), gt(ierpProgramEnrollments.totalPaidAmount, "0"))),
  ]);
  const ids = [...new Set<number>([...nerp, ...ierp].map((r: any) => Number(r.userId)))];
  if (!ids.length) return [];
  const rows = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, ids));
  return rows.filter((u: any) => u.email?.trim()).map((u: any) => ({ userId: Number(u.id), name: u.name ?? "", email: String(u.email).trim() }));
}

/** Sends the Monday rally. One per learner per week. */
export async function runWeeklyRally(now = new Date()): Promise<{ sent: number; failed: number; skipped: number }> {
  const out = { sent: 0, failed: 0, skipped: 0 };
  const db = await getDb();
  if (!db) return out;
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  const marker = `${RALLY_TYPE}:${weekKey(now)}`;
  const recipients = await listRallyRecipients(db);
  if (!recipients.length) return out;
  const done = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications).where(and(eq(inAppNotifications.type, marker), inArray(inAppNotifications.userId, recipients.map(r => r.userId))));
  const doneSet = new Set(done.map((d: any) => Number(d.userId)));
  const leaders = await getLeaderboard(db, nairobiMonthStart(now), 5);
  const monthName = now.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", month: "long", year: "numeric" });
  for (const r of recipients) {
    if (out.sent + out.failed >= MAX_PER_RUN) break;
    if (doneSet.has(r.userId)) { out.skipped++; continue; }
    try {
      const count = await countQualifiedReferrals(db, r.userId);
      const mail = buildRallyEmail({ baseUrl, name: r.name, count, code: referralCodeForUser(r.userId), leaders, month: monthName });
      const res = await sendEmail({ to: r.email, subject: mail.subject, htmlBody: mail.html, textBody: mail.text });
      if (!res.success) { out.failed++; continue; }
      out.sent++;
      try {
        await db.insert(inAppNotifications).values({ userId: r.userId, type: marker, title: "This week's rally", body: "Share once in your group and bring a colleague.", actionUrl: "/learn", read: false });
      } catch { /* the email is already sent; the marker is best effort */ }
    } catch (error) {
      console.error("[WeeklyRally] failed", r.userId, error instanceof Error ? error.message : error);
      out.failed++;
    }
  }
  return out;
}

export { monthKey, hasPaidFirstInstalment };
