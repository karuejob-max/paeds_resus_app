import { sql } from "drizzle-orm";
import { inAppNotifications } from "../../drizzle/schema";
import { adminLink } from "../../shared/admin-links";
import { sendEmail } from "../email";
import { getAdminPaymentLedger } from "./unified-payment-admin-ledger";
import { loadPhaseCounts, loadReadyForPhase3Learners, type PhaseCounts, type ReadyForPhase3Learner } from "./life-support-phase-counts";
import { summariseOpenRequests } from "./phase3-day-requests";

export const OWNER_ALERT_EVENTS = [
  { key: "enrolment", label: "New enrolment", description: "Someone enrols in IERP, NERP, ILSP or a paid course." },
  { key: "payment", label: "Payment received", description: "A learner pays or adds an instalment, with their balance." },
  { key: "review_waiting", label: "Waiting for your review", description: "A credential or intern posting letter has been submitted." },
  { key: "daily_digest", label: "Daily summary (7:30 am)", description: "Who enrolled and paid, what needs you, and how many learners have finished each life support phase." },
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
      const html = `<div style="font-family:Arial,sans-serif;max-width:600px"><h3>${esc(input.title)}</h3><p>${esc(input.body)}</p><p><a href="${base}${input.actionUrl}">Open</a></p><p style="font-size:12px;color:#666">Mute this alert any time: ${base}/notification-preferences</p></div>`;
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
  try {
    // Code Ready keeps its own payment requests, outside the admin payment ledger.
    const [paid] = await db.execute(sql`SELECT p.id, p.userId, p.amountKes, e.paidKes, u.name FROM codeReadyMpesaPayments p JOIN users u ON u.id = p.userId JOIN codeReadyEnrollments e ON e.userId = p.userId WHERE p.status = 'completed' ORDER BY p.id`);
    for (const r of paid as Row[]) {
      const who = r.name || "A learner";
      if (await emitOwnerAlert(db, { event: "enrolment", dedupeKey: `enrol:codeready:${r.userId}`, baseline, title: `New enrolment: ${who}`, body: `${who} joined Code Ready.`, actionUrl: "/admin/code-ready" })) out.enrolments++;
      if (await emitOwnerAlert(db, { event: "payment", dedupeKey: `paid:codeready:${r.id}`, baseline, title: `${who} paid`, body: `${who} paid ${kes(Number(r.amountKes))} for Code Ready and has now paid ${kes(Number(r.paidKes))}.`, actionUrl: "/admin/code-ready" })) out.payments++;
    }
  } catch (error) { console.warn("[owner-alerts] Code Ready scan failed:", error instanceof Error ? error.message : error); }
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
  /** Life support progress and the steps only an admin can take. Absent when it could not be loaded. */
  lifeSupport?: LifeSupportDigest;
  codeReady?: CodeReadyDigestRow[];
  community?: CommunityDigestRow[];
}

export type LifeSupportDigest = {
  counts: PhaseCounts[];
  readyLearners?: ReadyForPhase3Learner[];
  proofsWaiting: number;
  examResultsWaiting: number;
  ierpEvidenceWaiting: number;
  requestedDays: Array<{ date: string; learners: number }>;
  requestLearners: number;
};

export type CodeReadyDigestRow = { userId: number; name: string; paidKes: number; pathway: string; lastPaymentAt: string | null };
export type CommunityDigestRow = { sessionId: number; topic: string; startsAt: string; capacity: number | null; registrations: number; attended: number; noShows: number; unverified: number };

export type DigestAction = {
  title: string;
  detail: string;
  actionLabel: string;
  actionUrl: string;
  severity: "urgent" | "attention";
};

const COURSE_LABEL: Record<string, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00+03:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" });
const eatDay = (date = new Date()) => new Date(date.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const fullDayLabel = (iso: string) => new Date(`${iso}T12:00:00+03:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
const eatTimeLabel = (date = new Date()) => date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) + " EAT";

/** Structured, numbered list of what needs the owner today, most pressing first. */
export function digestActionItems(d: DigestData, base = "https://www.paedsresus.com"): DigestAction[] {
  const out: DigestAction[] = [];
  const ls = d.lifeSupport;
  if (ls?.proofsWaiting) out.push({ title: `Verify ${ls.proofsWaiting} AHA certificate${ls.proofsWaiting === 1 ? "" : "s"}`, detail: "These learners cannot continue to Phase 2 until their evidence is verified.", actionLabel: "Review certificates", actionUrl: "/admin/aha-proof-review", severity: "urgent" });
  if (ls?.ierpEvidenceWaiting) out.push({ title: `Review ${ls.ierpEvidenceWaiting} IERP Phase 1 submission${ls.ierpEvidenceWaiting === 1 ? "" : "s"}`, detail: "Submitted evidence is waiting for your verification.", actionLabel: "Review IERP evidence", actionUrl: "/admin/aha-proof-review", severity: "attention" });
  if (ls?.examResultsWaiting) out.push({ title: `Verify ${ls.examResultsWaiting} final exam result${ls.examResultsWaiting === 1 ? "" : "s"}`, detail: "These results are waiting for an administrative review.", actionLabel: "Review exam results", actionUrl: "/admin/final-exam", severity: "attention" });
  if (d.credentialsWaiting) out.push({ title: `Review ${d.credentialsWaiting} professional credential${d.credentialsWaiting === 1 ? "" : "s"}`, detail: "Submitted credentials are waiting for your decision.", actionLabel: "Review credentials", actionUrl: "/admin/credential-verification", severity: "attention" });
  if (d.profilesWaiting) out.push({ title: `Review ${d.profilesWaiting} intern posting letter${d.profilesWaiting === 1 ? "" : "s"}`, detail: "An IERP intern has submitted a posting letter for verification.", actionLabel: "Review posting letters", actionUrl: "/admin/ierp-campaigns", severity: "attention" });
  if (ls) {
    const waiting = ls.counts.filter(c => c.readyNoSession > 0);
    const total = waiting.reduce((n, c) => n + c.readyNoSession, 0);
    if (total) {
      const top = ls.requestedDays.slice(0, 3).map(x => `${dayLabel(x.date)} (${x.learners})`).join(", ");
      out.push({ title: "Schedule a hands-on session", detail: `${total} learner${total === 1 ? " is" : "s are"} ready for Phase 3 but do not have a session booked.${top ? ` Most requested dates: ${top}.` : ""}`, actionLabel: "Open life-support progress", actionUrl: "/admin/life-support-progress", severity: "attention" });
    } else if (ls.requestedDays.length) {
      out.push({ title: "Review requested Phase 3 dates", detail: `${ls.requestLearners} learner${ls.requestLearners === 1 ? " has" : "s have"} asked for hands-on session dates. Most requested: ${ls.requestedDays.slice(0, 3).map(x => `${dayLabel(x.date)} (${x.learners})`).join(", ")}.`, actionLabel: "Review requested dates", actionUrl: "/admin/life-support-progress", severity: "attention" });
    }
  }
  return out;
}

/** Backward-compatible text action list for callers and tests that need plain prose. */
export function digestActions(d: DigestData, base = "https://www.paedsresus.com"): string[] {
  return digestActionItems(d, base).map(a => `${a.title}. ${a.detail} ${base}${a.actionUrl}`);
}

const escAttr = (s: string) => esc(s).replace(/"/g, "&quot;");
const bulletList = (items: string[], limit = 5) => items.length ? `${items.slice(0, limit).map(x => `<li style="margin:0 0 5px">${esc(x)}</li>`).join("")}${items.length > limit ? `<li style="margin:0 0 5px;color:#667085">and ${items.length - limit} more in the admin dashboard</li>` : ""}` : `<li style="margin:0;color:#667085">None recorded</li>`;
const briefDateTime = (value: string) => new Date(value).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });

export function renderDigest(d: DigestData, opts: { date?: string; generatedAt?: Date } = {}): { subject: string; text: string; html: string } {
  const date = opts.date ?? eatDay();
  const dateLabel = fullDayLabel(date);
  const generatedAt = eatTimeLabel(opts.generatedAt);
  const actions = digestActionItems(d);
  const actionCount = actions.length;
  const subject = `Paeds Resus | Daily operations brief — ${dateLabel} | ${actionCount ? `${actionCount} action${actionCount === 1 ? "" : "s"}` : "All clear"}`;
  const base = "https://www.paedsresus.com";
  const actionText = actions.length ? actions.map((a, i) => `${i + 1}) ${a.title}\n   ${a.detail}\n   ${a.actionLabel}: ${base}${a.actionUrl}`).join("\n\n") : "Nothing requires your attention today.";
  const progress = d.lifeSupport?.counts.filter(c => c.enrolled > 0) ?? [];
  const lines = [
    "PAEDS RESUS | DAILY OPERATIONS BRIEF",
    `${dateLabel} · Prepared at ${generatedAt}`,
    "",
    "Good morning.",
    "",
    "TODAY AT A GLANCE",
    `${actionCount}     Needs attention`,
    `${d.newEnrolments.length}     New enrolments`,
    `${d.newPayments.length}     Payments received`,
    `${d.credentialsWaiting + d.profilesWaiting + (d.lifeSupport?.proofsWaiting ?? 0) + (d.lifeSupport?.ierpEvidenceWaiting ?? 0) + (d.lifeSupport?.examResultsWaiting ?? 0)}     Reviews waiting`,
    "",
    "1. WHAT NEEDS YOU TODAY",
    actionText,
    "",
    "2. WHAT CHANGED SINCE YESTERDAY",
    `New enrolments (${d.newEnrolments.length})`,
    ...d.newEnrolments.slice(0, 5).map(x => `- ${x}`),
    d.newEnrolments.length > 5 ? `- and ${d.newEnrolments.length - 5} more in the admin dashboard` : "",
    "",
    `Payments received (${d.newPayments.length})`,
    ...d.newPayments.slice(0, 5).map(x => `- ${x}`),
    d.newPayments.length > 5 ? `- and ${d.newPayments.length - 5} more in the admin dashboard` : "",
    "",
    "3. LEARNER PROGRESS",
    ...(progress.length ? progress.map(c => `${COURSE_LABEL[c.course]}: ${c.enrolled} enrolled · Phase 1 ${c.phase1} · Phase 2 ${c.phase2} · Phase 3 ${c.phase3} · Ready/no session ${c.readyNoSession}`) : ["No active programme enrolments yet."]),
    "",
    "PHASE 3 QUEUE — WHO IS READY WITHOUT A SESSION",
    ...(d.lifeSupport?.readyLearners?.length ? d.lifeSupport.readyLearners.slice(0, 10).map(r => `- ${r.name} · ${COURSE_LABEL[r.course]} · ready for Phase 3 · ${base}/admin/life-support-progress`) : ["No named Phase 3 queue was returned."]),
    d.lifeSupport?.readyLearners && d.lifeSupport.readyLearners.length > 10 ? `- and ${d.lifeSupport.readyLearners.length - 10} more in the admin dashboard` : "",
    "",
    "4. CODE READY PAYMENT POSITION",
    ...(d.codeReady?.length ? d.codeReady.slice(0, 10).map(r => `- ${r.name} · paid ${kes(r.paidKes)} · ${r.pathway.replace(/_/g, " ")} · ${base}/admin/code-ready`) : ["No Code Ready payment rows returned."]),
    "",
    "5. COMMUNITY SIMULATIONS — NEXT 14 DAYS",
    ...(d.community?.length ? d.community.map(r => `- ${r.topic} · ${briefDateTime(r.startsAt)} · ${r.registrations} registered${r.capacity == null ? "" : `/${r.capacity}`} · ${r.unverified} unverified · ${r.attended} attended · ${r.noShows} no-show · ${base}/admin/code-ready-community`) : ["No upcoming Community Simulation sessions returned."]),
    "",
    "6. FINANCIAL POSITION",
    ...(d.programs.length ? d.programs.map(p => `${p.label}: ${p.enrolled} enrolled · ${kes(p.collectedKes)} collected · ${kes(p.outstandingKes)} outstanding`) : ["No programme enrolments yet."]),
    "",
    `This brief was generated on ${dateLabel} at ${generatedAt}.`,
    "It is a summary, not a replacement for the live admin dashboard.",
    `${base}/admin`,
  ];
  const text = lines.filter((line, i) => !(line === "" && lines[i - 1] === "")).join("\n");
  const actionHtml = actions.length ? actions.map((a, i) => {
    const border = a.severity === "urgent" ? "#b42318" : "#d97706";
    const background = a.severity === "urgent" ? "#fff8f8" : "#fffbeb";
    const button = a.severity === "urgent" ? "#b42318" : "#123b5d";
    return `<div style="border-left:4px solid ${border};background:${background};border-radius:6px;padding:15px 16px;margin:0 0 12px"><div style="font-weight:bold;font-size:16px">${i + 1}. ${esc(a.title)}</div><div style="font-size:14px;color:#475467;margin:5px 0 12px">${esc(a.detail)}</div><a href="${escAttr(base + a.actionUrl)}" style="display:inline-block;background:${button};color:#ffffff;text-decoration:none;border-radius:6px;padding:9px 14px;font-size:13px;font-weight:bold">${esc(a.actionLabel)}</a></div>`;
  }).join("") : `<div style="border:1px solid #b7dfc9;background:#f3fbf6;border-radius:6px;padding:15px 16px;color:#166534">Nothing requires your attention today.</div>`;
  const progressRows = progress.length ? progress.map(c => `<tr style="border-bottom:1px solid #e5e7eb"><td style="padding:10px 8px;font-weight:bold">${esc(COURSE_LABEL[c.course])}</td><td style="padding:10px 8px;text-align:right">${c.enrolled}</td><td style="padding:10px 8px;text-align:right">${c.phase1}</td><td style="padding:10px 8px;text-align:right">${c.phase2}</td><td style="padding:10px 8px;text-align:right">${c.phase3}</td><td style="padding:10px 8px;text-align:right;color:#b45309;font-weight:bold">${c.readyNoSession}</td></tr>`).join("") : `<tr><td colspan="6" style="padding:10px 8px;color:#667085">No active programme enrolments yet.</td></tr>`;
  const readyRows = d.lifeSupport?.readyLearners?.length ? `<ul style="padding-left:18px;margin:8px 0;font-size:13px;color:#475467">${bulletList(d.lifeSupport.readyLearners.slice(0, 10).map(r => `${r.name} · ${COURSE_LABEL[r.course]} · ready for Phase 3`))}</ul>` : `<p style="color:#667085;font-size:13px">No named Phase 3 queue was returned.</p>`;
  const codeReadyRows = d.codeReady?.length ? `<ul style="padding-left:18px;margin:8px 0;font-size:13px;color:#475467">${bulletList(d.codeReady.slice(0, 10).map(r => `${r.name} · paid ${kes(r.paidKes)} · ${r.pathway.replace(/_/g, " ")}`))}</ul>` : `<p style="color:#667085;font-size:13px">No Code Ready payment rows returned.</p>`;
  const communityRows = d.community?.length ? `<ul style="padding-left:18px;margin:8px 0;font-size:13px;color:#475467">${bulletList(d.community.map(r => `${r.topic} · ${briefDateTime(r.startsAt)} · ${r.registrations} registered${r.capacity == null ? "" : `/${r.capacity}`} · ${r.unverified} unverified`))}</ul>` : `<p style="color:#667085;font-size:13px">No upcoming Community Simulation sessions returned.</p>`;
  const financialRows = d.programs.length ? d.programs.map(p => `<div style="border:1px solid #dfe5ee;border-radius:8px;padding:13px 15px;margin:0 0 8px"><strong>${esc(p.label)}</strong><br>${p.enrolled} enrolled · <span style="color:#16704a;font-weight:bold">${kes(p.collectedKes)} collected</span> · <span style="color:#b42318;font-weight:bold">${kes(p.outstandingKes)} outstanding</span></div>`).join("") : `<div style="border:1px solid #dfe5ee;border-radius:8px;padding:13px 15px;color:#667085">No programme enrolments yet.</div>`;
  const html = `<div style="margin:0;background:#f4f7fb;color:#172033;font-family:Arial,Helvetica,sans-serif;line-height:1.5;padding:24px 12px"><div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #dfe5ee;border-radius:12px;overflow:hidden"><div style="background:#123b5d;padding:28px 32px;color:#ffffff"><div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.8">Paeds Resus</div><h1 style="font-size:26px;line-height:1.2;margin:8px 0 6px;color:#ffffff">Daily operations brief</h1><div style="font-size:15px;color:#dcecf8">${esc(dateLabel)} · Prepared at ${esc(generatedAt)}</div></div><div style="padding:24px 32px 8px"><p style="font-size:16px;margin:0 0 18px">Good morning.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>${[[actionCount, "Needs attention", "#b42318", "#fff8f8"], [d.newEnrolments.length, "New enrolments", "#123b5d", "#ffffff"], [d.newPayments.length, "Payments received", "#123b5d", "#ffffff"], [d.credentialsWaiting + d.profilesWaiting + (d.lifeSupport?.proofsWaiting ?? 0) + (d.lifeSupport?.ierpEvidenceWaiting ?? 0) + (d.lifeSupport?.examResultsWaiting ?? 0), "Reviews waiting", "#123b5d", "#ffffff"]].map((x, i) => `<td width="25%" style="padding:0 ${i === 3 ? 0 : 6}px 12px ${i === 0 ? 0 : 6}px;vertical-align:top"><div style="border:1px solid #dfe5ee;border-radius:8px;padding:13px;background:${x[3]}"><div style="font-size:28px;font-weight:bold;color:${x[2]}">${x[0]}</div><div style="font-size:12px;color:#667085">${x[1]}</div></div></td>`).join("")}</tr></table></div><div style="padding:8px 32px"><h2 style="font-size:19px;margin:18px 0 12px;color:#123b5d">1. What needs you today</h2>${actionHtml}<h2 style="font-size:19px;margin:24px 0 12px;color:#123b5d">2. What changed since yesterday</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td width="50%" style="vertical-align:top;padding:0 8px 0 0"><div style="border:1px solid #dfe5ee;border-radius:8px;padding:16px;min-height:150px"><div style="font-weight:bold;font-size:16px">New enrolments <span style="color:#667085;font-weight:normal">(${d.newEnrolments.length})</span></div><ul style="padding-left:18px;margin:8px 0;font-size:13px;color:#475467">${bulletList(d.newEnrolments)}</ul><a href="${base}/admin/users" style="color:#123b5d;font-size:13px;font-weight:bold">View all enrolments →</a></div></td><td width="50%" style="vertical-align:top;padding:0 0 0 8px"><div style="border:1px solid #dfe5ee;border-radius:8px;padding:16px;min-height:150px"><div style="font-weight:bold;font-size:16px">Payments received <span style="color:#667085;font-weight:normal">(${d.newPayments.length})</span></div><ul style="padding-left:18px;margin:8px 0;font-size:13px;color:#475467">${bulletList(d.newPayments)}</ul><a href="${base}/admin/payments" style="color:#123b5d;font-size:13px;font-weight:bold">Open payment ledger →</a></div></td></tr></table><h2 style="font-size:19px;margin:24px 0 12px;color:#123b5d">3. Learner progress</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="8" border="0" style="border-collapse:collapse;font-size:13px"><tr style="background:#eef4f8;color:#123b5d;text-align:left"><th style="padding:10px 8px">Programme</th><th style="padding:10px 8px;text-align:right">Enrolled</th><th style="padding:10px 8px;text-align:right">Phase 1</th><th style="padding:10px 8px;text-align:right">Phase 2</th><th style="padding:10px 8px;text-align:right">Phase 3</th><th style="padding:10px 8px;text-align:right">Ready/no session</th></tr>${progressRows}</table><p style="font-size:12px;color:#667085;margin:10px 0 0">Phase counts show learners who have completed each phase. “Ready/no session” identifies learners who may need scheduling attention.</p><h2 style="font-size:19px;margin:24px 0 12px;color:#123b5d">Phase 3 queue — who is ready</h2>${readyRows}<p><a href="${base}/admin/life-support-progress" style="color:#123b5d;font-size:13px;font-weight:bold">Open life-support progress →</a></p><h2 style="font-size:19px;margin:24px 0 12px;color:#123b5d">4. Code Ready payment position</h2>${codeReadyRows}<p><a href="${base}/admin/code-ready" style="color:#123b5d;font-size:13px;font-weight:bold">Open Code Ready →</a></p><h2 style="font-size:19px;margin:24px 0 12px;color:#123b5d">5. Community Simulations — next 14 days</h2>${communityRows}<p><a href="${base}/admin/code-ready-community" style="color:#123b5d;font-size:13px;font-weight:bold">Open Community Simulations →</a></p><h2 style="font-size:19px;margin:24px 0 12px;color:#123b5d">6. Financial position</h2>${financialRows}<p style="margin:15px 0 26px"><a href="${base}/admin" style="display:inline-block;background:#123b5d;color:#ffffff;text-decoration:none;border-radius:6px;padding:10px 16px;font-size:13px;font-weight:bold">Open admin dashboard</a></p></div><div style="background:#f8fafc;border-top:1px solid #e5e7eb;padding:20px 32px;color:#667085;font-size:12px">This brief was generated on ${esc(dateLabel)} at ${esc(generatedAt)}.<br>It is a summary, not a replacement for the live admin dashboard.<br><br><a href="${base}/notification-preferences" style="color:#123b5d">Manage alert preferences</a> · <a href="${base}/admin" style="color:#123b5d">Open admin dashboard</a><br><br>Paeds Resus</div></div></div>`;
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
  let lifeSupport: LifeSupportDigest | undefined;
  try {
    const n = async (q: ReturnType<typeof sql>) => { try { const [[r]] = (await db.execute(q)) as any; return Number(r?.n ?? 0); } catch { return 0; } };
    const requests = await summariseOpenRequests(db);
    lifeSupport = {
      counts: await loadPhaseCounts(db),
      readyLearners: await loadReadyForPhase3Learners(db),
      proofsWaiting: await n(sql`SELECT COUNT(*) AS n FROM enrollments WHERE elearningProofSubmittedAt IS NOT NULL AND elearningProofVerifiedAt IS NULL AND elearningProofRejectedAt IS NULL AND programType IN ('acls','pals','nrp') AND enrollmentStatus <> 'cancelled'`),
      examResultsWaiting: await n(sql`SELECT COUNT(*) AS n FROM final_exam_records WHERE status = 'submitted'`),
      ierpEvidenceWaiting: await n(sql`SELECT COUNT(DISTINCT programEnrollmentId) AS n FROM ierpPhase1Evidence WHERE status = 'submitted'`),
      requestedDays: requests.days.map(x => ({ date: x.date, learners: x.learners })),
      requestLearners: requests.learners,
    };
  } catch (error) {
    console.warn("[owner-alerts] life support digest failed:", error instanceof Error ? error.message : error);
  }
  let codeReady: CodeReadyDigestRow[] | undefined;
  try {
    const [rows] = await db.execute(sql`SELECT e.userId, COALESCE(u.name, u.email, CONCAT('User ', e.userId)) AS name, e.paidKes, e.pathway, MAX(CASE WHEN p.status = 'completed' THEN p.updatedAt END) AS lastPaymentAt FROM codeReadyEnrollments e JOIN users u ON u.id = e.userId LEFT JOIN codeReadyMpesaPayments p ON p.userId = e.userId GROUP BY e.userId, u.name, u.email, e.paidKes, e.pathway ORDER BY e.updatedAt DESC LIMIT 25`);
    codeReady = (rows as Row[]).map(r => ({ userId: Number(r.userId), name: String(r.name), paidKes: Number(r.paidKes ?? 0), pathway: String(r.pathway ?? "code_ready"), lastPaymentAt: r.lastPaymentAt ? new Date(r.lastPaymentAt).toISOString() : null }));
  } catch (error) { console.warn("[owner-alerts] Code Ready digest failed:", error instanceof Error ? error.message : error); }
  let community: CommunityDigestRow[] | undefined;
  try {
    const [rows] = await db.execute(sql`SELECT s.id AS sessionId, COALESCE(s.topic, p.name, 'Community Simulation') AS topic, s.startsAt, s.capacity, COUNT(DISTINCT CASE WHEN r.status = 'registered' THEN r.id END) AS registrations, COUNT(DISTINCT CASE WHEN a.state = 'attended' THEN a.registrationId END) AS attended, COUNT(DISTINCT CASE WHEN a.state = 'no_show' THEN a.registrationId END) AS noShows, COUNT(DISTINCT CASE WHEN r.emailVerificationStatus <> 'verified' THEN r.id END) AS unverified FROM codeReadyCommunitySessions s JOIN codeReadyCommunityProgrammes p ON p.id = s.programmeId LEFT JOIN codeReadyCommunityRegistrations r ON r.sessionId = s.id LEFT JOIN codeReadyCommunityAttendance a ON a.registrationId = r.id WHERE s.status = 'scheduled' AND s.startsAt >= NOW() AND s.startsAt < DATE_ADD(NOW(), INTERVAL 14 DAY) GROUP BY s.id, s.topic, p.name, s.startsAt, s.capacity ORDER BY s.startsAt LIMIT 10`);
    community = (rows as Row[]).map(r => ({ sessionId: Number(r.sessionId), topic: String(r.topic), startsAt: new Date(r.startsAt).toISOString(), capacity: r.capacity == null ? null : Number(r.capacity), registrations: Number(r.registrations ?? 0), attended: Number(r.attended ?? 0), noShows: Number(r.noShows ?? 0), unverified: Number(r.unverified ?? 0) }));
  } catch (error) { console.warn("[owner-alerts] Community Simulation digest failed:", error instanceof Error ? error.message : error); }
  return { programs: [...byProgram.values()], newEnrolments, newPayments, credentialsWaiting: Number(c?.n ?? 0), profilesWaiting, lifeSupport, codeReady, community };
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
