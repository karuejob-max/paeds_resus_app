import { sql } from "drizzle-orm";
import { inAppNotifications } from "../../drizzle/schema";
import { adminLink } from "../../shared/admin-links";
import { sendEmail } from "../email";
import { getAdminPaymentLedger } from "./unified-payment-admin-ledger";

export const OWNER_ALERT_EVENTS = [
  { key: "enrolment", label: "New enrolment", description: "Someone enrols in IERP, NERP, ILSP or a paid course." },
  { key: "payment", label: "Payment received", description: "A learner pays or adds an instalment, with their balance." },
  { key: "review_waiting", label: "Waiting for your review", description: "A credential or intern posting letter has been submitted." },
  { key: "daily_digest", label: "Daily summary (7:30 am)", description: "Who enrolled and paid, what is waiting, and who needs simulations." },
  { key: "ops_health", label: "Platform health alerts", description: "Unpaid enrolments, stuck M-Pesa payments, critical errors and backlogs. Sent once when a problem appears or grows, then weekly while it lasts.", emailOnly: true },
] as const;
export type OwnerAlertEventKey = (typeof OWNER_ALERT_EVENTS)[number]["key"];

type Row = Record<string, any>;
const rowsOf = (result: unknown): Row[] => (Array.isArray(result) && Array.isArray(result[0]) ? (result[0] as Row[]) : []);

export const kes = (n: number) => `KES ${Math.round(n).toLocaleString("en-KE")}`;

export function paymentAlertText(r: { userName: string | null; programLabel: string; totalPaidKes: number; totalDueKes: number; balanceKes: number }) {
  const who = r.userName || "A learner";
  return {
    title: `${who} paid`,
    body: `${who} has now paid ${kes(r.totalPaidKes)} of ${kes(r.totalDueKes)} for ${r.programLabel}. ${r.balanceKes > 0 ? `Balance ${kes(r.balanceKes)}.` : "Paid in full."}`,
  };
}

export async function adminRecipients(db: any): Promise<Array<{ id: number; email: string | null; name: string | null }>> {
  const [rows] = await db.execute(sql`SELECT id, email, name FROM users WHERE role = 'admin'`);
  return rows as any[];
}

async function mutesFor(db: any, eventKey: string) {
  const [rows] = await db.execute(sql`SELECT user_id, in_app_muted, email_muted FROM owner_alert_settings WHERE event_key = ${eventKey}`);
  return new Map<number, { inApp: boolean; email: boolean }>((rows as Row[]).map((r) => [Number(r.user_id), { inApp: !!r.in_app_muted, email: !!r.email_muted }]));
}

/** Delivers one alert to every administrator who has not muted it. Returns false if this dedupe key was already used. */
export async function emitOwnerAlert(
  db: any,
  input: { event: OwnerAlertEventKey; dedupeKey: string; title: string; body: string; actionUrl: string; baseline?: boolean },
): Promise<boolean> {
  const [res] = await db.execute(sql`INSERT IGNORE INTO owner_alert_seen (dedupe_key, baseline, detail) VALUES (${input.dedupeKey}, ${input.baseline ? 1 : 0}, ${input.body.slice(0, 250)})`);
  if (!(res as any)?.affectedRows) return false;
  if (input.baseline) return true;
  const [admins, mutes] = await Promise.all([adminRecipients(db), mutesFor(db, input.event)]);
  const base = process.env.APP_BASE_URL ?? "https://www.paedsresus.com";
  for (const admin of admins) {
    const m = mutes.get(admin.id) ?? { inApp: false, email: false };
    if (!m.inApp) {
      try {
        await db.insert(inAppNotifications).values({
          userId: admin.id, type: `owner_${input.event}`, domain: "owner", severity: "info", requiresAction: false,
          title: input.title.slice(0, 250), body: input.body, actionUrl: input.actionUrl, dedupeKey: input.dedupeKey.slice(0, 250), read: false,
        });
      } catch (error) { console.warn("[owner-alerts] in-app failed:", error instanceof Error ? error.message : error); }
    }
    if (!m.email && admin.email) {
      const html = `<div style="font-family:Arial,sans-serif;max-width:600px"><h3>${esc(input.title)}</h3><p>${esc(input.body)}</p><p><a href="${base}${input.actionUrl}">Open</a></p><p style="font-size:12px;color:#666">Mute this alert any time: ${base}/account/notifications</p></div>`;
      const r = await sendEmail({ to: admin.email, subject: input.title, htmlBody: html, textBody: `${input.body}\n${base}${input.actionUrl}` });
      if (!r.success) console.warn("[owner-alerts] email failed:", r.error);
    }
  }
  return true;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Every 15 minutes: new enrolments, new payments or instalments, and new items waiting for review. */
export async function runOwnerAlertSweep(db: any): Promise<{ enrolments: number; payments: number; reviews: number; baseline: boolean }> {
  const [[seenCount]] = (await db.execute(sql`SELECT COUNT(*) AS n FROM owner_alert_seen`)) as any;
  const baseline = Number(seenCount?.n ?? 0) === 0; // first ever run: record what exists without alerting about history
  const out = { enrolments: 0, payments: 0, reviews: 0, baseline };
  const { rows } = await getAdminPaymentLedger(db, { limit: 5000, offset: 0 });
  for (const r of rows as any[]) {
    if (await emitOwnerAlert(db, {
      event: "enrolment", dedupeKey: `enrol:${r.ledgerId}`, baseline,
      title: `New enrolment: ${r.userName || r.userEmail || "a learner"}`,
      body: `${r.userName || r.userEmail || "A learner"} enrolled in ${r.programLabel}. Fee ${kes(r.totalDueKes)}, paid ${kes(r.totalPaidKes)}.`,
      actionUrl: `/admin/users?userId=${r.userId}`,
    })) out.enrolments++;
    if (Number(r.totalPaidKes) > 0) {
      const text = paymentAlertText(r);
      if (await emitOwnerAlert(db, { event: "payment", dedupeKey: `paid:${r.ledgerId}:${Math.round(Number(r.totalPaidKes))}`, baseline, title: text.title, body: text.body, actionUrl: `/admin/users?userId=${r.userId}` })) out.payments++;
    }
  }
  const [creds] = await db.execute(sql`SELECT c.id, c.credentialType, u.name FROM professionalCredentials c JOIN users u ON u.id = c.userId WHERE c.status = 'pending'`);
  for (const c of creds as Row[]) {
    if (await emitOwnerAlert(db, { event: "review_waiting", dedupeKey: `cred:${c.id}`, baseline, title: `Credential to review: ${c.name || "a learner"}`, body: `${c.name || "A learner"} submitted a ${String(c.credentialType).replace(/_/g, " ")} for review.`, actionUrl: adminLink("/admin/credential-verification", `credential-${c.id}`) })) out.reviews++;
  }
  try {
    const [proofs] = await db.execute(sql`SELECT e.id, e.programType, u.name FROM enrollments e JOIN users u ON u.id = e.userId WHERE e.elearningProofSubmittedAt IS NOT NULL AND e.elearningProofVerifiedAt IS NULL AND e.elearningProofRejectedAt IS NULL AND e.programType IN ('acls','pals','nrp')`);
    for (const e of proofs as Row[]) {
      if (await emitOwnerAlert(db, { event: "review_waiting", dedupeKey: `elproof:${e.id}`, baseline, title: `eLearning proof to review: ${e.name || "a learner"}`, body: `${e.name || "A learner"} uploaded ${String(e.programType).toUpperCase()} eLearning evidence for verification.`, actionUrl: adminLink("/admin/aha-proof-review", `enrollment-${e.id}`) })) out.reviews++;
    }
    const [ierp] = await db.execute(sql`SELECT ev.programEnrollmentId AS id, MAX(u.name) AS name FROM ierpPhase1Evidence ev JOIN users u ON u.id = ev.userId WHERE ev.status = 'submitted' GROUP BY ev.programEnrollmentId`);
    for (const e of ierp as Row[]) {
      if (await emitOwnerAlert(db, { event: "review_waiting", dedupeKey: `ierpev:${e.id}`, baseline, title: `IERP evidence to review: ${e.name || "an intern"}`, body: `${e.name || "An intern"} submitted Phase 1 evidence for IERP verification.`, actionUrl: adminLink("/admin/aha-proof-review", `ierp-${e.id}`) })) out.reviews++;
    }
  } catch (error) { console.warn("[owner-alerts] proof scan failed:", error instanceof Error ? error.message : error); }
  try {
    const [exams] = await db.execute(sql`SELECT f.id, f.program_type AS programType, u.name FROM final_exam_records f JOIN users u ON u.id = f.user_id WHERE f.status = 'submitted'`);
    for (const e of exams as Row[]) {
      if (await emitOwnerAlert(db, { event: "review_waiting", dedupeKey: `finalexam:${e.id}`, baseline, title: `Final exam result to review: ${e.name || "a learner"}`, body: `${e.name || "A learner"} recorded a ${String(e.programType).toUpperCase()} final exam result.`, actionUrl: adminLink("/admin/final-exam", `exam-${e.id}`) })) out.reviews++;
    }
  } catch (error) { console.warn("[owner-alerts] final exam scan failed:", error instanceof Error ? error.message : error); }
  try {
    const [profiles] = await db.execute(sql`SELECT p.id, u.name FROM ierpInternProfiles p JOIN users u ON u.id = p.userId LEFT JOIN ierpProgramEnrollments e ON e.userId = p.userId AND e.programKey = 'ierp' WHERE p.status = 'pending' AND (e.id IS NULL OR e.lifecycleStatus <> 'withdrawn')`);
    for (const p of profiles as Row[]) {
      if (await emitOwnerAlert(db, { event: "review_waiting", dedupeKey: `internprofile:${p.id}`, baseline, title: `Intern posting letter to review: ${p.name || "an intern"}`, body: `${p.name || "An intern"} submitted their MoH/NCK posting letter for IERP verification.`, actionUrl: adminLink("/admin/ierp-campaigns", `internprofile-${p.id}`) })) out.reviews++;
    }
  } catch (error) { console.warn("[owner-alerts] intern profile scan failed:", error instanceof Error ? error.message : error); }
  return out;
}

export interface DigestData {
  programs: Array<{ label: string; enrolled: number; paidInFull: number; collectedKes: number; outstandingKes: number }>;
  newEnrolments: string[];
  newPayments: string[];
  credentialsWaiting: number;
  profilesWaiting: number;
  needSimulation: string[];
}

export function renderDigest(d: DigestData): { subject: string; text: string; html: string } {
  const lines: string[] = [];
  lines.push("WHERE EVERYONE IS");
  for (const p of d.programs) lines.push(`• ${p.label}: ${p.enrolled} enrolled, ${p.paidInFull} paid in full, collected ${kes(p.collectedKes)}, outstanding ${kes(p.outstandingKes)}`);
  if (!d.programs.length) lines.push("• No programme enrolments yet.");
  lines.push("", `LAST 24 HOURS: ${d.newEnrolments.length} new enrolment(s), ${d.newPayments.length} payment(s)`);
  for (const x of d.newEnrolments.slice(0, 15)) lines.push(`• ${x}`);
  for (const x of d.newPayments.slice(0, 15)) lines.push(`• ${x}`);
  lines.push("", `WAITING FOR YOU: ${d.credentialsWaiting} credential(s), ${d.profilesWaiting} intern posting letter(s)`);
  lines.push("", `NEED ACLS SIMULATIONS (cognitive done, Phase 2 outstanding): ${d.needSimulation.length}`);
  for (const x of d.needSimulation.slice(0, 20)) lines.push(`• ${x}`);
  const text = lines.join("\n");
  const subject = `Paeds Resus daily summary: ${d.newEnrolments.length} new, ${d.newPayments.length} payments, ${d.credentialsWaiting + d.profilesWaiting} to review`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:640px"><h2>Paeds Resus daily summary</h2><pre style="white-space:pre-wrap;font-size:13px;background:#f4f4f5;padding:12px">${esc(text)}</pre></div>`;
  return { subject, text, html };
}

export async function buildDigestData(db: any): Promise<DigestData> {
  const { rows } = await getAdminPaymentLedger(db, { limit: 5000, offset: 0 });
  const byProgram = new Map<string, DigestData["programs"][number]>();
  for (const r of rows as any[]) {
    const p = byProgram.get(r.programLabel) ?? { label: r.programLabel, enrolled: 0, paidInFull: 0, collectedKes: 0, outstandingKes: 0 };
    p.enrolled++; if (Number(r.balanceKes) <= 0 && Number(r.totalPaidKes) > 0) p.paidInFull++;
    p.collectedKes += Number(r.totalPaidKes); p.outstandingKes += Number(r.balanceKes);
    byProgram.set(r.programLabel, p);
  }
  const [seen] = await db.execute(sql`SELECT dedupe_key, detail FROM owner_alert_seen WHERE baseline = 0 AND created_at >= (NOW() - INTERVAL 24 HOUR) ORDER BY id`);
  const newEnrolments = (seen as Row[]).filter((s) => String(s.dedupe_key).startsWith("enrol:")).map((s) => String(s.detail));
  const newPayments = (seen as Row[]).filter((s) => String(s.dedupe_key).startsWith("paid:")).map((s) => String(s.detail));
  const [[c]] = (await db.execute(sql`SELECT COUNT(*) AS n FROM professionalCredentials WHERE status = 'pending'`)) as any;
  let profilesWaiting = 0;
  try { const [[p]] = (await db.execute(sql`SELECT COUNT(*) AS n FROM ierpInternProfiles p LEFT JOIN ierpProgramEnrollments e ON e.userId = p.userId AND e.programKey = 'ierp' WHERE p.status = 'pending' AND (e.id IS NULL OR e.lifecycleStatus <> 'withdrawn')`)) as any; profilesWaiting = Number(p?.n ?? 0); } catch { /* table may not exist in a fresh environment */ }
  const [sim] = await db.execute(sql`SELECT u.name, MAX(e.updatedAt) AS last FROM enrollments e JOIN users u ON u.id = e.userId WHERE e.programType = 'acls' AND e.cognitiveModulesComplete = 1 AND e.practicalSkillsSignedOff = 0 AND e.paymentStatus = 'completed' AND u.role <> 'admin' GROUP BY u.id, u.name ORDER BY last DESC LIMIT 50`);
  return { programs: [...byProgram.values()], newEnrolments, newPayments, credentialsWaiting: Number(c?.n ?? 0), profilesWaiting, needSimulation: (sim as Row[]).map((s) => `${s.name || "A learner"}`) };
}

export async function sendOwnerDigest(db: any, opts: { force?: boolean } = {}): Promise<{ sent: number }> {
  const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10); // EAT calendar day
  const data = await buildDigestData(db);
  const d = renderDigest(data);
  const key = opts.force ? `digest:${day}:${Date.now()}` : `digest:${day}`;
  const [res] = await db.execute(sql`INSERT IGNORE INTO owner_alert_seen (dedupe_key, baseline, detail) VALUES (${key}, 1, 'digest')`);
  if (!(res as any)?.affectedRows) return { sent: 0 };
  const [admins, mutes] = await Promise.all([adminRecipients(db), mutesFor(db, "daily_digest")]);
  let sent = 0;
  for (const a of admins) {
    const m = mutes.get(a.id) ?? { inApp: false, email: false };
    if (!m.inApp) {
      await db.insert(inAppNotifications).values({ userId: a.id, type: "owner_daily_digest", domain: "owner", severity: "info", requiresAction: false, title: d.subject.slice(0, 250), body: d.text.slice(0, 4000), actionUrl: "/admin", dedupeKey: key.slice(0, 250), read: false });
      sent++;
    }
    if (!m.email && a.email) { const r = await sendEmail({ to: a.email, subject: d.subject, htmlBody: d.html, textBody: d.text }); if (r.success) sent++; else console.warn("[owner-alerts] digest email failed:", r.error); }
  }
  return { sent };
}
