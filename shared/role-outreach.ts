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

export function roleLink(baseUrl: string, assignmentId: number): string {
  return `${baseUrl.replace(/\/$/, "")}/my-shift?tab=team&focus=role-${assignmentId}`;
}

import { supportWhatsAppUrl } from "./support-contact";

export function roleMessage(kind: RoleOutreachKind, input: { name: string | null; roleKey: string; shiftDate: string; shiftType: string; link: string; licenceLink?: string }): { subject: string; text: string; sms: string } {
  const first = (input.name ?? "").trim().split(/\s+/)[0] || "Hello";
  const role = roleLabel(input.roleKey);
  const when = `${input.shiftType} shift on ${input.shiftDate}`;
  const lead = kind === "initial" ? `You have been nominated as ${role} for the ${when}.` : `Reminder: you have not yet answered your ${role} role for the ${when}.`;
  const tip = kind === "initial" ? " Tip: on that page, tap \"Turn on alerts\" so we can reach you even when the app is closed." : "";
  const licence = input.licenceLink ? ` One more thing: your nursing licence is not on your profile yet. Upload it here: ${input.licenceLink}` : "";
  return {
    subject: kind === "initial" ? `Your ${role} role for ${input.shiftDate}: please accept or decline` : `Reminder: ${role} role for ${input.shiftDate} is waiting for your answer`,
    text: `${first}, ${lead} It takes one tap to accept, or choose a reason if you cannot: ${input.link}${tip}${licence} Questions? Message us on WhatsApp: ${supportWhatsAppUrl(`Hello Paeds Resus, I have a question about my ${role} role on ${input.shiftDate}.`)}`,
    sms: `Paeds Resus: ${lead} Accept or decline here: ${input.link}`,
  };
}

/** A prefilled WhatsApp message a unit in-charge can send to a nurse who has not answered. */
export function whatsappNudgeLink(phone: string | null | undefined, text: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const international = digits.startsWith("254") ? digits : digits.startsWith("0") ? `254${digits.slice(1)}` : digits;
  return `https://wa.me/${international}?text=${encodeURIComponent(text)}`;
}
