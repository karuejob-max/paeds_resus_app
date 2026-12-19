/**
 * Platform admin alert rules: one email when a problem appears or grows, not on every hourly check.
 *
 * A rule is emailed again only when something new joins it since the last email (or, for rules that
 * cannot tell, when its count rises), with a 6-hour floor between emails, plus one reminder a week
 * while it stays unresolved. Admins can switch these emails off under "Platform health alerts" in
 * notification preferences.
 */
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { getDb, getRecentErrors } from "../db";
import {
  adminAlertDispatches,
  payments,
  enrollments,
  users,
  errorTracking,
  careSignalEvents,
  supportTickets,
} from "../../drizzle/schema";
import { sendEmail } from "../email";

const COOLDOWN_MS = 6 * 60 * 60 * 1000;
const REMINDER_MS = 7 * 24 * 60 * 60 * 1000;
/** Owner alert settings key that mutes these emails (see OWNER_ALERT_EVENTS). */
export const OPS_ALERT_EVENT_KEY = "ops_health";

export type AlertRule = {
  ruleKey: string;
  subject: string;
  body: string;
  metricValue: number;
  /** When the newest item entered this condition (e.g. an enrolment crossing 48 hours unpaid). */
  newestEnteredAt?: Date | null;
};

export type LastDispatch = { createdAt: Date; metricValue: number | null } | null;

/**
 * Decide whether a rule should be emailed now. An unchanged problem is not re-sent every few hours:
 * it is sent when first seen, again when a new item joins it (or the count rises), and as a weekly reminder.
 */
export function shouldSendAlert(rule: AlertRule, last: LastDispatch, now: Date = new Date()): boolean {
  if (!last) return true;
  const sinceLast = now.getTime() - new Date(last.createdAt).getTime();
  if (sinceLast < COOLDOWN_MS) return false;
  if (rule.newestEnteredAt) {
    if (new Date(rule.newestEnteredAt).getTime() > new Date(last.createdAt).getTime()) return true;
  } else if (rule.metricValue > (last.metricValue ?? 0)) {
    return true;
  }
  return sinceLast >= REMINDER_MS;
}

const maxDate = (dates: Array<Date | null | undefined>): Date | null => {
  let best: Date | null = null;
  for (const d of dates) {
    if (!d) continue;
    const t = new Date(d);
    if (!best || t.getTime() > best.getTime()) best = t;
  }
  return best;
};

const addHours = (d: Date, h: number) => new Date(new Date(d).getTime() + h * 60 * 60 * 1000);

const shortDate = (d: Date) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

const PROGRAM_LABELS: Record<string, string> = {
  bls: "BLS",
  acls: "ACLS",
  pals: "PALS",
  nrp: "NRP",
  heartsaver: "Heartsaver",
  instructor: "Instructor",
  fellowship: "Fellowship",
  fellowship_diploma: "Fellowship diploma",
  paeds_resus_ils: "Institutional Life Support",
};

function adminRecipients(): string[] {
  const raw =
    process.env.ADMIN_ALERT_EMAIL?.trim() ||
    process.env.OWNER_EMAIL?.trim() ||
    "paedsresus254@gmail.com";
  return raw.split(/[,;]/).map((e) => e.trim()).filter(Boolean);
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function buildAlertHtml(rule: AlertRule): string {
  const base = process.env.APP_BASE_URL ?? "https://www.paedsresus.com";
  return `<div style="font-family: Arial, sans-serif; max-width: 600px;"><h2 style="color: #b45309;">Paeds Resus — platform alert</h2><p><strong>${escapeHtml(rule.subject)}</strong></p><pre style="background: #f4f4f5; padding: 12px; white-space: pre-wrap; font-size: 13px;">${escapeHtml(rule.body)}</pre><p style="font-size: 12px; color: #666;">Review: ${base}/admin/ops</p><p style="font-size: 12px; color: #666;">You get this once when a problem appears or grows, and a weekly reminder while it lasts. Switch these emails off under Platform health alerts: ${base}/account/notifications</p></div>`;
}

async function lastDispatch(ruleKey: string): Promise<LastDispatch | "unavailable"> {
  const db = await getDb();
  if (!db) return "unavailable";
  const rows = await db
    .select({ createdAt: adminAlertDispatches.createdAt, metricValue: adminAlertDispatches.metricValue })
    .from(adminAlertDispatches)
    .where(eq(adminAlertDispatches.ruleKey, ruleKey))
    .orderBy(desc(adminAlertDispatches.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

/** Recipients whose admin account has switched off Platform health alert emails. */
async function mutedRecipients(): Promise<Set<string>> {
  const db = await getDb();
  if (!db) return new Set();
  try {
    const [rows] = (await db.execute(
      sql`SELECT LOWER(u.email) AS email FROM owner_alert_settings s JOIN users u ON u.id = s.user_id
          WHERE s.event_key = ${OPS_ALERT_EVENT_KEY} AND s.email_muted = 1 AND u.email IS NOT NULL`
    )) as unknown as [Array<{ email: string }>];
    return new Set((rows ?? []).map((r) => String(r.email)));
  } catch {
    return new Set(); // settings table not created yet: nobody has muted
  }
}

async function recordDispatch(rule: AlertRule, recipient: string, channel: "email") {
  const db = await getDb();
  if (!db) return;
  await db.insert(adminAlertDispatches).values({
    ruleKey: rule.ruleKey,
    channel,
    recipient,
    subject: rule.subject,
    bodySnippet: rule.body.slice(0, 2000),
    metricValue: rule.metricValue,
  });
}

async function sendAdminAlert(rule: AlertRule): Promise<boolean> {
  const last = await lastDispatch(rule.ruleKey);
  if (last === "unavailable" || !shouldSendAlert(rule, last)) {
    return false;
  }

  const muted = await mutedRecipients();
  const recipients = adminRecipients().filter((to) => !muted.has(to.toLowerCase()));
  if (recipients.length === 0) return false;

  const htmlBody = buildAlertHtml(rule);

  let sentAny = false;
  for (const to of recipients) {
    const result = await sendEmail({
      to,
      subject: `[Paeds Resus Ops] ${rule.subject}`,
      htmlBody,
      textBody: `${rule.subject}\n\n${rule.body}\n\nOpen /admin/ops`,
    });
    if (result.success) {
      sentAny = true;
      await recordDispatch(rule, to, "email");
    }
  }
  return sentAny;
}

export type StuckEnrollmentRow = {
  id: number;
  programType: string;
  createdAt: Date;
  userName: string | null;
  userEmail: string | null;
};

/** One email listing who is waiting (newest first), so the owner can follow up without opening admin. */
export function buildStuckEnrollmentsRule(rows: StuckEnrollmentRow[], maxListed = 15): AlertRule {
  const lines = rows.slice(0, maxListed).map((r) => {
    const who = r.userName?.trim() || r.userEmail || "Unknown learner";
    return `- ${who}: ${PROGRAM_LABELS[r.programType] ?? r.programType}, enrolled ${shortDate(r.createdAt)} (enrolment #${r.id})`;
  });
  const more = rows.length > maxListed ? `\n…and ${rows.length - maxListed} more on Admin > Ops.` : "";
  return {
    ruleKey: "stuck_enrollments",
    subject: `${rows.length} active enrolments unpaid for over 48 hours`,
    body: `${rows.length} active enrolments have not been paid for after 48 hours (cancelled enrolments are not counted):\n${lines.join("\n")}${more}`,
    metricValue: rows.length,
    newestEnteredAt: maxDate(rows.map((r) => addHours(r.createdAt, 48))),
  };
}

/** Evaluate thresholds and send alerts (hourly cron). */
export async function runAdminOpsAlerts(): Promise<{
  rulesEvaluated: number;
  alertsSent: number;
}> {
  const db = await getDb();
  if (!db) return { rulesEvaluated: 0, alertsSent: 0 };

  const rules: AlertRule[] = [];
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const paymentAlertsDisabled = /^(1|true|yes)$/i.test(
    process.env.DISABLE_PAYMENT_ALERTS?.trim() ?? "",
  );

  if (!paymentAlertsDisabled) {
    const staleMpesa = await db
      .select({ id: payments.id, createdAt: payments.createdAt })
      .from(payments)
      .where(
        and(
          eq(payments.status, "pending"),
          eq(payments.paymentMethod, "mpesa"),
          lt(payments.createdAt, twentyFourHoursAgo)
        )
      );
    if (staleMpesa.length >= 5) {
      rules.push({
        ruleKey: "stale_mpesa_pending",
        subject: `${staleMpesa.length} stale M-Pesa payments (>24h)`,
        body: `${staleMpesa.length} M-Pesa payments are still pending after 24 hours. Open M-Pesa reconciliation in admin.`,
        metricValue: staleMpesa.length,
        newestEnteredAt: maxDate(staleMpesa.map((p) => addHours(p.createdAt, 24))),
      });
    }

    const failedPayments = await db
      .select({ id: payments.id, createdAt: payments.createdAt })
      .from(payments)
      .where(and(eq(payments.status, "failed"), gte(payments.createdAt, twentyFourHoursAgo)));
    if (failedPayments.length >= 10) {
      rules.push({
        ruleKey: "failed_payments_spike",
        subject: `${failedPayments.length} failed payments in 24h`,
        body: `Payment failures spiked in the last 24 hours (${failedPayments.length} rows). Check webhook log and M-Pesa config.`,
        metricValue: failedPayments.length,
        newestEnteredAt: maxDate(failedPayments.map((p) => p.createdAt)),
      });
    }

    // Cancelled enrolments keep paymentStatus=pending for the audit trail; they are not waiting for payment.
    const stuckEnrollments = await db
      .select({
        id: enrollments.id,
        programType: enrollments.programType,
        createdAt: enrollments.createdAt,
        userName: users.name,
        userEmail: users.email,
      })
      .from(enrollments)
      .leftJoin(users, eq(users.id, enrollments.userId))
      .where(
        and(
          eq(enrollments.paymentStatus, "pending"),
          eq(enrollments.enrollmentStatus, "active"),
          lt(enrollments.createdAt, fortyEightHoursAgo)
        )
      )
      .orderBy(desc(enrollments.createdAt));
    if (stuckEnrollments.length >= 20) {
      rules.push(buildStuckEnrollmentsRule(stuckEnrollments));
    }
  }

  const criticalErrors = await db
    .select({ id: errorTracking.id, createdAt: errorTracking.createdAt })
    .from(errorTracking)
    .where(
      and(
        eq(errorTracking.severity, "critical"),
        eq(errorTracking.status, "new"),
        gte(errorTracking.createdAt, twentyFourHoursAgo)
      )
    );
  if (criticalErrors.length >= 1) {
    const recent = await getRecentErrors(3);
    const sample = recent
      .map((e) => `- ${e.errorType}: ${(e.errorMessage ?? "").slice(0, 120)}`)
      .join("\n");
    rules.push({
      ruleKey: "critical_errors",
      subject: `${criticalErrors.length} new critical error(s)`,
      body: `New critical errors in errorTracking:\n${sample}`,
      metricValue: criticalErrors.length,
      newestEnteredAt: maxDate(criticalErrors.map((e) => e.createdAt)),
    });
  }

  const careUnderReview = await db
    .select({ id: careSignalEvents.id })
    .from(careSignalEvents)
    .where(eq(careSignalEvents.status, "under_review"));
  if (careUnderReview.length >= 50) {
    rules.push({
      ruleKey: "care_signal_backlog",
      subject: `${careUnderReview.length} Care Signal events under review`,
      body: `Care Signal review queue has ${careUnderReview.length} events awaiting action.`,
      metricValue: careUnderReview.length,
    });
  }

  const openTickets = await db
    .select({ id: supportTickets.id })
    .from(supportTickets)
    .where(eq(supportTickets.status, "open"));
  if (openTickets.length >= 15) {
    rules.push({
      ruleKey: "support_backlog",
      subject: `${openTickets.length} open support tickets`,
      body: `Support ticket backlog: ${openTickets.length} open tickets.`,
      metricValue: openTickets.length,
    });
  }

  let alertsSent = 0;
  for (const rule of rules) {
    const sent = await sendAdminAlert(rule);
    if (sent) alertsSent++;
  }

  return { rulesEvaluated: rules.length, alertsSent };
}
