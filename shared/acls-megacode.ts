import { CAPSTONE_PASS_PERCENT } from "./capstone-passmark";

/**
 * The ACLS megacode: three different patients back to back, played in Standard mode (no coaching), with the case
 * names hidden until the end. It is the closest thing the simulator has to the unscripted test-day megacode.
 * Each patient is a normal saved run; this file only decides the sequence and the combined verdict.
 */
export const MEGACODE_VERSION = "1.0.0";

/** One patient with a pulse and a rhythm problem, one arrest, one arrest where a cause decides the outcome. */
const POOLS = [
  ["unstable-bradycardia", "high-grade-av-block", "pacing-failure", "torsades-unstable", "opioid-overdose", "unstable-tachycardia", "refractory-svt", "stable-wide-complex-tachycardia"],
  ["vf-pulseless-vt", "pea", "asystole", "acs-to-vf"],
  ["reversible-cause-arrest", "tamponade-arrest", "hyperkalaemia-arrest", "hypothermia-arrest", "pulmonary-embolism-arrest"],
] as const;

/** Small seeded generator so a run can be reproduced from its seed. */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

export function buildMegacode(seed: number): string[] {
  const next = rng(seed);
  const order = next() < 0.5 ? [0, 1, 2] : [1, 0, 2];
  return order.map((p) => POOLS[p][Math.floor(next() * POOLS[p].length)]);
}

export type MegacodeResult = { scenarioId: string; score: number; criticalFailures: number };
export type MegacodeVerdict = { passed: boolean; average: number; reasons: string[] };

/** Pass: every patient at the capstone pass mark (so the average is too), and no critical failure in any patient. */
export function megacodeVerdict(results: readonly MegacodeResult[], expected = 3): MegacodeVerdict {
  const average = results.length ? Math.round(results.reduce((a, r) => a + r.score, 0) / results.length) : 0;
  const reasons: string[] = [];
  if (results.length < expected) reasons.push(`Only ${results.length} of ${expected} patients finished.`);
  const crit = results.filter((r) => r.criticalFailures > 0).length;
  if (crit) reasons.push(`${crit} patient${crit === 1 ? "" : "s"} had a critical error.`);
  const low = results.filter((r) => r.score < CAPSTONE_PASS_PERCENT).length;
  if (low) reasons.push(`${low} patient${low === 1 ? " was" : "s were"} below the ${CAPSTONE_PASS_PERCENT}% pass mark. Every patient has to reach it.`);
  return { passed: reasons.length === 0, average, reasons };
}
