import { and, eq, gte, lt } from "drizzle-orm";
import { nextStep } from "@shared/code-ready-pricing";
import { codeReadyMpesaPayments, ierpPayments, paymentThanks, payments } from "../../drizzle/schema";
import { sendEmail } from "../email";
import { getDb } from "../db";
import { countQualifiedReferrals, referralCodeForUser, REFERRALS_FOR_NRP, REFERRALS_FOR_PALS } from "./complete-four-referrals";
import { formatKes, loadReceiptData, signReceiptToken, type ReceiptData, type ReceiptSource } from "./payment-receipts";

const WINDOW_HOURS = 12;
const MAX_PER_RUN = 40;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function buildThankYouEmail(r: ReceiptData, opts: { baseUrl: string; code: string; referrals: number; variant?: "thanks" | "receipt" }) {
  const isReceipt = opts.variant === "receipt";
  const base = opts.baseUrl.replace(/\/$/, "");
  const first = (r.learnerName || "").trim().split(/\s+/)[0] || "there";
  const receiptUrl = `${base}/api/receipt/${signReceiptToken(r.source, r.paymentId)}`;
  const isCodeReady = r.program === "code_ready";
  const learnUrl = r.program === "ierp" ? `${base}/programs/ierp` : isCodeReady ? `${base}/code-ready/team` : `${base}/learn`;
  const nurseLink = `${base}/programs/nerp-acls?ref=${opts.code}&utm_source=email&utm_medium=thankyou&utm_campaign=bring-colleagues-nerp`;
  const internLink = `${base}/programs/ierp?ref=${opts.code}&utm_source=email&utm_medium=thankyou&utm_campaign=bring-colleagues-ierp`;
  const when = r.paidAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "long", timeStyle: "short" });
  const instalment = r.paidToDateKes != null && r.totalKes != null;
  const subject = isReceipt ? `Your receipt, ${first}: ${r.title}` : `Thank you, ${first}. We received your ${formatKes(r.amountKes)}`;
  const preheader = `Your payment for ${r.title} is confirmed. Your receipt is inside.`;

  const lines: [string, string][] = [
    ["For", `${r.title}${r.detail ? ` (${r.detail})` : ""}`],
    ["Amount", formatKes(r.amountKes)],
    ["Paid on", `${when} EAT`],
    ["M-Pesa reference", r.mpesaReceipt ?? "Shown on your M-Pesa message"],
    ["Receipt number", r.receiptNumber],
    ...(instalment ? ([["Paid to date", `${formatKes(r.paidToDateKes!)} of ${formatKes(r.totalKes!)}`], ["Balance", formatKes(r.balanceKes ?? 0)]] as [string, string][]) : []),
  ];
  const rowsHtml = lines
    .map(([k, v]) => `<tr><td style="padding:8px 0;color:#5b6b7b;font-size:13px;width:140px;vertical-align:top">${esc(k)}</td><td style="padding:8px 0;color:#0b3a40;font-size:14px;font-weight:${k === "Amount" ? 700 : 500}">${esc(v)}</td></tr>`)
    .join("");

  const isMember = r.program === "nerp" || r.program === "ierp";
  const invite = isCodeReady
    ? `<h3 style="margin:0 0 6px;color:#0b3a40;font-size:16px">Bring a colleague into your cohort</h3>
       <p style="margin:0;color:#33475b;font-size:14px;line-height:1.5">Code Ready is better with the people you will work a code with. Your team page has the link to share: <a href="${esc(learnUrl)}" style="color:#0a5a63;font-weight:600">open my team</a>.</p>`
    : isMember
    ? `<h3 style="margin:0 0 6px;color:#0b3a40;font-size:16px">Bring colleagues, unlock more</h3>
       <p style="margin:0 0 10px;color:#33475b;font-size:14px;line-height:1.5">Know a nurse or an intern? When a colleague enrols through your link and pays their first instalment, you move closer to a bonus: <strong>${REFERRALS_FOR_PALS} colleagues unlock PALS</strong>, <strong>${REFERRALS_FOR_NRP} unlock PALS and NRP</strong> (Paeds Resus certificates). You have <strong>${opts.referrals} of ${REFERRALS_FOR_NRP}</strong> so far.</p>
       <p style="margin:0"><a href="${esc(nurseLink)}" style="color:#0a5a63;font-weight:600">Link for nurses</a> &nbsp;|&nbsp; <a href="${esc(internLink)}" style="color:#0a5a63;font-weight:600">Link for interns</a></p>`
    : `<h3 style="margin:0 0 6px;color:#0b3a40;font-size:16px">Know a nurse or an intern?</h3>
       <p style="margin:0 0 10px;color:#33475b;font-size:14px;line-height:1.5">Our Nurses and Interns programmes bring BLS and ACLS together, from KES 2,500 by M-Pesa. If a colleague could use them, share your link.</p>
       <p style="margin:0"><a href="${esc(nurseLink)}" style="color:#0a5a63;font-weight:600">Link for nurses</a> &nbsp;|&nbsp; <a href="${esc(internLink)}" style="color:#0a5a63;font-weight:600">Link for interns</a></p>`;

  const next = isCodeReady
    ? nextStep(r.paidToDateKes ?? 0)?.wording ?? "You have paid in full. Open your Code Ready page to carry on."
    : r.program === "ierp"
    ? "Open your IERP page to continue with your learning and evidence."
    : "Open your learning and pick up where you left off.";

  const html = `<!doctype html><html><body style="margin:0;background:#f2f6f6;font-family:Arial,Helvetica,sans-serif">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</span>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f6f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#ffffff;padding:22px 28px 14px;border-bottom:4px solid #0a5a63"><img src="https://www.paedsresus.com/paeds-resus-logo-brand.png" alt="Paeds Resus" width="150" style="display:block;border:0;height:auto"></td></tr><tr><td style="background:#f47b20;height:4px;line-height:4px;font-size:0;width:120px">&nbsp;</td></tr>
<tr><td style="padding:28px 28px 8px">
<h1 style="margin:0 0 10px;color:#0b3a40;font-size:24px">${isReceipt ? `Your receipt, ${esc(first)}.` : `Thank you, ${esc(first)}.`}</h1>
<p style="margin:0;color:#33475b;font-size:15px;line-height:1.6">${isReceipt ? "Thank you for learning with us. We should have sent this when you paid, so here is your receipt now. You invested" : "Your payment is confirmed. You just invested"} in being ready for the emergency nobody plans for, and the patient you will never have to explain it to. We do not take that lightly.</p>
</td></tr>
<tr><td style="padding:12px 28px">
<div style="border:1px solid #dbe4ec;border-radius:10px;padding:6px 18px;background:#fafcfe">
<div style="color:#0a5a63;font-size:12px;font-weight:700;letter-spacing:.06em;padding-top:10px">WHAT YOU PAID FOR</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rowsHtml}</table>
</div></td></tr>
<tr><td style="padding:8px 28px 4px" align="left">
<a href="${esc(receiptUrl)}" style="display:inline-block;background:#0a5a63;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:8px">Download your receipt (PDF)</a>
<a href="${esc(learnUrl)}" style="display:inline-block;color:#0a5a63;text-decoration:none;font-weight:700;font-size:14px;padding:12px 14px">Open my learning</a>
<p style="margin:8px 0 0;color:#5b6b7b;font-size:13px">${esc(next)}</p>
</td></tr>
<tr><td style="padding:18px 28px"><div style="background:#eef6f6;border-radius:10px;padding:16px 18px">${invite}</div></td></tr>
<tr><td style="padding:4px 28px 24px"><p style="margin:0;color:#33475b;font-size:14px;line-height:1.6">If anything looks wrong, just reply to this email. A real person reads it.</p>
<p style="margin:14px 0 0;color:#0b3a40;font-size:14px">With thanks,<br><strong>Job Karue</strong><br>CEO, Paeds Resus Limited</p></td></tr>
<tr><td style="background:#f2f6f6;padding:14px 28px;color:#7a8896;font-size:11px;line-height:1.5">Paeds Resus Limited | 0706 781 260 | 0710 606 854 | paedsresus254@gmail.com<br>You are receiving this because you made a payment on Paeds Resus. This is a transactional message about your payment.</td></tr>
</table></td></tr></table></body></html>`;

  const textLines = lines.map(([k, v]) => `${k}: ${v}`).join("\n");
  const text = `${isReceipt ? `Your receipt, ${first}.\n\nThank you for learning with us. Here is the receipt for your payment.` : `Thank you, ${first}.\n\nYour payment is confirmed.`}\n\nWHAT YOU PAID FOR\n${textLines}\n\nDownload your receipt (PDF): ${receiptUrl}\nOpen my learning: ${learnUrl}\n\n${isCodeReady ? `Bring a colleague into your cohort. Your team page has the link: ${learnUrl}` : `${isMember ? `Bring colleagues, unlock more: ${REFERRALS_FOR_PALS} colleagues who enrol and pay their first instalment unlock PALS, ${REFERRALS_FOR_NRP} unlock PALS and NRP. You have ${opts.referrals} of ${REFERRALS_FOR_NRP}.` : "Know a nurse or an intern? Share your link."}\nNurses: ${nurseLink}\nInterns: ${internLink}`}\n\nIf anything looks wrong, reply to this email.\n\nWith thanks,\nJob Karue, CEO, Paeds Resus Limited`;
  return { subject, html, text, receiptUrl };
}

async function thankOne(db: any, source: ReceiptSource, paymentId: number, baseUrl: string, variant: "thanks" | "receipt" = "thanks"): Promise<"sent" | "skipped" | "failed"> {
  const data = await loadReceiptData(db, source, paymentId);
  if (!data || !data.email?.trim()) return "skipped";
  // Claim first so the same payment can never be emailed twice, even across overlapping runs.
  try {
    await db.insert(paymentThanks).values({ source, paymentId, userId: data.userId });
  } catch {
    return "skipped";
  }
  const referrals = data.program === "nerp" || data.program === "ierp" ? await countQualifiedReferrals(db, data.userId) : 0;
  const mail = buildThankYouEmail(data, { baseUrl, code: referralCodeForUser(data.userId), referrals, variant });
  const result = await sendEmail({ to: data.email.trim(), subject: mail.subject, htmlBody: mail.html, textBody: mail.text });
  if (!result.success) {
    await db.delete(paymentThanks).where(and(eq(paymentThanks.source, source), eq(paymentThanks.paymentId, paymentId)));
    return "failed";
  }
  return "sent";
}

/** Thanks every learner whose payment completed in the last few hours and has not been thanked. Safe to run every few minutes. */
export async function runPaymentThanks(): Promise<{ sent: number; failed: number; skipped: number }> {
  const db = await getDb();
  if (!db) return { sent: 0, failed: 0, skipped: 0 };
  const since = new Date(Date.now() - WINDOW_HOURS * 3_600_000);
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  // Read on its own so that a missing Code Ready table never stops the other receipts.
  const codeReady: { id: number }[] = await db.select({ id: codeReadyMpesaPayments.id }).from(codeReadyMpesaPayments)
    .where(and(eq(codeReadyMpesaPayments.status, "completed"), gte(codeReadyMpesaPayments.updatedAt, since))).limit(200)
    .catch(() => []);
  const [pay, ierp, done] = await Promise.all([
    db.select({ id: payments.id }).from(payments).where(and(eq(payments.status, "completed"), gte(payments.updatedAt, since))).limit(200),
    db.select({ id: ierpPayments.id }).from(ierpPayments).where(and(eq(ierpPayments.status, "completed"), gte(ierpPayments.updatedAt, since))).limit(200),
    db.select({ source: paymentThanks.source, paymentId: paymentThanks.paymentId }).from(paymentThanks).where(gte(paymentThanks.sentAt, new Date(Date.now() - 48 * 3_600_000))),
  ]);
  const thanked = new Set(done.map((d: any) => `${d.source}:${d.paymentId}`));
  const todo: { source: ReceiptSource; id: number }[] = [
    ...pay.map((p: any) => ({ source: "payments" as const, id: Number(p.id) })),
    ...ierp.map((p: any) => ({ source: "ierp" as const, id: Number(p.id) })),
    ...codeReady.map(p => ({ source: "codeready" as const, id: Number(p.id) })),
  ].filter(t => !thanked.has(`${t.source}:${t.id}`)).slice(0, MAX_PER_RUN);
  const out = { sent: 0, failed: 0, skipped: 0 };
  for (const t of todo) {
    try {
      out[await thankOne(db, t.source, t.id, baseUrl)]++;
    } catch (error) {
      console.error("[PaymentThanks] failed", t, error instanceof Error ? error.message : error);
      out.failed++;
    }
  }
  return out;
}

const BACKFILL_DAYS = 150;

/** One receipt per learner, for their latest unthanked payment older than the live window. */
export async function listReceiptBackfill(db: any): Promise<{ source: ReceiptSource; id: number; userId: number }[]> {
  const from = new Date(Date.now() - BACKFILL_DAYS * 86_400_000);
  const to = new Date(Date.now() - WINDOW_HOURS * 3_600_000);
  const [pay, ierp, done] = await Promise.all([
    db.select({ id: payments.id, userId: payments.userId, at: payments.updatedAt }).from(payments).where(and(eq(payments.status, "completed"), gte(payments.updatedAt, from), lt(payments.updatedAt, to))).limit(2000),
    db.select({ id: ierpPayments.id, userId: ierpPayments.userId, at: ierpPayments.updatedAt }).from(ierpPayments).where(and(eq(ierpPayments.status, "completed"), gte(ierpPayments.updatedAt, from), lt(ierpPayments.updatedAt, to))).limit(2000),
    db.select({ source: paymentThanks.source, paymentId: paymentThanks.paymentId, userId: paymentThanks.userId }).from(paymentThanks),
  ]);
  const thankedPay = new Set(done.map((d: any) => `${d.source}:${d.paymentId}`));
  const thankedUsers = new Set(done.map((d: any) => Number(d.userId)));
  const latest = new Map<number, { source: ReceiptSource; id: number; userId: number; at: number }>();
  for (const [source, rows] of [["payments", pay], ["ierp", ierp]] as const) {
    for (const p of rows as any[]) {
      const uid = Number(p.userId);
      if (!uid || thankedUsers.has(uid) || thankedPay.has(`${source}:${p.id}`)) continue;
      const at = new Date(p.at).getTime();
      const cur = latest.get(uid);
      if (!cur || at > cur.at) latest.set(uid, { source, id: Number(p.id), userId: uid, at });
    }
  }
  return [...latest.values()];
}

/** Sends the receipt email to earlier payers. Receipt data excludes institutional and free payments, so those are skipped. */
export async function runReceiptBackfill(limit = 40): Promise<{ sent: number; failed: number; skipped: number; remaining: number }> {
  const db = await getDb();
  if (!db) return { sent: 0, failed: 0, skipped: 0, remaining: 0 };
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  const todo = await listReceiptBackfill(db);
  const out = { sent: 0, failed: 0, skipped: 0, remaining: 0 };
  for (const t of todo.slice(0, limit)) {
    try {
      out[await thankOne(db, t.source, t.id, baseUrl, "receipt")]++;
    } catch (error) {
      console.error("[ReceiptBackfill] failed", t, error instanceof Error ? error.message : error);
      out.failed++;
    }
  }
  out.remaining = Math.max(0, todo.length - out.sent - out.skipped - out.failed);
  return out;
}
