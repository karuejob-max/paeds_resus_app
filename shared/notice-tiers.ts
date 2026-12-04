/**
 * Three kinds of notice, so alerts that matter can ring and the rest never become a nuisance.
 *  critical:  something needs a person now (an ERT activation, a shift role for the next few hours). Rings, stays on screen.
 *  important: needs an answer soon (a shift role days away, a licence to upload). A normal notification, quiet at night.
 *  routine:   good to know. In the app only, never a push.
 */
export type NoticeTier = "critical" | "important" | "routine";

export const MAX_NON_CRITICAL_PUSHES_PER_DAY = 3;
export const QUIET_HOURS_NAIROBI = { from: 21, to: 6 } as const;

export type PushPolicy = { send: boolean; requireInteraction: boolean; vibrate: number[]; silent: boolean; urgency: "high" | "normal" | "low"; ttlSeconds: number };

export function pushPolicy(tier: NoticeTier): PushPolicy {
  if (tier === "critical") return { send: true, requireInteraction: true, vibrate: [300, 150, 300, 150, 300], silent: false, urgency: "high", ttlSeconds: 3600 };
  if (tier === "important") return { send: true, requireInteraction: false, vibrate: [200], silent: false, urgency: "normal", ttlSeconds: 86400 };
  return { send: false, requireInteraction: false, vibrate: [], silent: true, urgency: "low", ttlSeconds: 86400 };
}

export function nairobiHour(now: Date): number {
  return (now.getUTCHours() + 3) % 24;
}

export function inQuietHours(now: Date): boolean {
  const h = nairobiHour(now);
  return h >= QUIET_HOURS_NAIROBI.from || h < QUIET_HOURS_NAIROBI.to;
}

/** Whether a push should go out now. Critical always goes; the rest respect quiet hours and a small daily cap. */
export function shouldPush(input: { tier: NoticeTier; now: Date; pushesToday: number }): boolean {
  const policy = pushPolicy(input.tier);
  if (!policy.send) return false;
  if (input.tier === "critical") return true;
  if (inQuietHours(input.now)) return false;
  return input.pushesToday < MAX_NON_CRITICAL_PUSHES_PER_DAY;
}

/** A shift role is critical when the shift starts within this many hours. */
export const SHIFT_ROLE_CRITICAL_WITHIN_HOURS = 12;
export function shiftRoleTier(hoursToShift: number): NoticeTier {
  return hoursToShift <= SHIFT_ROLE_CRITICAL_WITHIN_HOURS ? "critical" : "important";
}
