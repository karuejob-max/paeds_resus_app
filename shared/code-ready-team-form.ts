/**
 * The Code Ready team form takes choices, not typing: county from the 47, facility from the Ministry of Health
 * list, ward from a list, team name from suggestions. That keeps teams easy to match to an institution later.
 */
import { GLOBAL_DEPARTMENTS } from "./clinical-departments";

/** Wards offered when the facility has no department list of its own. */
export const DEFAULT_WARDS: string[] = [...Array.from(new Set(GLOBAL_DEPARTMENTS.flatMap((d) => d.subs))).sort(), "Other ward or unit"];

/** Team names offered for a ward. */
export function teamNameOptions(ward: string): string[] {
  const base = ward && ward !== "Other ward or unit" ? ward : "Code Ready";
  return [`${base} team`, `${base} day team`, `${base} night team`, `${base} lifesavers`];
}

/** "Murang'a", "MURANGA" and "Muranga" are the same county. */
export const countyKey = (county: string) => county.toLowerCase().replace(/[^a-z]/g, "");
