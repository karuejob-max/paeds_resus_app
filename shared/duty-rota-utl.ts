/**
 * Suggest a Unit Team Leader (UTL) for each date from the people the rota already schedules.
 * Pure and deterministic. It only ever PROPOSES: the ERCo approves, and each provider still
 * accepts the dated duty through the normal assignment path.
 */
import type { ShiftPeriod } from "./duty-rota";

export type CredentialState = "current" | "none";

export interface UtlCandidate {
  userId: number;
  name: string;
  /** Holds a current BLS certificate on the duty date. */
  bls: boolean;
  /** Holds a current ACLS certificate on the duty date. */
  acls: boolean;
  startTime: string | null;
  endTime: string | null;
  endDayOffset: 0 | 1;
}

export interface UtlDayInput {
  date: string;
  /** People the rota schedules on this date for the requested shift period. */
  scheduled: UtlCandidate[];
  /** A UTL is already assigned for this date and shift (do not overwrite). */
  alreadyAssignedUserId?: number | null;
}

export type UtlSuggestionReason =
  | "suggested"
  | "already_assigned"
  | "nobody_scheduled"
  | "nobody_credentialed";

export interface UtlSuggestion {
  date: string;
  reason: UtlSuggestionReason;
  pick: UtlCandidate | null;
  /** Other eligible people that day, best first, so the ERCo can swap in one click. */
  alternatives: UtlCandidate[];
  /** Why the pick was chosen, in plain words. */
  why: string | null;
  /** Scheduled people who were not eligible, so the gap is visible instead of silent. */
  ineligible: UtlCandidate[];
}

export function isCredentialed(c: UtlCandidate): boolean {
  return c.bls || c.acls;
}

/**
 * `recentUtlCounts` is how many UTL duties each person already had recently (fairness).
 * Rules, in order: must hold a current BLS or ACLS certificate; fewest UTL duties so far
 * (recent plus this plan); not the UTL the day before when anyone else could do it; ACLS
 * holders first on ties; then name for a stable result.
 */
export function suggestUtlPlan(days: UtlDayInput[], recentUtlCounts: Map<number, number> = new Map()): UtlSuggestion[] {
  const planned = new Map<number, number>();
  const result: UtlSuggestion[] = [];
  let previousPick: number | null = null;

  for (const day of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (day.alreadyAssignedUserId != null) {
      result.push({ date: day.date, reason: "already_assigned", pick: null, alternatives: [], why: null, ineligible: [] });
      previousPick = day.alreadyAssignedUserId;
      planned.set(day.alreadyAssignedUserId, (planned.get(day.alreadyAssignedUserId) ?? 0) + 1);
      continue;
    }
    const unique = new Map<number, UtlCandidate>();
    for (const c of day.scheduled) if (!unique.has(c.userId)) unique.set(c.userId, c);
    const everyone = [...unique.values()];
    const eligible = everyone.filter(isCredentialed);
    const ineligible = everyone.filter(c => !isCredentialed(c));

    if (everyone.length === 0) {
      result.push({ date: day.date, reason: "nobody_scheduled", pick: null, alternatives: [], why: null, ineligible: [] });
      previousPick = null;
      continue;
    }
    if (eligible.length === 0) {
      result.push({ date: day.date, reason: "nobody_credentialed", pick: null, alternatives: [], why: null, ineligible });
      previousPick = null;
      continue;
    }

    const load = (c: UtlCandidate) => (recentUtlCounts.get(c.userId) ?? 0) + (planned.get(c.userId) ?? 0);
    const ranked = [...eligible].sort((a, b) => {
      const consecutive = Number(a.userId === previousPick) - Number(b.userId === previousPick);
      const byLoad = load(a) - load(b);
      // Fairness first; back-to-back UTL days only break ties between equally loaded people.
      return byLoad || consecutive || Number(b.acls) - Number(a.acls) || a.name.localeCompare(b.name);
    });
    const pick = ranked[0];
    const why = load(pick) === 0 ? "Has not led recently" : `Fewest UTL duties so far (${load(pick)})`;
    planned.set(pick.userId, (planned.get(pick.userId) ?? 0) + 1);
    previousPick = pick.userId;
    result.push({ date: day.date, reason: "suggested", pick, alternatives: ranked.slice(1, 6), why, ineligible });
  }
  return result;
}
