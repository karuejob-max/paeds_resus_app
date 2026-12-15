import { sql } from "drizzle-orm";
import { sendEmail } from "../email";
import { nairobiToday } from "../../shared/duty-rota";
import { roleLabel } from "../../shared/role-outreach";
import { beforeStartDue, minutesUntilStart, shiftReminderPath, shiftReminderText, tomorrowNairobi, type ShiftReminderKind } from "../../shared/shift-reminders";
import { pushNotice } from "./notice";

/** Startup repair: one row per reminder sent, so nobody is reminded twice. Additive and idempotent. */
export const SHIFT_REMINDER_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS shift_reminder_log (
    id INT NOT NULL AUTO_INCREMENT, entry_id INT NOT NULL, kind VARCHAR(16) NOT NULL, channels VARCHAR(32) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (id), UNIQUE KEY shift_reminder_entry_kind_uq (entry_id, kind)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

type Row = Record<string, any>;

async function deliver(db: any, entry: Row, kind: ShiftReminderKind, now: Date): Promise<boolean> {
  const [claim] = (await db.execute(sql`INSERT IGNORE INTO shift_reminder_log (entry_id, kind) VALUES (${entry.id}, ${kind})`)) as any;
  if (!claim?.affectedRows) return false;
  const dutyDate = String(entry.dutyDate instanceof Date ? entry.dutyDate.toISOString() : entry.dutyDate).slice(0, 10);
  const text = shiftReminderText({ kind, dutyDate, label: entry.label, startTime: entry.startTime, endTime: entry.endTime, department: entry.department, ertRole: entry.ertRole ? roleLabel(entry.ertRole) : null });
  const channels: string[] = [];
  const push = await pushNotice(db, Number(entry.userId), { tier: kind === "before_start" ? "critical" : "important", title: text.title, body: text.body, url: shiftReminderPath(entry.utlStatus, Number(entry.institutionId) || null), tag: `shift-${entry.id}-${kind}` }, now);
  if (push.sent > 0) channels.push("push");
  // Without a phone notification set up, the evening reminder goes by email instead. The short-notice one never does: email is too slow.
  if (channels.length === 0 && kind === "evening_before" && entry.email) {
    try {
      await sendEmail({ to: entry.email, subject: text.title, textBody: `${text.body}${entry.utlStatus ? " You are the unit team leader (UTL): accept your duty and see what is expected of you" : " See your shift and team"}: https://www.paedsresus.com${shiftReminderPath(entry.utlStatus, Number(entry.institutionId) || null)}`, htmlBody: `<p>${text.body}</p>${entry.utlStatus ? "<p>You are the unit team leader (UTL). Accept your duty and see what is expected of you.</p>" : ""}<p><a href="https://www.paedsresus.com${shiftReminderPath(entry.utlStatus, Number(entry.institutionId) || null)}">${entry.utlStatus ? "Accept my duty and see what is expected" : "See my shift and team"}</a></p>` });
      channels.push("email");
    } catch (error) {
      console.warn("[shift-reminders] email failed:", error instanceof Error ? error.message : error);
    }
  }
  await db.execute(sql`UPDATE shift_reminder_log SET channels = ${channels.join(",")} WHERE entry_id = ${entry.id} AND kind = ${kind}`);
  return true;
}

const SELECT_ENTRIES = (date: ReturnType<typeof sql>) => sql`
  SELECT e.id, e.user_id AS userId, e.institution_id AS institutionId, e.duty_date AS dutyDate, e.label, e.start_time AS startTime, e.end_time AS endTime, u.email, d.department_name AS department,
         (SELECT a.role_key FROM iers_shift_role_assignments a JOIN iers_shift_teams t ON t.id = a.team_id
           WHERE a.provider_user_id = e.user_id AND t.shift_date = e.duty_date AND a.role_scope IN ('ertl','ert_member') AND a.assignment_status IN ('approved','accepted') LIMIT 1) AS ertRole,
         (SELECT s.assignment_status FROM shift_utl_rosters s WHERE s.utl_user_id = e.user_id AND s.shift_date = e.duty_date AND s.assignment_status IN ('pending_acceptance','active') LIMIT 1) AS utlStatus
  FROM institution_duty_entries e
  JOIN users u ON u.id = e.user_id
  JOIN institution_duty_rotas r ON r.id = e.rota_id AND r.status = 'published'
  LEFT JOIN facility_departments d ON d.id = e.department_id
  WHERE e.kind = 'work' AND e.user_id IS NOT NULL AND e.duty_date = ${date} LIMIT 2000`;

/** Evening before: everyone scheduled tomorrow. */
export async function runEveningBeforeSweep(db: any, now = new Date()): Promise<{ sent: number }> {
  const [rows] = (await db.execute(SELECT_ENTRIES(sql`${tomorrowNairobi(now)}`))) as any;
  let sent = 0;
  for (const entry of rows as Row[]) if (await deliver(db, entry, "evening_before", now)) sent++;
  return { sent };
}

/** Short notice: only people holding an emergency role, in the last 90 minutes before their shift. */
export async function runBeforeStartSweep(db: any, now = new Date()): Promise<{ sent: number }> {
  const [rows] = (await db.execute(SELECT_ENTRIES(sql`${nairobiToday(now)}`))) as any;
  let sent = 0;
  for (const entry of rows as Row[]) {
    if (!entry.ertRole) continue;
    const dutyDate = String(entry.dutyDate instanceof Date ? entry.dutyDate.toISOString() : entry.dutyDate).slice(0, 10);
    if (!beforeStartDue(minutesUntilStart(now, dutyDate, entry.startTime))) continue;
    if (await deliver(db, entry, "before_start", now)) sent++;
  }
  return { sent };
}
