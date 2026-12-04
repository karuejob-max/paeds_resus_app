/**
 * BLS practical skills checklist. The instructor watches each skill and marks it done or not done.
 * Every item is a critical skill: a learner is signed off only when every item is marked done.
 * Wording is Paeds Resus's own and follows the current resuscitation guideline numbers; it needs clinical sign-off.
 */
export const BLS_SKILLS_CHECKLIST_VERSION = "1.0.0";

export type BlsSkillItem = { id: string; text: string };
export type BlsSkillStation = { id: string; title: string; items: BlsSkillItem[] };

export const BLS_SKILLS_STATIONS: readonly BlsSkillStation[] = [
  { id: "adult-cpr-aed", title: "Adult CPR and AED", items: [
    { id: "scene-safe", text: "Checks the scene is safe" },
    { id: "check-response", text: "Checks responsiveness and breathing for no more than 10 seconds" },
    { id: "call-help", text: "Calls for help and sends for the AED" },
    { id: "hand-position", text: "Hands on the lower half of the breastbone" },
    { id: "rate-depth", text: "Compresses at 100–120 per minute, at least 5 cm deep and not more than 6 cm" },
    { id: "recoil", text: "Allows full chest recoil and keeps pauses short" },
    { id: "breaths", text: "Gives breaths that make the chest rise, 30 compressions to 2 breaths" },
    { id: "aed-use", text: "Switches the AED on, places pads, clears everyone, shocks when advised" },
    { id: "aed-resume", text: "Restarts compressions straight after the shock" },
  ] },
  { id: "child-infant-two-rescuer", title: "Child and infant CPR, two rescuers", items: [
    { id: "two-roles", text: "Changes roles cleanly and keeps compressions going" },
    { id: "two-ratio", text: "Uses 15 compressions to 2 breaths" },
    { id: "two-technique", text: "Uses the right technique for the size: one or two hands for a child, two thumbs encircling for an infant" },
    { id: "two-depth", text: "Compresses about one third of the chest depth at 100–120 per minute with full recoil" },
  ] },
  { id: "infant-one-rescuer", title: "Infant CPR, one rescuer", items: [
    { id: "one-technique", text: "Uses two fingers just below the nipple line" },
    { id: "one-depth", text: "Compresses about 4 cm at 100–120 per minute with full recoil" },
    { id: "one-ratio", text: "Gives 30 compressions to 2 gentle breaths with visible chest rise" },
    { id: "one-help", text: "Calls for help after 2 minutes of CPR if alone" },
  ] },
  { id: "adult-choking", title: "Adult and child choking", items: [
    { id: "choke-recognise", text: "Recognises severe airway blockage (cannot speak, cough or breathe)" },
    { id: "choke-thrusts", text: "Gives abdominal thrusts with correct hand position until the object comes out or the person collapses" },
    { id: "choke-collapse", text: "Starts CPR and calls for help if the person becomes unresponsive" },
  ] },
  { id: "infant-choking", title: "Infant choking", items: [
    { id: "ichoke-back", text: "Gives 5 back blows with the infant face down along the forearm, head lower than the body" },
    { id: "ichoke-chest", text: "Gives 5 chest thrusts with the infant face up, then repeats" },
    { id: "ichoke-collapse", text: "Starts CPR and calls for help if the infant becomes unresponsive" },
  ] },
];

export const BLS_SKILL_ITEM_IDS: readonly string[] = BLS_SKILLS_STATIONS.flatMap((s) => s.items.map((i) => i.id));

export type BlsSkillsResult = { passed: boolean; missing: string[]; unknown: string[] };

/** marks: item id -> true when the instructor saw it done correctly. Anything not marked true counts as not done. */
export function evaluateBlsSkills(marks: Record<string, boolean>): BlsSkillsResult {
  const known = new Set(BLS_SKILL_ITEM_IDS);
  const unknown = Object.keys(marks).filter((k) => !known.has(k));
  const missing = BLS_SKILL_ITEM_IDS.filter((id) => marks[id] !== true);
  return { passed: missing.length === 0 && unknown.length === 0, missing, unknown };
}
