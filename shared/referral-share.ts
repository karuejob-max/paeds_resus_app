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

export type ShareKind = "nurse" | "intern" | "group";

export function withRef(base: string, path: string, code: string, campaign: string, medium = "share"): string {
  return `${base.replace(/\/$/, "")}${path}?ref=${code}&utm_source=whatsapp&utm_medium=${medium}&utm_campaign=${campaign}`;
}

/** Plain, honest messages a learner can paste into a ward, class or cohort group. */
export function shareMessage(kind: ShareKind, url: string): string {
  if (kind === "nurse") {
    return `Nurses: I am doing BLS and ACLS with Paeds Resus. Start with KES 2,500 by M-Pesa and pay the rest of the KES 15,000 at your own pace. Join me, and we both move closer to PALS and NRP. ${url}`;
  }
  if (kind === "intern") {
    return `Interns: I am doing BLS and ACLS with Paeds Resus (IERP). Start with KES 2,500 by M-Pesa and pay the rest of the KES 15,000 at your own pace. BLS first, then ACLS. Start before your next rotation. ${url}`;
  }
  return `Colleagues, who is in? Let us get our whole team certified in BLS and ACLS before the next emergency finds us unready. It starts from KES 2,500 by M-Pesa and you can pay in instalments. Reply "in" once you have joined, and let us see how many of us we can get. ${url}`;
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
