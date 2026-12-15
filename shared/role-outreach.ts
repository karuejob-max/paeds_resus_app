import { memberWorkspacePath } from "./member-workspace-link";
/** When a nurse who has not answered a shift role should be reminded. Pure so it can be tested. */
export type RoleOutreachKind = "initial" | "reminder_1" | "reminder_2" | "reminder_manual";

export const REMINDER_1_AFTER_HOURS = 20;
export const REMINDER_2_AFTER_HOURS = 68;

/** Which reminder (if any) is due now. `sent` is the kinds already sent for this assignment. */
export function nextReminderDue(ageHours: number, sent: ReadonlySet<string>, hoursToShift: number): RoleOutreachKind | null {
  if (hoursToShift <= 0) return null; // the shift has started; the role will expire, no point nagging
  if (ageHours >= REMINDER_2_AFTER_HOURS && !sent.has("reminder_2")) return "reminder_2";
  if (ageHours >= REMINDER_1_AFTER_HOURS && !sent.has("reminder_1")) return "reminder_1";
  return null;
}

export function roleLabel(roleKey: string): string {
  return roleKey.replace(/_/g, " ").toUpperCase();
}

/** With institutionId the link opens that hospital's member workspace; without it, the individual My Shift page. */
export function roleLink(baseUrl: string, assignmentId: number, institutionId?: number | null): string {
  const base = baseUrl.replace(/\/$/, "");
  return institutionId ? `${base}${memberWorkspacePath(institutionId, `role-${assignmentId}`)}` : `${base}/my-shift?tab=team&focus=role-${assignmentId}`;
}

import { supportWhatsAppUrl } from "./support-contact";

const esc = (value: string): string => value.replace(/[&<>\"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[character]!);

function formatShiftDate(date: string): string {
  const parsed = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(parsed);
}

function shiftLabel(shiftType: string): string {
  const value = shiftType.trim().toLowerCase();
  if (value === "morning" || value === "day") return "Day shift";
  if (value === "evening") return "Evening shift";
  if (value === "night") return "Night shift";
  return `${shiftType.trim().replace(/\b\w/g, character => character.toUpperCase())} shift`;
}

function roleDetails(roleKey: string): { short: string; full: string; explanation: string } {
  const key = roleKey.toLowerCase();
  if (key.includes("ertl") || key === "team_leader" || key === "team leader" || key === "ert_leader") {
    return {
      short: "ERTL",
      full: "Emergency Response Team Lead",
      explanation: "Coordinates the Emergency Response Team and supports a safe, organised response when the team is activated.",
    };
  }
  return {
    short: "UTL",
    full: "Unit Team Lead",
    explanation: "Checks the approved crash cart, receives ERT activations, and helps the team start safely during the shift.",
  };
}

export function roleMessage(kind: RoleOutreachKind, input: { name: string | null; roleKey: string; shiftDate: string; shiftType: string; link: string; licenceLink?: string }): { subject: string; text: string; html: string; sms: string } {
  const first = (input.name ?? "").trim().split(/\s+/)[0] || "there";
  const details = roleDetails(input.roleKey);
  const date = formatShiftDate(input.shiftDate);
  const shift = shiftLabel(input.shiftType);
  const supportLink = supportWhatsAppUrl(`Hello Paeds Resus, I have a question about my ${details.short} role on ${date}.`);
  const lead = kind === "initial"
    ? `You have been assigned a ${details.short} duty.`
    : `Your ${details.short} duty is still waiting for your response.`;
  const subject = kind === "initial"
    ? `Action needed: confirm your ${details.short} duty — ${date}`
    : `Reminder: confirm your ${details.short} duty — ${date}`;
  const licenceText = input.licenceLink ? `\n\nYour nursing licence is not on your profile yet. Add it here: ${input.licenceLink}` : "";
  const text = [
    `Hello ${first},`,
    "",
    `ACTION REQUIRED: ${details.short} duty`,
    `${details.full}`,
    `${date} · ${shift}`,
    "Awaiting your response",
    "",
    lead,
    details.explanation,
    "",
    `Please open the link to accept this duty, or decline it and give a reason so your department can arrange cover: ${input.link}`,
    licenceText.trim(),
    "",
    `Questions? Message Paeds Resus on WhatsApp: ${supportLink}`,
    "",
    "Paeds Resus",
  ].filter(Boolean).join("\n");
  const licenceHtml = input.licenceLink
    ? `<div style="margin:20px 0 0;padding:14px 16px;background:#fff8e8;border:1px solid #f1d18a;border-radius:10px;color:#624b16;font-size:13px;line-height:1.5"><strong>Profile check:</strong> your nursing licence is not on your profile yet. <a href="${esc(input.licenceLink)}" style="color:#8a5a00;font-weight:700">Add my licence</a></div>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#eef5f5;color:#17343b;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef5f5;padding:18px 10px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #d7e4e4"><tr><td style="background:#075b63;padding:22px 26px;color:#ffffff"><div style="font-size:13px;letter-spacing:1.4px;font-weight:700;text-transform:uppercase;opacity:.88">Paeds Resus · action required</div><div style="margin-top:8px;font-size:26px;line-height:1.15;font-weight:700">Confirm your ${esc(details.short)} duty</div></td></tr><tr><td style="padding:26px 26px 10px"><p style="margin:0 0 16px;font-size:16px;line-height:1.5">Hello ${esc(first)},</p><p style="margin:0 0 18px;font-size:16px;line-height:1.55">${esc(lead)} Please review the details below and respond today.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #cfe0e0;border-radius:12px;background:#f5faf9"><tr><td style="padding:18px 18px 8px"><div style="font-size:12px;letter-spacing:.8px;text-transform:uppercase;color:#537277;font-weight:700">Assigned role</div><div style="margin-top:5px;font-size:21px;font-weight:700;color:#075b63">${esc(details.short)} <span style="font-size:15px;font-weight:400;color:#36545a">· ${esc(details.full)}</span></div></td></tr><tr><td style="padding:8px 18px 18px"><div style="font-size:16px;font-weight:700;color:#17343b">${esc(date)}</div><div style="margin-top:3px;color:#537277;font-size:14px">${esc(shift)}</div><div style="display:inline-block;margin-top:12px;padding:6px 10px;border-radius:999px;background:#fff1d6;color:#865b12;font-size:12px;font-weight:700">Awaiting your response</div></td></tr></table><p style="margin:20px 0 0;font-size:14px;line-height:1.55;color:#405b60"><strong>What this role involves:</strong> ${esc(details.explanation)}</p><p style="margin:22px 0 10px"><a href="${esc(input.link)}" style="display:block;text-align:center;background:#e36b2c;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;padding:14px 18px;border-radius:10px">Review and respond</a></p><p style="margin:0;text-align:center;font-size:12px;color:#708487">You can accept the duty or decline it with a reason so your department can arrange cover.</p>${licenceHtml}<div style="margin:24px 0 0;padding-top:18px;border-top:1px solid #e1ebeb;font-size:13px;line-height:1.6;color:#526b70">Need help? <a href="${esc(supportLink)}" style="color:#075b63;font-weight:700">Message Paeds Resus on WhatsApp</a>.</div></td></tr><tr><td style="background:#f3f7f7;padding:16px 26px;color:#718487;font-size:11px;line-height:1.5">This is an operational duty reminder. The link above always shows the current status of this duty.<br>Paeds Resus · paedsresus254@gmail.com</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html, sms: `Paeds Resus: ${lead} ${date}, ${shift}. Accept or decline here: ${input.link}` };
}

/** A prefilled WhatsApp message a unit in-charge can send to a nurse who has not answered. */
export function whatsappNudgeLink(phone: string | null | undefined, text: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const international = digits.startsWith("254") ? digits : digits.startsWith("0") ? `254${digits.slice(1)}` : digits;
  return `https://wa.me/${international}?text=${encodeURIComponent(text)}`;
}
