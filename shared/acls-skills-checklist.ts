/**
 * ACLS practical skills checklist for the Code Ready hands-on day. The instructor watches each learner lead or join
 * a mock code and marks each skill done or not done. Every item is critical: sign-off needs all of them.
 * Wording is Paeds Resus's own. NEEDS CLINICAL SIGN-OFF before it is used with learners.
 */
export const ACLS_SKILLS_CHECKLIST_VERSION = "1.0.0";

export type AclsSkillStation = { id: string; title: string; items: { id: string; text: string }[] };

export const ACLS_SKILLS_STATIONS: readonly AclsSkillStation[] = [
  { id: "arrest", title: "Cardiac arrest", items: [
    { id: "arrest-recognise", text: "Recognises arrest (unresponsive, no normal breathing, no pulse within 10 seconds) and starts CPR" },
    { id: "arrest-rhythm", text: "Attaches the monitor or defibrillator and correctly names the rhythm as shockable or not" },
    { id: "arrest-shock", text: "Shocks VF or pulseless VT safely, with everyone clear, and resumes compressions at once" },
    { id: "arrest-adrenaline", text: "Gives adrenaline 1 mg every 3 to 5 minutes" },
    { id: "arrest-antiarrhythmic", text: "Gives amiodarone or lidocaine for shock-resistant VF or pulseless VT" },
    { id: "arrest-cycles", text: "Checks the rhythm every 2 minutes and keeps pauses short" },
    { id: "arrest-causes", text: "Looks for reversible causes and says which ones are being treated" },
  ] },
  { id: "pulse", title: "Patient with a pulse", items: [
    { id: "pulse-stability", text: "Decides whether the patient is stable or unstable and says why" },
    { id: "pulse-brady", text: "Manages unstable bradycardia: atropine, then pacing or an infusion if it does not work" },
    { id: "pulse-tachy", text: "Manages unstable tachycardia with synchronised cardioversion" },
  ] },
  { id: "team", title: "Team and after the arrest", items: [
    { id: "team-roles", text: "Gives or takes a clear role and uses closed-loop communication" },
    { id: "team-rosc", text: "After the pulse returns: airway and breathing, blood pressure, 12-lead ECG and handover" },
  ] },
];

export const ACLS_SKILL_ITEM_IDS: readonly string[] = ACLS_SKILLS_STATIONS.flatMap((s) => s.items.map((i) => i.id));

export function evaluateAclsSkills(marks: Record<string, boolean>): { passed: boolean; missing: string[]; unknown: string[] } {
  const known = new Set(ACLS_SKILL_ITEM_IDS);
  const unknown = Object.keys(marks).filter((k) => !known.has(k));
  const missing = ACLS_SKILL_ITEM_IDS.filter((id) => marks[id] !== true);
  return { passed: missing.length === 0 && unknown.length === 0, missing, unknown };
}
