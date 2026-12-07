import { and, eq, inArray, ne } from "drizzle-orm";
import { ierpProgramEnrollments, inAppNotifications, nerpOfferEnrollments, users } from "../../drizzle/schema";
import { sendEmail } from "../email";
import { countQualifiedReferrals, referralCodeForUser, REFERRALS_FOR_NRP, REFERRALS_FOR_PALS } from "./complete-four-referrals";

const TYPE = "complete_four_headsup";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function buildHeadsUpEmail(name: string, code: string, referrals: number, baseUrl: string) {
  const base = baseUrl.replace(/\/$/, "");
  const first = name.trim().split(/\s+/)[0] || "there";
  const nurse = `${base}/programs/nerp-acls?ref=${code}&utm_source=email&utm_medium=headsup&utm_campaign=bring-colleagues-nerp`;
  const intern = `${base}/programs/ierp?ref=${code}&utm_source=email&utm_medium=headsup&utm_campaign=bring-colleagues-ierp`;
  const subject = "Bring colleagues, unlock PALS and NRP";
  const text = `Hello ${first},\n\nA bonus for you. Because you are part of NERP or IERP, you can now unlock PALS and NRP (Paeds Resus certificates) by bringing colleagues:\n\n- ${REFERRALS_FOR_PALS} colleagues who enrol and pay their first instalment: PALS\n- ${REFERRALS_FOR_NRP} colleagues: PALS and NRP\n\nPALS opens after you complete ACLS, then NRP after PALS. You have ${referrals} of ${REFERRALS_FOR_NRP} so far.\n\nYour link for nurses: ${nurse}\nYour link for interns: ${intern}\nYou can also copy these any time from your Learn page.\n\nAlready invited colleagues before today? Reply to this email with their names and we will credit them.\n\nThank you for helping build the backbone of healthcare.\nJob Karue, CEO, Paeds Resus Limited`;
  const html = `<!doctype html><html><body style="margin:0;background:#f2f6f6;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px"><tr><td align="center"><table role="presentation" width="600" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#ffffff;padding:22px 28px 14px;border-bottom:4px solid #0a5a63"><img src="https://www.paedsresus.com/paeds-resus-logo-brand.png" alt="Paeds Resus" width="150" style="display:block;border:0;height:auto"></td></tr><tr><td style="background:#f47b20;height:4px;line-height:4px;font-size:0;width:120px">&nbsp;</td></tr>
<tr><td style="padding:26px 28px 6px"><h1 style="margin:0 0 10px;color:#0b3a40;font-size:23px">A bonus for you, ${esc(first)}</h1>
<p style="margin:0;color:#33475b;font-size:15px;line-height:1.6">Because you are part of NERP or IERP, you can now unlock <strong>PALS</strong> and <strong>NRP</strong> (Paeds Resus certificates) by bringing colleagues who enrol and pay their first instalment.</p></td></tr>
<tr><td style="padding:14px 28px"><table role="presentation" width="100%" style="border:1px solid #dbe4ec;border-radius:10px;background:#fafcfe"><tr><td style="padding:14px 18px;color:#0b3a40;font-size:15px"><strong>${REFERRALS_FOR_PALS} colleagues</strong> unlock PALS<br><strong>${REFERRALS_FOR_NRP} colleagues</strong> unlock PALS and NRP<br><span style="color:#5b6b7b;font-size:13px">PALS opens after you complete ACLS, then NRP after PALS. You have ${referrals} of ${REFERRALS_FOR_NRP} so far.</span></td></tr></table></td></tr>
<tr><td style="padding:6px 28px 4px"><a href="${esc(nurse)}" style="display:inline-block;background:#0a5a63;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:8px">Your link for nurses</a> <a href="${esc(intern)}" style="display:inline-block;background:#0b3a40;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:8px">Your link for interns</a><p style="margin:10px 0 0;color:#5b6b7b;font-size:13px">You can copy these any time from your Learn page.</p></td></tr>
<tr><td style="padding:14px 28px 24px"><p style="margin:0;color:#33475b;font-size:14px;line-height:1.6">Already invited colleagues before today? <strong>Reply to this email with their names</strong> and we will credit them.</p><p style="margin:14px 0 0;color:#0b3a40;font-size:14px">Thank you for helping build the backbone of healthcare.<br><strong>Job Karue</strong>, CEO, Paeds Resus Limited</p></td></tr>
<tr><td style="background:#f2f6f6;padding:12px 28px;color:#7a8896;font-size:11px">Paeds Resus Limited | 0706 781 260 | 0710 606 854 | paedsresus254@gmail.com<br>You are receiving this because you are enrolled in NERP or IERP.</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

/** NERP and IERP learners who have not yet had the heads-up. */
export async function listHeadsUpRecipients(db: any): Promise<{ userId: number; name: string; email: string }[]> {
  const [nerp, ierp] = await Promise.all([
    db.select({ userId: nerpOfferEnrollments.userId }).from(nerpOfferEnrollments).where(ne(nerpOfferEnrollments.status, "cancelled")),
    db.select({ userId: ierpProgramEnrollments.userId }).from(ierpProgramEnrollments).where(eq(ierpProgramEnrollments.lifecycleStatus, "active")),
  ]);
  const ids = [...new Set([...nerp, ...ierp].map((r: any) => Number(r.userId)))];
  if (!ids.length) return [];
  const already = await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications).where(and(eq(inAppNotifications.type, TYPE), inArray(inAppNotifications.userId, ids)));
  const done = new Set(already.map((r: any) => Number(r.userId)));
  const people = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, ids.filter(id => !done.has(id))));
  return people.filter((p: any) => p.email?.trim()).map((p: any) => ({ userId: Number(p.id), name: p.name ?? "", email: String(p.email).trim() }));
}

export async function sendHeadsUp(db: any, limit = 200): Promise<{ sent: number; failed: number; remaining: number }> {
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  const all = await listHeadsUpRecipients(db);
  let sent = 0;
  let failed = 0;
  for (const person of all.slice(0, limit)) {
    const referrals = await countQualifiedReferrals(db, person.userId);
    const mail = buildHeadsUpEmail(person.name, referralCodeForUser(person.userId), referrals, baseUrl);
    // Claim with the in-app note first so nobody is emailed twice.
    try {
      await db.insert(inAppNotifications).values({ userId: person.userId, type: TYPE, title: "Bring colleagues, unlock PALS and NRP", body: `${REFERRALS_FOR_PALS} colleagues unlock PALS, ${REFERRALS_FOR_NRP} unlock PALS and NRP. Copy your link on the Learn page.`, actionUrl: "/learn", relatedId: person.userId, read: false });
    } catch {
      failed++;
      continue;
    }
    const result = await sendEmail({ to: person.email, subject: mail.subject, htmlBody: mail.html, textBody: mail.text });
    if (result.success) sent++;
    else failed++;
  }
  return { sent, failed, remaining: Math.max(0, all.length - Math.min(all.length, limit)) };
}
