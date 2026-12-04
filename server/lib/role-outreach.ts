import { sql } from "drizzle-orm";
import { sendEmail } from "../email";
import { pushNotice } from "./notice";
import { shiftRoleTier } from "../../shared/notice-tiers";
import { nextReminderDue, roleLabel, roleLink, roleMessage, type RoleOutreachKind } from "../../shared/role-outreach";

/** Startup repair: one row per message sent, so nobody is messaged twice for the same thing. Additive and idempotent. */
export const ROLE_OUTREACH_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS role_outreach_log (
    id INT NOT NULL AUTO_INCREMENT, assignment_id INT NOT NULL, kind VARCHAR(16) NOT NULL,
    channels VARCHAR(32) NOT NULL DEFAULT '', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY role_outreach_assignment_kind_uq (assignment_id, kind)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

const baseUrl = () => process.env.APP_BASE_URL || "https://www.paedsresus.com";
const esc = (v: string) => v.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

type Row = Record<string, any>;

async function loadAssignment(db: any, assignmentId: number): Promise<Row | null> {
  const [rows] = (await db.execute(sql`
    SELECT a.id, a.provider_user_id AS userId, a.role_key AS roleKey,
           TIMESTAMPDIFF(HOUR, NOW(), TIMESTAMP(t.shift_date, t.shift_start_time)) AS hoursToShift,
           EXISTS(SELECT 1 FROM professionalCredentials c WHERE c.userId = a.provider_user_id AND c.credentialType = 'regulatory_license') AS hasLicence,
           a.assignment_status AS status, u.name, u.email, u.phone, t.shift_date AS shiftDate, t.shift_type AS shiftType
    FROM iers_shift_role_assignments a
    JOIN users u ON u.id = a.provider_user_id
    JOIN iers_shift_teams t ON t.id = a.team_id
    WHERE a.id = ${assignmentId} LIMIT 1`)) as any;
  return (rows as Row[])[0] ?? null;
}

/** Email and SMS for one pending role, once per kind. Best effort: a failed channel never blocks the app. */
export async function sendRoleOutreach(db: any, assignmentId: number, kind: RoleOutreachKind): Promise<{ sent: boolean; channels: string[] }> {
  try {
    const a = await loadAssignment(db, assignmentId);
    if (!a || a.status !== "pending_acceptance") return { sent: false, channels: [] };
    const [claim] = (await db.execute(sql`INSERT IGNORE INTO role_outreach_log (assignment_id, kind) VALUES (${assignmentId}, ${kind})`)) as any;
    if (!claim?.affectedRows) return { sent: false, channels: [] }; // already sent
    const shiftDate = a.shiftDate instanceof Date ? a.shiftDate.toISOString().slice(0, 10) : String(a.shiftDate).slice(0, 10);
    const link = roleLink(baseUrl(), assignmentId);
    const licenceLink = Number(a.hasLicence) ? undefined : `${baseUrl().replace(/\/$/, "")}/provider-profile#licence`;
    const msg = roleMessage(kind, { name: a.name, roleKey: a.roleKey, shiftDate, shiftType: a.shiftType, link, licenceLink });
    const channels: string[] = [];
    if (a.email) {
      const r = await sendEmail({ to: a.email, subject: msg.subject, textBody: msg.text, htmlBody: `<p>${esc(msg.text).replace(link, `<a href="${link}">${link}</a>`)}</p>` });
      if ((r as any)?.success !== false) channels.push("email");
    }
    // Push is free and reaches a phone with the site closed. No SMS: it costs per message.
    const push = await pushNotice(db, Number(a.userId), {
      tier: shiftRoleTier(Number(a.hoursToShift)),
      title: kind === "initial" ? "Shift role: please accept or decline" : "Reminder: shift role waiting for you",
      body: `${roleLabel(a.roleKey)} · ${a.shiftType} shift ${shiftDate}. Tap to accept or decline.`,
      url: `/my-shift?tab=team&focus=role-${assignmentId}`,
      tag: `role-${assignmentId}`,
    });
    if (push.sent > 0) channels.push("push");
    await db.execute(sql`UPDATE role_outreach_log SET channels = ${channels.join(",")} WHERE assignment_id = ${assignmentId} AND kind = ${kind}`);
    return { sent: true, channels };
  } catch (error) {
    console.warn("[role-outreach] failed:", error instanceof Error ? error.message : error);
    return { sent: false, channels: [] };
  }
}

/** Daily: remind nurses who still have not answered. */
export async function runRoleAcceptanceSweep(db: any): Promise<{ reminded: number }> {
  const [rows] = (await db.execute(sql`
    SELECT a.id, TIMESTAMPDIFF(HOUR, a.created_at, NOW()) AS ageHours,
           TIMESTAMPDIFF(HOUR, NOW(), TIMESTAMP(t.shift_date, t.shift_start_time)) AS hoursToShift
    FROM iers_shift_role_assignments a JOIN iers_shift_teams t ON t.id = a.team_id
    WHERE a.assignment_status = 'pending_acceptance' LIMIT 500`)) as any;
  let reminded = 0;
  for (const r of rows as Row[]) {
    const [sentRows] = (await db.execute(sql`SELECT kind FROM role_outreach_log WHERE assignment_id = ${r.id}`)) as any;
    const sent = new Set<string>((sentRows as Row[]).map(s => String(s.kind)));
    const due = nextReminderDue(Number(r.ageHours), sent, Number(r.hoursToShift));
    if (due && (await sendRoleOutreach(db, Number(r.id), due)).sent) reminded++;
  }
  return { reminded };
}
