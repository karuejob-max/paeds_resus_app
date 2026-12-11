/**
 * One action list per facility.
 *
 * iers_action_items is the canonical action table for every source (evidence gaps, activations,
 * drills/debriefs, Care/Code Signal, incidents and QI reports). This module holds:
 *  - the IERMS 3.3 close target (30 days) and the effective due date for any action,
 *  - the mapping between the legacy QI action vocabulary and the canonical one,
 *  - the daily reminder / escalation sweep for actions that miss their due date.
 */
import { and, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import {
  iersActionItems,
  inAppNotifications,
  institutionalAccountAdmins,
  institutionalAccounts,
  institutionMemberships,
  users,
} from "../../drizzle/schema";
import { sendEmail } from "../email";
import { getDb } from "../db";

const DAY_MS = 24 * 60 * 60 * 1000;

/** IERMS standard 3.3: reported system gaps must be closed within 30 days. */
export const ACTION_CLOSE_TARGET_DAYS = 30;
/** The owner gets a reminder this many days before the due date. */
export const REMINDER_LEAD_DAYS = 7;
/** Overdue this many days or more goes to institution administrators and executives. */
export const SENIOR_ESCALATION_DAYS = 14;

export const OPEN_ACTION_STATUSES = ["open", "in_progress", "blocked", "awaiting_verification"] as const;
export type CanonicalActionStatus = "open" | "in_progress" | "blocked" | "awaiting_verification" | "closed" | "cancelled";
export type CanonicalPriority = "critical" | "high" | "medium" | "low";

export type QiActionStatus = "open" | "in_progress" | "completed" | "cancelled";
export type QiPriority = "low" | "medium" | "high" | "urgent";

/** Midnight UTC of the given instant, so due-date comparisons are by calendar day. */
export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function defaultDueDate(createdAt: Date = new Date()): Date {
  return new Date(startOfUtcDay(createdAt).getTime() + ACTION_CLOSE_TARGET_DAYS * DAY_MS);
}

/** The due date an action is held to: its own, or the 30-day target from when it was raised. */
export function effectiveDueDate(dueDate: Date | string | null | undefined, createdAt: Date): Date {
  if (dueDate) return startOfUtcDay(new Date(dueDate));
  return defaultDueDate(createdAt);
}

export function isOpenStatus(status: string): boolean {
  return (OPEN_ACTION_STATUSES as readonly string[]).includes(status);
}

/** Whole days past the due date (negative while still in time). */
export function daysOverdue(due: Date, now: Date = new Date()): number {
  return Math.round((startOfUtcDay(now).getTime() - startOfUtcDay(due).getTime()) / DAY_MS);
}

export function isOverdue(action: { status: string; dueDate: Date | string | null; createdAt: Date }, now: Date = new Date()): boolean {
  return isOpenStatus(action.status) && daysOverdue(effectiveDueDate(action.dueDate, action.createdAt), now) > 0;
}

/** Adds the effective due date and overdue state used by every action list. */
export function withDueState<T extends { status: string; dueDate: Date | string | null; createdAt: Date }>(action: T, now: Date = new Date()) {
  const due = effectiveDueDate(action.dueDate, action.createdAt);
  const late = daysOverdue(due, now);
  return { ...action, effectiveDueDate: due, overdue: isOpenStatus(action.status) && late > 0, daysOverdue: isOpenStatus(action.status) ? Math.max(0, late) : 0 };
}

/**
 * Escalation level an open action should be at today.
 * 0 none, 1 owner reminded (due within 7 days), 2 due date missed (owner + IERS leads),
 * 3 overdue 14+ days (administrators and executives too).
 */
export function targetEscalationLevel(due: Date, now: Date = new Date()): 0 | 1 | 2 | 3 {
  const late = daysOverdue(due, now);
  if (late >= SENIOR_ESCALATION_DAYS) return 3;
  if (late > 0) return 2;
  if (late >= -REMINDER_LEAD_DAYS) return 1;
  return 0;
}

// ── QI vocabulary ↔ canonical ────────────────────────────────────────────────

export function qiPriorityToCanonical(p: QiPriority): CanonicalPriority {
  return p === "urgent" ? "critical" : p;
}

export function canonicalPriorityToQi(p: CanonicalPriority): QiPriority {
  return p === "critical" ? "urgent" : p;
}

/** QI completion already requires evidence, so it maps to closed. */
export function qiStatusToCanonical(s: QiActionStatus): CanonicalActionStatus {
  return s === "completed" ? "closed" : s;
}

export function canonicalStatusToQi(s: CanonicalActionStatus): QiActionStatus {
  if (s === "closed") return "completed";
  if (s === "cancelled") return "cancelled";
  if (s === "open") return "open";
  return "in_progress";
}

// ── Escalation sweep ─────────────────────────────────────────────────────────

const LEAD_ROLES = ["erc_chair", "er_coordinator"] as const;
const SENIOR_ROLES = ["executive"] as const;
const MAX_ACTIONS_PER_RUN = 500;
const MAX_EMAILS_PER_RUN = 150;

export type EscalationItem = {
  actionId: number;
  institutionId: number;
  title: string;
  ownerUserId: number | null;
  due: Date;
  level: 1 | 2 | 3;
};

export type Recipients = { leads: number[]; seniors: number[] };

/** Who hears about one action at a given level. An unowned action goes to leads from level 1. */
export function recipientsFor(item: EscalationItem, r: Recipients): number[] {
  const out = new Set<number>();
  if (item.ownerUserId) out.add(item.ownerUserId);
  if (item.level >= 2 || !item.ownerUserId) r.leads.forEach(id => out.add(id));
  if (item.level >= 3) r.seniors.forEach(id => out.add(id));
  if (out.size === 0) r.seniors.forEach(id => out.add(id));
  return [...out];
}

function describe(item: EscalationItem, now: Date): string {
  const due = item.due.toISOString().slice(0, 10);
  const late = daysOverdue(item.due, now);
  if (late > 0) return `"${item.title}" was due ${due} and is ${late} day${late === 1 ? "" : "s"} overdue${item.ownerUserId ? "" : " (no owner yet)"}`;
  return `"${item.title}" is due ${due}${item.ownerUserId ? "" : " (no owner yet)"}`;
}

export function buildEscalationMessage(items: EscalationItem[], isOwnerOfAll: boolean, baseUrl: string, now: Date = new Date()) {
  const link = `${baseUrl.replace(/\/$/, "")}${isOwnerOfAll ? "/my-shift" : "/institution?section=iers&iersTab=evidence"}`;
  const overdue = items.filter(i => i.level >= 2).length;
  const subject = overdue > 0
    ? `${overdue} emergency-readiness action${overdue === 1 ? " has" : "s have"} missed the close date`
    : `Reminder: ${items.length} emergency-readiness action${items.length === 1 ? " is" : "s are"} due soon`;
  const lines = items.slice(0, 10).map(i => describe(i, now));
  if (items.length > 10) lines.push(`and ${items.length - 10} more`);
  const text = `${subject}.\n\n${lines.map(l => `- ${l}`).join("\n")}\n\nActions should be closed within ${ACTION_CLOSE_TARGET_DAYS} days of being raised. Update or close them here: ${link}\n\nPaeds Resus`;
  const html = `<p>${subject}.</p><ul>${lines.map(l => `<li>${l.replace(/</g, "&lt;")}</li>`).join("")}</ul><p>Actions should be closed within ${ACTION_CLOSE_TARGET_DAYS} days of being raised.</p><p><a href="${link}">Open the action list</a></p><p>Paeds Resus</p>`;
  return { subject, text, html, link, actionUrl: link.replace(/^https?:\/\/[^/]+/, "") };
}

async function loadRecipients(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, institutionIds: number[]): Promise<Map<number, Recipients>> {
  const map = new Map<number, Recipients>(institutionIds.map(id => [id, { leads: [], seniors: [] }]));
  if (!institutionIds.length) return map;
  const members = await db
    .select({ inst: institutionMemberships.institutionalAccountId, userId: institutionMemberships.userId, role: institutionMemberships.responsibilityRole })
    .from(institutionMemberships)
    .where(and(
      inArray(institutionMemberships.institutionalAccountId, institutionIds),
      eq(institutionMemberships.membershipStatus, "active"),
      inArray(institutionMemberships.responsibilityRole, [...LEAD_ROLES, ...SENIOR_ROLES]),
    ));
  for (const m of members) {
    if (!m.userId) continue;
    const r = map.get(m.inst)!;
    if ((LEAD_ROLES as readonly string[]).includes(m.role)) r.leads.push(m.userId);
    else r.seniors.push(m.userId);
  }
  const owners = await db.select({ inst: institutionalAccounts.id, userId: institutionalAccounts.userId }).from(institutionalAccounts).where(inArray(institutionalAccounts.id, institutionIds));
  for (const o of owners) if (o.userId) map.get(o.inst)!.seniors.push(o.userId);
  const admins = await db.select({ inst: institutionalAccountAdmins.institutionalAccountId, userId: institutionalAccountAdmins.userId }).from(institutionalAccountAdmins).where(inArray(institutionalAccountAdmins.institutionalAccountId, institutionIds));
  for (const a of admins) if (a.userId) map.get(a.inst)!.seniors.push(a.userId);
  for (const r of map.values()) {
    r.leads = [...new Set(r.leads)];
    r.seniors = [...new Set(r.seniors)];
  }
  return map;
}

/**
 * Daily: remind owners a week before the due date, alert IERS leads when the due date is missed,
 * and alert administrators/executives at 14 days overdue. Each level fires once per action;
 * each person gets one combined message per run.
 */
export async function runActionEscalations(now: Date = new Date()): Promise<{ actions: number; people: number; emailed: number; failed: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const horizon = new Date(startOfUtcDay(now).getTime() + REMINDER_LEAD_DAYS * DAY_MS);
  const nullDueCutoff = new Date(horizon.getTime() - ACTION_CLOSE_TARGET_DAYS * DAY_MS);
  const rows = await db
    .select({
      id: iersActionItems.id,
      institutionId: iersActionItems.institutionId,
      title: iersActionItems.title,
      ownerUserId: iersActionItems.ownerUserId,
      dueDate: iersActionItems.dueDate,
      createdAt: iersActionItems.createdAt,
      escalationLevel: iersActionItems.escalationLevel,
    })
    .from(iersActionItems)
    .where(and(
      inArray(iersActionItems.status, [...OPEN_ACTION_STATUSES]),
      lt(iersActionItems.escalationLevel, 3),
      or(
        lte(iersActionItems.dueDate, horizon),
        and(isNull(iersActionItems.dueDate), lte(iersActionItems.createdAt, nullDueCutoff)),
      ),
    ))
    .limit(MAX_ACTIONS_PER_RUN);

  const due: EscalationItem[] = [];
  for (const r of rows) {
    const d = effectiveDueDate(r.dueDate, r.createdAt);
    const level = targetEscalationLevel(d, now);
    if (level > (r.escalationLevel ?? 0)) due.push({ actionId: r.id, institutionId: r.institutionId, title: r.title, ownerUserId: r.ownerUserId, due: d, level: level as 1 | 2 | 3 });
  }
  const result = { actions: due.length, people: 0, emailed: 0, failed: 0 };
  if (!due.length) return result;

  const recipients = await loadRecipients(db, [...new Set(due.map(d => d.institutionId))]);
  const perPerson = new Map<number, EscalationItem[]>();
  for (const item of due) {
    for (const userId of recipientsFor(item, recipients.get(item.institutionId)!)) {
      const list = perPerson.get(userId) ?? [];
      list.push(item);
      perPerson.set(userId, list);
    }
  }
  result.people = perPerson.size;
  const people = perPerson.size
    ? await db.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, [...perPerson.keys()]))
    : [];
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  for (const p of people) {
    const items = perPerson.get(p.id)!.sort((a, b) => b.level - a.level || a.due.getTime() - b.due.getTime());
    const msg = buildEscalationMessage(items, items.every(i => i.ownerUserId === p.id), baseUrl, now);
    await db.insert(inAppNotifications).values({ userId: p.id, type: "iers_action_escalation", title: msg.subject, body: msg.text.split("\n\n")[1]?.slice(0, 1000) ?? msg.subject, actionUrl: msg.actionUrl, read: false });
    if (!p.email || result.emailed + result.failed >= MAX_EMAILS_PER_RUN) continue;
    const sent = await sendEmail({ to: p.email, subject: msg.subject, textBody: msg.text, htmlBody: msg.html });
    if (sent.success) result.emailed++;
    else result.failed++;
  }

  for (const item of due) {
    await db.update(iersActionItems).set({
      escalationLevel: item.level,
      ...(item.level === 1 ? { lastReminderAt: now } : { escalatedAt: now }),
      updatedAt: sql`${iersActionItems.updatedAt}`,
    }).where(eq(iersActionItems.id, item.actionId));
  }
  return result;
}

// ── QI view of a canonical action ────────────────────────────────────────────

const EVIDENCE_PREFIX = "Completed in QI with evidence: ";

export function qiClosureNote(evidenceUrl: string): string {
  return `${EVIDENCE_PREFIX}${evidenceUrl}`;
}

export function evidenceUrlFromClosureNote(note: string | null | undefined): string | null {
  if (!note?.startsWith(EVIDENCE_PREFIX)) return null;
  const url = note.slice(EVIDENCE_PREFIX.length).trim();
  return /^https?:\/\//i.test(url) ? url : null;
}

/** Canonical statuses that a QI status filter covers. */
export function canonicalStatusesForQi(s: QiActionStatus): CanonicalActionStatus[] {
  if (s === "completed") return ["closed"];
  if (s === "cancelled") return ["cancelled"];
  if (s === "open") return ["open"];
  return ["in_progress", "blocked", "awaiting_verification"];
}

type CanonicalRow = {
  id: number;
  institutionId: number;
  sourceId: number | null;
  gapDescription: string;
  ownerUserId: number | null;
  dueDate: Date | string | null;
  priority: CanonicalPriority;
  status: CanonicalActionStatus;
  closureNote: string | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** The legacy QI action shape, read from the canonical table, so QI screens and reports keep working. */
export function toQiActionView(a: CanonicalRow, now: Date = new Date()) {
  const due = effectiveDueDate(a.dueDate, a.createdAt);
  const status = canonicalStatusToQi(a.status);
  return {
    id: a.id,
    reportId: a.sourceId ?? 0,
    institutionalAccountId: a.institutionId,
    actionText: a.gapDescription,
    ownerUserId: a.ownerUserId,
    dueAt: due,
    priority: canonicalPriorityToQi(a.priority),
    status,
    evidenceUrl: evidenceUrlFromClosureNote(a.closureNote),
    completedAt: status === "completed" ? a.closedAt : null,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    overdue: (status === "open" || status === "in_progress") && daysOverdue(due, now) > 0,
  };
}
