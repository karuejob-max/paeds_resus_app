import { switchedUserIds } from "./code-ready-switch";
import { and, eq, gte, inArray, like } from "drizzle-orm";
import { ierpPayments, ierpProgramEnrollments, inAppNotifications, nerpOfferEnrollments, payments, users } from "../../drizzle/schema";
import { sendEmail } from "../email";
import { getDb } from "../db";
import { formatKes } from "./payment-receipts";

const TYPE = "instalment_reminder";
const MAX_PER_RUN = 150;

export type ReminderKind = "payday" | "missed" | "final";
export type DueLearner = {
  userId: number; name: string; email: string | null; program: "nerp" | "ierp";
  balanceKes: number; paidKes: number; totalKes: number; nextKes: number; lastPaidAt: Date | null;
};

/** First moment of the Nairobi calendar month containing `d` (EAT is UTC+3, no daylight saving). */
export function nairobiMonthStart(d: Date, monthsBack = 0): Date {
  const eat = new Date(d.getTime() + 3 * 3_600_000);
  return new Date(Date.UTC(eat.getUTCFullYear(), eat.getUTCMonth() - monthsBack, 1) - 3 * 3_600_000);
}

export function monthKey(d: Date): string {
  const eat = new Date(d.getTime() + 3 * 3_600_000);
  return `${eat.getUTCFullYear()}-${String(eat.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Kind of reminder for a calendar day in Nairobi: 24th payday heads-up, 1st missed, 8th final. */
export function reminderKindForDay(d: Date): ReminderKind | null {
  const day = new Date(d.getTime() + 3 * 3_600_000).getUTCDate();
  if (day === 24) return "payday";
  if (day === 1) return "missed";
  if (day === 8) return "final";
  return null;
}

/** Learners who started paying in instalments, still owe a balance, and have no confirmed payment since `since`. */
export async function listLearnersWithoutPaymentSince(db: any, since: Date, enrolledBefore: Date): Promise<DueLearner[]> {
  const out: DueLearner[] = [];
  const nerp = await db.select().from(nerpOfferEnrollments).where(and(eq(nerpOfferEnrollments.status, "active")));
  const ierp = await db.select().from(ierpProgramEnrollments).where(eq(ierpProgramEnrollments.lifecycleStatus, "active"));
  const nerpIds = nerp.map((n: any) => Number(n.userId));
  const ierpIds = ierp.map((n: any) => Number(n.userId));
  const [recentNerp, recentIerp, allUsers] = await Promise.all([
    nerpIds.length ? db.select({ userId: payments.userId, at: payments.updatedAt }).from(payments).where(and(inArray(payments.userId, nerpIds), eq(payments.status, "completed"), gte(payments.updatedAt, since))) : [],
    ierpIds.length ? db.select({ userId: ierpPayments.userId, at: ierpPayments.updatedAt }).from(ierpPayments).where(and(inArray(ierpPayments.userId, ierpIds), eq(ierpPayments.status, "completed"), gte(ierpPayments.updatedAt, since))) : [],
    nerpIds.length || ierpIds.length ? db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, [...nerpIds, ...ierpIds])) : [],
  ]);
  const paidRecently = new Set<string>([...recentNerp.map((r: any) => `nerp:${r.userId}`), ...recentIerp.map((r: any) => `ierp:${r.userId}`)]);
  const byId = new Map<number, any>(allUsers.map((u: any) => [Number(u.id), u]));
  const switched = await switchedUserIds(db, [...nerpIds, ...ierpIds]);
  for (const n of nerp) {
    const paid = Number(n.amountPaidKes ?? 0), total = Number(n.totalAmountKes ?? 0);
    if (paid <= 0 || paid >= total || n.entitlementId != null) continue; // never started, finished, or free
    if (new Date(n.createdAt).getTime() >= enrolledBefore.getTime()) continue;
    if (paidRecently.has(`nerp:${n.userId}`) || switched.has(Number(n.userId))) continue;
    const u = byId.get(Number(n.userId));
    out.push({ userId: Number(n.userId), name: u?.name ?? "", email: u?.email ?? null, program: "nerp", balanceKes: total - paid, paidKes: paid, totalKes: total, nextKes: Math.min(Number(n.monthlyInstallmentKes ?? 2500), total - paid), lastPaidAt: null });
  }
  for (const n of ierp) {
    const paid = Number(n.totalPaidAmount ?? 0), total = Number(n.effectiveFeeKes ?? 15000);
    if (n.paymentStatus === "not_required" || paid <= 0 || paid >= total) continue;
    if (new Date(n.enrolledAt ?? n.createdAt).getTime() >= enrolledBefore.getTime()) continue;
    if (paidRecently.has(`ierp:${n.userId}`) || switched.has(Number(n.userId))) continue;
    const u = byId.get(Number(n.userId));
    out.push({ userId: Number(n.userId), name: u?.name ?? "", email: u?.email ?? null, program: "ierp", balanceKes: total - paid, paidKes: paid, totalKes: total, nextKes: Math.min(2500, total - paid), lastPaidAt: null });
  }
  return out;
}

/** Who needs a reminder on this run: payday = no payment yet this month; missed/final = no payment since the start of last month. */
export async function listDueForKind(db: any, kind: ReminderKind, now = new Date()): Promise<DueLearner[]> {
  const since = kind === "payday" ? nairobiMonthStart(now) : nairobiMonthStart(now, 1);
  // Someone who enrolled this month (payday) or last month (others) has not yet missed a month.
  const enrolledBefore = kind === "payday" ? nairobiMonthStart(now) : nairobiMonthStart(now, 1);
  return listLearnersWithoutPaymentSince(db, since, enrolledBefore);
}

export function buildReminderEmail(l: DueLearner, kind: ReminderKind, baseUrl: string) {
  const base = baseUrl.replace(/\/$/, "");
  const first = (l.name || "").trim().split(/\s+/)[0] || "there";
  const link = l.program === "ierp" ? `${base}/programs/ierp/enroll#ierp-payment` : `${base}/programs/nerp-acls`;
  const programName = l.program === "ierp" ? "Interns Emergency Readiness Program (IERP)" : "Nurses Emergency Readiness Program (NERP)";
  const subject = kind === "payday" ? `${first}, your next instalment is due this month` : kind === "missed" ? `${first}, we missed your instalment last month` : `${first}, can we help you finish ${l.program.toUpperCase()}?`;
  const opening = kind === "payday"
    ? "Month end is close, and many employers pay in the last week. If your salary is landing soon, this is a good moment to pay your next instalment."
    : kind === "missed"
      ? "We did not see an instalment from you last month. That is fine, life happens. Your progress is safe, and you can pick up whenever you are ready."
      : "A gentle check-in. Your progress is saved and your place is yours. If something is making payment hard, reply to this email and tell us. We would rather find a way together than lose you.";
  const text = `Hello ${first},\n\n${opening}\n\n${programName}\nPaid so far: ${formatKes(l.paidKes)} of ${formatKes(l.totalKes)}\nBalance: ${formatKes(l.balanceKes)}\nSuggested instalment: ${formatKes(l.nextKes)} (you can pay any amount, by M-Pesa)\n\nPay here: ${link}\n\nWith thanks,\nJob Karue, CEO, Paeds Resus Limited\nReply to this email if you need anything.`;
  const html = `<!doctype html><html><body style="margin:0;background:#f2f6f6;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f6f6;padding:24px 12px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#fff;padding:22px 28px 14px;border-bottom:4px solid #0a5a63"><img src="https://www.paedsresus.com/paeds-resus-logo-brand.png" alt="Paeds Resus" width="150" style="display:block;border:0;height:auto"></td></tr>
<tr><td style="padding:26px 28px 8px"><h1 style="margin:0 0 10px;color:#0b3a40;font-size:22px">Hello ${first},</h1><p style="margin:0;color:#33475b;font-size:15px;line-height:1.6">${opening}</p></td></tr>
<tr><td style="padding:12px 28px"><div style="border:1px solid #dfe7e9;border-radius:10px;padding:14px 18px;background:#eef6f6"><div style="color:#0a5a63;font-size:12px;font-weight:700;letter-spacing:.06em">${programName.toUpperCase()}</div><table role="presentation" width="100%" style="margin-top:8px"><tr><td style="color:#5f6f77;font-size:13px;padding:4px 0">Paid so far</td><td align="right" style="color:#0b3a40;font-size:14px">${formatKes(l.paidKes)} of ${formatKes(l.totalKes)}</td></tr><tr><td style="color:#5f6f77;font-size:13px;padding:4px 0">Balance</td><td align="right" style="color:#0b3a40;font-size:14px;font-weight:700">${formatKes(l.balanceKes)}</td></tr><tr><td style="color:#5f6f77;font-size:13px;padding:4px 0">Suggested instalment</td><td align="right" style="color:#0b3a40;font-size:14px">${formatKes(l.nextKes)} (any amount works)</td></tr></table></div></td></tr>
<tr><td style="padding:8px 28px 22px"><a href="${link}" style="display:inline-block;background:#0a5a63;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px">Pay by M-Pesa</a><p style="margin:16px 0 0;color:#33475b;font-size:14px;line-height:1.6">Questions or a hard month? Just reply to this email. A real person reads it.</p><p style="margin:14px 0 0;color:#0b3a40;font-size:14px">With thanks,<br><strong>Job Karue</strong><br>CEO, Paeds Resus Limited</p></td></tr>
<tr><td style="background:#f2f6f6;padding:14px 28px;color:#7a8896;font-size:11px;line-height:1.5">Paeds Resus Limited | 0706 781 260 | 0710 606 854 | paedsresus254@gmail.com<br>You are receiving this because you are paying for a programme in instalments.</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html, link };
}

/** Sends today's reminder (if today is the 24th, 1st or 8th Nairobi time). Each learner gets at most one per kind per month. */
export async function runInstalmentReminders(opts: { kind?: ReminderKind; now?: Date } = {}): Promise<{ kind: ReminderKind | null; sent: number; failed: number; skipped: number }> {
  const now = opts.now ?? new Date();
  const kind = opts.kind ?? reminderKindForDay(now);
  const out = { kind, sent: 0, failed: 0, skipped: 0 };
  if (!kind) return out;
  const db = await getDb();
  if (!db) return out;
  const due = await listDueForKind(db, kind, now);
  const marker = `${TYPE}:${kind}:${monthKey(now)}`;
  const already = due.length ? await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications).where(and(inArray(inAppNotifications.userId, due.map(d => d.userId)), like(inAppNotifications.type, marker))) : [];
  const done = new Set(already.map((a: any) => Number(a.userId)));
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  for (const l of due) {
    if (out.sent + out.failed >= MAX_PER_RUN) break;
    if (done.has(l.userId) || !l.email?.trim()) { out.skipped++; continue; }
    const mail = buildReminderEmail(l, kind, baseUrl);
    const res = await sendEmail({ to: l.email.trim(), subject: mail.subject, htmlBody: mail.html, textBody: mail.text });
    if (!res.success) { out.failed++; continue; }
    out.sent++;
    try {
      await db.insert(inAppNotifications).values({ userId: l.userId, type: marker, title: kind === "payday" ? "Your next instalment" : "Pick up where you left off", body: `Balance ${formatKes(l.balanceKes)}. Pay any amount by M-Pesa.`, actionUrl: mail.link.replace(baseUrl.replace(/\/$/, ""), ""), read: false });
    } catch { /* the email is already sent; the marker is best effort */ }
  }
  return out;
}
