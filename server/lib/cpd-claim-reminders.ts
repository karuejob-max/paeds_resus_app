import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { cpdAttendees, cpdCodeRevealLogs, cpdEvents, inAppNotifications, users } from "../../drizzle/schema";
import { formatNckDate } from "../../shared/cpd-nck-form";
import { sendEmail } from "../email";
import { todayEat } from "./cpd-nck-notify";

/**
 * NCK claim reminders. Points are lost when a verified attendee never enters the
 * code before NCK's claim-by date. Each morning (Nairobi) this nudges every verified
 * attendee who has NOT yet opened their code in My CPD: once the day before the
 * deadline and once on the deadline day. People who already opened it are left alone.
 * One reminder per attendee per stage (dedupeKey); email is best effort.
 */
export type ClaimReminderStage = "day_before" | "deadline_day";

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoDate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

/** Which reminder (if any) a session with this claim-by date gets today. Pure, for tests. */
export function claimReminderStage(claimByDate: string | null, today: string): ClaimReminderStage | null {
  if (!claimByDate) return null;
  if (claimByDate === addDays(today, 1)) return "day_before";
  if (claimByDate === today) return "deadline_day";
  return null;
}

export function claimReminderText(input: { sessionName: string; claimByDate: string; stage: ClaimReminderStage }) {
  const when = input.stage === "deadline_day" ? "today" : `tomorrow, ${formatNckDate(input.claimByDate)}`;
  return {
    title: input.stage === "deadline_day" ? "Last day to claim your CPD points" : "Claim your CPD points by tomorrow",
    body: `You haven't opened your NCK code for "${input.sessionName}" yet. NCK stops accepting it ${when}. Open My CPD, tap Claim CPD Points, and enter the code on the NCK WCEA portal.`,
  };
}

export async function runCpdClaimReminders(
  db: any,
  options: { now?: Date; baseUrl?: string } = {},
): Promise<{ sessions: number; reminded: number; emailed: number }> {
  const today = todayEat(options.now);
  const candidates = [addDays(today, 1), today];
  const events: Array<{ id: number; name: string; institutionalAccountId: number; nckClaimByDate: unknown }> = await db
    .select({
      id: cpdEvents.id,
      name: cpdEvents.name,
      institutionalAccountId: cpdEvents.institutionalAccountId,
      nckClaimByDate: cpdEvents.nckClaimByDate,
    })
    .from(cpdEvents)
    .where(and(isNotNull(cpdEvents.cpdCode), isNotNull(cpdEvents.nckClaimByDate)));
  const due = events
    .map(event => ({ event, claimBy: isoDate(event.nckClaimByDate) }))
    .filter(({ claimBy }) => claimBy != null && candidates.includes(claimBy));
  let reminded = 0;
  let emailed = 0;
  const base = (options.baseUrl ?? (process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com")).replace(/\/$/, "");
  for (const { event, claimBy } of due) {
    const stage = claimReminderStage(claimBy, today);
    if (!stage || !claimBy) continue;
    const attendees: Array<{ id: number; userId: number | null }> = await db
      .select({ id: cpdAttendees.id, userId: cpdAttendees.userId })
      .from(cpdAttendees)
      .where(and(
        eq(cpdAttendees.cpdEventId, event.id),
        eq(cpdAttendees.attendanceStatus, "attendance_verified"),
        isNotNull(cpdAttendees.userId),
      ));
    if (attendees.length === 0) continue;
    const revealed: Array<{ cpdAttendeeId: number }> = await db
      .select({ cpdAttendeeId: cpdCodeRevealLogs.cpdAttendeeId })
      .from(cpdCodeRevealLogs)
      .where(eq(cpdCodeRevealLogs.cpdEventId, event.id));
    const opened = new Set(revealed.map(row => row.cpdAttendeeId));
    const pending = attendees.filter(row => !opened.has(row.id) && row.userId != null) as Array<{ id: number; userId: number }>;
    if (pending.length === 0) continue;
    const keys = pending.map(row => `nck_claim_reminder:${stage}:${event.id}:${row.id}`);
    const existing: Array<{ dedupeKey: string | null }> = await db
      .select({ dedupeKey: inAppNotifications.dedupeKey })
      .from(inAppNotifications)
      .where(inArray(inAppNotifications.dedupeKey, keys));
    const sent = new Set(existing.map(row => row.dedupeKey));
    const todo = pending.filter(row => !sent.has(`nck_claim_reminder:${stage}:${event.id}:${row.id}`));
    if (todo.length === 0) continue;
    const text = claimReminderText({ sessionName: event.name, claimByDate: claimBy, stage });
    await db.insert(inAppNotifications).values(todo.map(row => ({
      userId: row.userId,
      type: "cpd_nck_claim_reminder",
      domain: "cpd",
      severity: stage === "deadline_day" ? "warning" : "info",
      requiresAction: true,
      institutionId: event.institutionalAccountId,
      dueAt: new Date(`${claimBy}T20:59:59.000Z`),
      title: text.title,
      body: text.body,
      actionUrl: "/my-cpd",
      relatedId: event.id,
      dedupeKey: `nck_claim_reminder:${stage}:${event.id}:${row.id}`,
    })));
    reminded += todo.length;
    const people: Array<{ id: number; email: string | null; name: string | null }> = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(inArray(users.id, todo.map(row => row.userId)));
    for (const person of people) {
      if (!person.email?.trim()) continue;
      const first = (person.name ?? "").trim().split(/\s+/)[0] || "Hello";
      const link = `${base}/my-cpd`;
      try {
        const res = await sendEmail({
          to: person.email.trim(),
          subject: text.title,
          textBody: `${first},\n\n${text.body}\n\n${link}\n\nPaeds Resus`,
          htmlBody: `<p>${first},</p><p>${text.body.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p><p><a href="${link}">Open My CPD</a></p><p>Paeds Resus</p>`,
        });
        if (res.success) emailed += 1;
      } catch (error) {
        console.error("[cpd-claim-reminders] email failed", error);
      }
    }
  }
  return { sessions: due.length, reminded, emailed };
}
