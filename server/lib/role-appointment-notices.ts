import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { inAppNotifications, institutionalAccounts, users } from "../../drizzle/schema";
import { sendEmail } from "../email";
import { getDb } from "../db";
import { PRODUCT_ROLE_DEFINITIONS } from "./institution-product-roles";

const ROLE_TYPE = "institution_role_assignment";
const MARKER = "role_email";
const MAX_PER_RUN = 100;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function productRoleLabel(roleKey: string): string {
  for (const roles of Object.values(PRODUCT_ROLE_DEFINITIONS)) {
    const hit = roles.find(role => role.roleKey === roleKey);
    if (hit) return hit.label;
  }
  return roleKey.replaceAll("_", " ");
}

/** In-app notice for a product role (chairs, deputy chairs, reviewers...). The email sweeper below sends the matching email. */
export async function notifyProductRole(
  db: any,
  opts: { institutionId: number; roleKey: string; userId?: number | null; email: string; status: "invited" | "active" },
): Promise<void> {
  let userId = opts.userId ?? null;
  if (userId == null) {
    const [found] = await db.select({ id: users.id }).from(users).where(eq(users.email, opts.email.trim().toLowerCase())).limit(1);
    userId = found?.id ?? null;
  }
  if (userId == null) return;
  const label = productRoleLabel(opts.roleKey);
  const active = opts.status === "active";
  await db.insert(inAppNotifications).values({
    userId,
    type: ROLE_TYPE,
    domain: "role",
    severity: active ? "info" : "action_required",
    requiresAction: false,
    institutionId: opts.institutionId,
    title: active ? `Your ${label} role is now active` : `You have been appointed ${label}`,
    body: active
      ? `You can now act as ${label}. Open your institution workspace to start.`
      : `You were appointed ${label}. It becomes active once another authorised person approves it, and you will be told straight away. Nothing is needed from you now.`,
    actionUrl: "/institution",
    dataJson: JSON.stringify({ institutionId: opts.institutionId, roleKey: opts.roleKey, status: opts.status }),
    read: false,
  });
}

export function buildRoleAppointmentEmail(opts: { baseUrl: string; name: string; title: string; body: string; actionUrl: string; institutionName?: string | null; needsAcceptance: boolean }) {
  const first = (opts.name || "").trim().split(/\s+/)[0] || "there";
  const url = opts.actionUrl.startsWith("http") ? opts.actionUrl : `${opts.baseUrl}${opts.actionUrl}`;
  const cta = opts.needsAcceptance ? "Accept or decline this role" : "Open my institution workspace";
  const inst = opts.institutionName ? ` at ${opts.institutionName}` : "";
  const subject = opts.needsAcceptance ? `Action needed: ${opts.title.replace(/\s+[—-]\s+acceptance required$/i, "")}` : opts.title;
  const how = opts.needsAcceptance
    ? "Sign in to Paeds Resus with this email address, then accept or decline. The role only starts once you accept."
    : "Sign in to Paeds Resus with this email address to continue.";
  const html = `<!doctype html><html><body style="margin:0;background:#f2f6f6;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f6f6;padding:24px 12px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#fff;padding:22px 28px 14px;border-bottom:4px solid #0a5a63"><img src="https://www.paedsresus.com/paeds-resus-logo-brand.png" alt="Paeds Resus" width="150" style="display:block;border:0;height:auto"></td></tr>
<tr><td style="padding:26px 28px 8px;color:#12303a;font-size:15px;line-height:1.6"><p style="margin:0 0 12px">Hello ${esc(first)},</p><p style="margin:0 0 12px;font-weight:700;font-size:17px">${esc(opts.title.replace(/\s+[—-]\s+acceptance required$/i, ""))}${esc(inst)}</p><p style="margin:0 0 18px">${esc(opts.body)}</p><p style="margin:0 0 22px"><a href="${esc(url)}" style="display:inline-block;background:#0a5a63;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 20px;border-radius:8px">${esc(cta)}</a></p><p style="margin:0 0 20px;color:#52636f;font-size:13px">${esc(how)}</p></td></tr>
<tr><td style="background:#f2f6f6;padding:14px 28px;color:#7a8896;font-size:11px;line-height:1.5">Paeds Resus Limited | 0706 781 260 | 0710 606 854 | paedsresus254@gmail.com</td></tr></table></td></tr></table></body></html>`;
  const text = `Hello ${first},\n\n${opts.title}${inst}\n\n${opts.body}\n\n${cta}: ${url}\n\n${how}\n\nPaeds Resus Limited`;
  return { subject, html, text };
}

/** Emails every new institutional role notice once (claim-before-send, rolled back on failure). Runs every few minutes. */
export async function runRoleAppointmentEmails(): Promise<{ sent: number; failed: number; skipped: number }> {
  const out = { sent: 0, failed: 0, skipped: 0 };
  const db = await getDb();
  if (!db) return out;
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  const since = new Date(Date.now() - 3 * 86_400_000);
  const notices = await db.select().from(inAppNotifications)
    .where(and(eq(inAppNotifications.type, ROLE_TYPE), gte(inAppNotifications.createdAt, since)))
    .orderBy(asc(inAppNotifications.id)).limit(300);
  if (!notices.length) return out;
  const markers = notices.map((n: any) => `${MARKER}:${n.id}`);
  const done = await db.select({ type: inAppNotifications.type }).from(inAppNotifications).where(inArray(inAppNotifications.type, markers));
  const doneSet = new Set(done.map((d: any) => d.type));
  const todo = notices.filter((n: any) => !doneSet.has(`${MARKER}:${n.id}`)).slice(0, MAX_PER_RUN);
  for (const n of todo) {
    const marker = `${MARKER}:${n.id}`;
    try {
      const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, n.userId)).limit(1);
      await db.insert(inAppNotifications).values({ userId: n.userId, type: marker, title: "Role email sent", body: n.title, read: true, dismissedAt: new Date() });
      if (!user?.email?.trim()) { out.skipped++; continue; }
      let institutionName: string | null = null;
      let instId: number | null = n.institutionId ?? null;
      if (instId == null && n.dataJson) {
        try { const parsed = JSON.parse(n.dataJson); instId = Number(parsed.institutionId) || null; } catch { /* ignore */ }
      }
      if (instId != null) {
        const [acct] = await db.select({ name: institutionalAccounts.companyName }).from(institutionalAccounts).where(eq(institutionalAccounts.id, instId)).limit(1);
        institutionName = acct?.name ?? null;
      }
      const mail = buildRoleAppointmentEmail({
        baseUrl, name: user.name ?? "", title: n.title, body: n.body,
        actionUrl: n.actionUrl || "/my-shift?tab=team", institutionName,
        needsAcceptance: /acceptance required/i.test(n.title),
      });
      const res = await sendEmail({ to: user.email.trim(), subject: mail.subject, htmlBody: mail.html, textBody: mail.text });
      if (!res.success) {
        await db.delete(inAppNotifications).where(and(eq(inAppNotifications.userId, n.userId), eq(inAppNotifications.type, marker)));
        out.failed++;
      } else out.sent++;
    } catch (error) {
      console.error("[RoleEmails] failed", n.id, error instanceof Error ? error.message : error);
      out.failed++;
    }
  }
  return out;
}
