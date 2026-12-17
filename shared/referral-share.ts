/** Ranks and ready-to-send messages for the "Bring colleagues" ladder. Shared by the app, emails and tests. */

export const PALS_AT = 2;
export const NRP_AT = 5;

export type ReferralRank = { title: string; blurb: string; next: string | null };

/** Rank names are a motivation device only. They never gate anything. */
export function referralRank(count: number): ReferralRank {
  if (count >= NRP_AT) return { title: "Lifeline", blurb: "PALS and NRP are unlocked for you.", next: null };
  if (count >= PALS_AT) return { title: "Responder", blurb: "PALS is unlocked for you.", next: `${NRP_AT - count} more to unlock NRP` };
  if (count >= 1) return { title: "Rescuer", blurb: "Your first colleague is in.", next: `${PALS_AT - count} more to unlock PALS` };
  return { title: "Starter", blurb: "Your colleagues are waiting to hear from you.", next: `${PALS_AT} colleagues unlock PALS` };
}

export type ShareKind = "group";

export function withRef(base: string, path: string, code: string, campaign: string, medium = "share"): string {
  return `${base.replace(/\/$/, "")}${path}?ref=${code}&utm_source=whatsapp&utm_medium=${medium}&utm_campaign=${campaign}`;
}

/** A plain, honest message a learner can paste into a ward, class or cohort group. */
export function shareMessage(_kind: ShareKind, url: string): string {
  return `Colleagues, who is in? Let us get our team trained in BLS and ACLS with Code Ready. It starts with KES 1,000 by M-Pesa, KES 7,000 in total, one step at a time. ${url}`;
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** "Alyne K." style label so a leaderboard never exposes full names. */
export function displayName(full: string | null | undefined): string {
  const parts = String(full ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "A colleague";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}
