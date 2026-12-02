/**
 * Presentation-only patient identity for ACLS runs. Varies name, age and sex per run so a
 * learner cannot memorise one script. It never changes physiology, cues or scoring.
 */
import type { AdultAclsScenarioId } from "./adult-acls-simulation-world";

export type AclsPatientProfile = { name: string; age: number; sex: "female" | "male"; weightKg: number; line: string };

const FEMALE = ["Amina", "Wanjiru", "Grace", "Fatuma", "Akinyi", "Njeri", "Halima", "Mercy", "Zawadi", "Esther"];
const MALE = ["Omar", "Kamau", "Otieno", "Juma", "Brian", "Mwangi", "Hassan", "Peter", "Kiprop", "Daniel"];
/** Plausible adult age bands per scenario; all are adults, none contradict the case history. */
const AGE_BANDS: Partial<Record<AdultAclsScenarioId, [number, number]>> = {
  "acs-to-vf": [50, 78],
  "tamponade-arrest": [19, 45],
  "hyperkalaemia-arrest": [35, 72],
  "hypothermia-arrest": [25, 70],
  "pulmonary-embolism-arrest": [30, 68],
};

export function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function patientProfile(seed: string, scenarioId: AdultAclsScenarioId): AclsPatientProfile {
  let h = hashSeed(`${seed}|${scenarioId}`);
  const next = (n: number) => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return h % n; };
  const sex = next(2) === 0 ? "female" : "male";
  const [lo, hi] = AGE_BANDS[scenarioId] ?? [40, 80];
  const age = lo + next(hi - lo + 1);
  const names = sex === "female" ? FEMALE : MALE;
  const weightKg = (sex === "female" ? 52 : 64) + next(28);
  return { name: names[next(names.length)], age, sex, weightKg, line: `${age}-year-old ${sex === "female" ? "woman" : "man"}, about ${weightKg} kg` };
}
