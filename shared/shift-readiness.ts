/**
 * Shift readiness: the start-time lock and the specific crash-cart checklist.
 * Shared by the server (which enforces the lock) and the app (which shows it).
 * Kenyan facilities run on Africa/Nairobi time (UTC+3, no daylight saving).
 */

/** The instant (ms since epoch) a shift starts, from its date and "HH:MM[:SS]" start time. Null when unknown. */
export function shiftStartInstant(shiftDate: Date | string, startTime: string | null | undefined): number | null {
  if (!startTime || !/^\d{2}:\d{2}/.test(startTime)) return null;
  const day = (typeof shiftDate === "string" ? shiftDate : shiftDate.toISOString()).slice(0, 10);
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = startTime.slice(0, 5).split(":").map(Number);
  if (![y, m, d, hh, mm].every(Number.isFinite)) return null;
  return Date.UTC(y, m - 1, d, hh - 3, mm);
}

/** True once the shift has started. An unknown start time never blocks (the lock is only as good as the roster data). */
export function shiftHasStarted(now: Date | number, shiftDate: Date | string, startTime: string | null | undefined): boolean {
  const start = shiftStartInstant(shiftDate, startTime);
  if (start == null) return true;
  return (typeof now === "number" ? now : now.getTime()) >= start;
}

export const SHIFT_NOT_STARTED_MESSAGE = "Readiness opens when your shift starts, so it reflects the cart and the team as they really are at the start of the shift.";

export type CrashCartSectionId = "medications" | "airway" | "breathing" | "circulation" | "other";
export type CrashCartItem = { code: string; label: string; critical: boolean };
export type CrashCartSection = { id: CrashCartSectionId; title: string; items: CrashCartItem[] };

/**
 * Specific items, not generalities, so the institution can see exactly what is missing.
 * Sizes and formulations follow the facility's own approved list; this is the baseline a UTL checks.
 */
export const CRASH_CART_SECTIONS: CrashCartSection[] = [
  {
    id: "medications",
    title: "Medications",
    items: [
      { code: "med_adrenaline", label: "Adrenaline (epinephrine) ampoules, in date", critical: true },
      { code: "med_amiodarone", label: "Amiodarone, in date", critical: true },
      { code: "med_atropine", label: "Atropine, in date", critical: false },
      { code: "med_dextrose", label: "Dextrose 10% (or facility glucose solution), in date", critical: true },
      { code: "med_calcium", label: "Calcium gluconate/chloride, in date", critical: false },
      { code: "med_sodium_bicarb", label: "Sodium bicarbonate, in date", critical: false },
      { code: "med_naloxone", label: "Naloxone, in date", critical: false },
      { code: "med_midazolam_diazepam", label: "Anticonvulsant (midazolam or diazepam), in date", critical: true },
      { code: "med_hydrocortisone", label: "Hydrocortisone, in date", critical: false },
      { code: "med_salbutamol", label: "Salbutamol inhaler/nebules, in date", critical: false },
      { code: "med_water_flushes", label: "Sterile water and 0.9% saline flushes", critical: false },
    ],
  },
  {
    id: "airway",
    title: "Airway",
    items: [
      { code: "airway_oropharyngeal", label: "Oropharyngeal airways, all paediatric sizes", critical: true },
      { code: "airway_ett_cuffed", label: "Endotracheal tubes, cuffed and uncuffed, sizes 2.5–7.0", critical: true },
      { code: "airway_laryngoscope", label: "Laryngoscope handle and blades, light working", critical: true },
      { code: "airway_stylets_bougie", label: "Stylets/introducer and tube ties", critical: false },
      { code: "airway_lma", label: "Laryngeal mask airways, sizes 1–3", critical: false },
      { code: "airway_suction_unit", label: "Suction unit working", critical: true },
      { code: "airway_suction_catheters", label: "Yankauer and suction catheters, all sizes", critical: true },
      { code: "airway_magill", label: "Magill forceps", critical: false },
    ],
  },
  {
    id: "breathing",
    title: "Breathing",
    items: [
      { code: "breath_bvm_infant", label: "Bag-valve-mask with reservoir: infant", critical: true },
      { code: "breath_bvm_child", label: "Bag-valve-mask with reservoir: child", critical: true },
      { code: "breath_masks", label: "Face masks, all paediatric sizes", critical: true },
      { code: "breath_oxygen", label: "Oxygen cylinder or wall outlet, with regulator and enough supply", critical: true },
      { code: "breath_oxygen_tubing", label: "Oxygen tubing and non-rebreather masks", critical: true },
      { code: "breath_nebuliser", label: "Nebuliser kit", critical: false },
      { code: "breath_pulse_oximeter", label: "Pulse oximeter with paediatric probe", critical: true },
    ],
  },
  {
    id: "circulation",
    title: "Circulation",
    items: [
      { code: "circ_defib_working", label: "Defibrillator/AED self-test passed, battery charged", critical: true },
      { code: "circ_defib_pads", label: "Defibrillator pads and cables: paediatric and adult", critical: true },
      { code: "circ_iv_cannulas", label: "IV cannulas, sizes 18–26G", critical: true },
      { code: "circ_io", label: "IO needles and driver", critical: true },
      { code: "circ_fluids", label: "IV fluids (0.9% saline or Ringer's lactate) and giving sets", critical: true },
      { code: "circ_syringes", label: "Syringes and needles, all sizes", critical: false },
      { code: "circ_bp_cuffs", label: "Blood pressure cuffs, all paediatric sizes", critical: false },
      { code: "circ_glucometer", label: "Glucometer and strips, in date", critical: true },
    ],
  },
  {
    id: "other",
    title: "Other equipment",
    items: [
      { code: "other_seal", label: "Crash cart seal numbered and intact", critical: true },
      { code: "other_length_tape", label: "Length-based tape or weight/dose chart", critical: true },
      { code: "other_algorithms", label: "Current emergency algorithm cards", critical: false },
      { code: "other_ppe", label: "Gloves, aprons, masks and eye protection", critical: false },
      { code: "other_sharps", label: "Sharps container", critical: false },
      { code: "other_ng_tubes", label: "NG tubes and urinary catheters", critical: false },
      { code: "other_thermometer", label: "Thermometer and warming blanket", critical: false },
      { code: "other_torch", label: "Torch with working batteries", critical: false },
    ],
  },
];

export const CRASH_CART_ITEMS: CrashCartItem[] = CRASH_CART_SECTIONS.flatMap((section) => section.items);
const ITEM_BY_CODE = new Map(CRASH_CART_SECTIONS.flatMap((s) => s.items.map((item) => [item.code, { ...item, section: s.title }] as const)));

export function isKnownCrashCartItem(code: string): boolean {
  return ITEM_BY_CODE.has(code);
}

export type MissingCrashCartItem = { code: string; label: string; section: string; critical: boolean };

/** Everything on the checklist that was not ticked as present, with its section, critical items first. */
export function missingCrashCartItems(presentCodes: Iterable<string>): MissingCrashCartItem[] {
  const present = new Set(presentCodes);
  const missing: MissingCrashCartItem[] = [];
  for (const section of CRASH_CART_SECTIONS) {
    for (const item of section.items) {
      if (!present.has(item.code)) missing.push({ code: item.code, label: item.label, section: section.title, critical: item.critical });
    }
  }
  return missing.sort((a, b) => Number(b.critical) - Number(a.critical));
}

/** The six legacy flags the audit table already stores, derived from the detailed check so older reports keep working. */
export function legacyCrashCartFlags(presentCodes: Iterable<string>) {
  const present = new Set(presentCodes);
  const all = (...codes: string[]) => codes.every((code) => present.has(code));
  return {
    cartSealIntact: all("other_seal"),
    hasPaedsAirways: all("airway_oropharyngeal", "airway_ett_cuffed"),
    hasPaedsBvm: all("breath_bvm_infant", "breath_bvm_child"),
    hasIoNeedles: all("circ_io"),
    hasPaedsDefibPads: all("circ_defib_pads"),
    hasPaedsSuction: all("airway_suction_catheters"),
  };
}

/** Plain-language statements the UTL confirms about the shift itself (people, route, handover). */
export const SHIFT_READINESS_CHECKS: Array<{ code: string; label: string }> = [
  { code: "team_known", label: "I know who is on my shift team and their emergency roles" },
  { code: "escalation_route", label: "I know the escalation route and who to call (doctor on call, ERCo)" },
  { code: "cart_location", label: "I know where the crash cart is and how to reach it fast" },
  { code: "handover", label: "I have received handover on any high-risk patients" },
  { code: "crash_cart_checked", label: "I have completed the crash-cart check below" },
];

export function isKnownShiftReadinessCheck(code: string): boolean {
  return SHIFT_READINESS_CHECKS.some((check) => check.code === code);
}
