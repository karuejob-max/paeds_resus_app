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
  /** Holds a current ACLS certificate on the duty date. Shown for measurement only: it never decides who gets a turn. */
  acls: boolean;
  /** Has a nursing licence on file that counts (verified, awaiting review, or expired). False means none: not eligible yet. */
  licenceVerified?: boolean;
  /** Eligible on an uploaded licence still waiting for review. */
  licenceProvisional?: boolean;
  /** Licence on file but past its expiry date: still eligible (it shows the person is a nurse); a renewal reminder is shown. */
  licenceExpired?: boolean;
  /** First person listed on the department rota, or the department head/deputy: usually held up in managerial work, so goes last in each cycle. */
  inCharge?: boolean;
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

/** Life support proof on file (AHA eCard or Paeds Resus Provider certificate). Used for measurement, not eligibility. */
export function hasLifeSupportProof(c: UtlCandidate): boolean {
  return c.bls || c.acls;
}

/**
 * Every scheduled nurse can lead: an emergency-ready culture means every nurse takes a turn, whatever
 * life support proof they hold. `recentUtlCounts` is how many UTL duties each person already had recently.
 * Rules, in order: fewest UTL duties so far (recent plus this plan), so everyone has a turn before anyone
 * repeats; the in-charge nurse (department head or deputy, else first on the rota) is used only when nobody else eligible is on that shift; not the UTL the day before when
 * anyone else could do it; then name for a stable result.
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
    // Licence first: a nurse needs a licence on file (verified, awaiting review, or expired: the caller decides what counts).
    // Nurses with none are prompted to add it and shown as a visible gap. BLS/ACLS never decides who gets a turn.
    const eligible = everyone.filter(c => c.licenceVerified !== false);
    const ineligible: UtlCandidate[] = everyone.filter(c => c.licenceVerified === false);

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
    // The in-charge is held up in meetings and managerial work: she leads only when nobody else eligible is on that shift.
    const others = eligible.filter(c => !c.inCharge);
    const inChargeLastResort = others.length === 0;
    const pool = inChargeLastResort ? eligible : others;
    const ranked = [...pool].sort((a, b) => {
      const consecutive = Number(a.userId === previousPick) - Number(b.userId === previousPick);
      const byLoad = load(a) - load(b);
      // Fairness first; back-to-back UTL days only break ties between equally loaded people.
      return byLoad || Number(!!a.inCharge) - Number(!!b.inCharge) || consecutive || a.name.localeCompare(b.name);
    });
    const pick = ranked[0];
    const why = inChargeLastResort && pick.inCharge ? "In-charge covering: nobody else eligible is on this shift" : load(pick) === 0 ? "Has not led recently" : `Fewest UTL duties so far (${load(pick)})`;
    planned.set(pick.userId, (planned.get(pick.userId) ?? 0) + 1);
    previousPick = pick.userId;
    result.push({ date: day.date, reason: "suggested", pick, alternatives: [...ranked.slice(1), ...eligible.filter(c => !pool.includes(c))].slice(0, 6), why, ineligible });
  }
  return result;
}
