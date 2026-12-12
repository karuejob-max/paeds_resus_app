import { ADULT_ACLS_SCENARIOS, type AdultAclsScenarioId } from "./adult-acls-simulation-world";

/** One saved ACLS rehearsal, as the hub sees it (guided practice and qualifying runs alike). */
export type AclsRun = {
  scenarioId: string;
  mode: "guided" | "standard";
  score: number;
  criticalFailures: number;
  createdAt: Date | string;
};

export type AclsZone = { id: "rhythm" | "arrest" | "beyond" | "special"; title: string; tagline: string; scenarioIds: readonly AdultAclsScenarioId[] };

/** The journey, in the order a learner should meet it. Every scenario here exists in the engine. */
export const ACLS_ZONES: readonly AclsZone[] = [
  { id: "rhythm", title: "Rhythm Room", tagline: "Read the monitor. Decide fast: shock, sync, pace or drug.", scenarioIds: ["stable-narrow-tachycardia", "unstable-bradycardia", "high-grade-av-block", "bradycardia-no-pacer", "pacing-failure", "torsades-unstable", "unstable-tachycardia", "stable-wide-complex-tachycardia", "refractory-svt"] },
  { id: "arrest", title: "Arrest Room", tagline: "No pulse. Run the code: CPR, shocks, drugs, reversible causes.", scenarioIds: ["vf-pulseless-vt", "pea", "asystole", "reversible-cause-arrest"] },
  { id: "special", title: "Special Circumstances", tagline: "The cause is the key. Find it, treat it, and keep the CPR going.", scenarioIds: ["tamponade-arrest", "hyperkalaemia-arrest", "hypothermia-arrest", "pulmonary-embolism-arrest"] },
  { id: "beyond", title: "Beyond the Arrest", tagline: "Pulse is back. Now keep the patient alive.", scenarioIds: ["rosc-post-arrest", "acs-to-vf", "hypoxia-to-arrest", "opioid-overdose"] },
];

export const ACLS_LEVELS: ReadonlyArray<{ level: number; title: string; xp: number }> = [
  { level: 1, title: "Observer", xp: 0 },
  { level: 2, title: "Responder", xp: 100 },
  { level: 3, title: "Code Team Member", xp: 250 },
  { level: 4, title: "Rhythm Reader", xp: 450 },
  { level: 5, title: "Shock Decider", xp: 700 },
  { level: 6, title: "Team Leader", xp: 1000 },
  { level: 7, title: "Code Captain", xp: 1400 },
  { level: 8, title: "ACLS Master", xp: 1900 },
];

export const PASS_SCORE = 70;

export function starsFor(best: number, cleanPass: boolean): 0 | 1 | 2 | 3 {
  if (best >= 95 && cleanPass) return 3;
  if (best >= 85) return 2;
  if (best >= PASS_SCORE) return 1;
  return 0;
}

/** XP is generous for trying and for qualifying runs, so people come back, but a pass is what moves Phase 2. */
export function xpForRun(run: AclsRun, isFirstClear: boolean): number {
  const weight = run.mode === "standard" ? 1 : 0.4;
  const base = Math.max(10, Math.round(run.score * weight));
  const clear = isFirstClear && run.score >= PASS_SCORE ? 50 : 0;
  const clean = run.score >= 90 && run.criticalFailures === 0 ? 25 : 0;
  return base + clear + clean;
}

export function levelFor(xp: number) {
  let current = ACLS_LEVELS[0];
  for (const l of ACLS_LEVELS) if (xp >= l.xp) current = l;
  const next = ACLS_LEVELS.find((l) => l.xp > xp) ?? null;
  const span = next ? next.xp - current.xp : 1;
  return { ...current, next, progress: next ? Math.min(1, (xp - current.xp) / span) : 1, xpToNext: next ? next.xp - xp : 0 };
}

const EAT_MS = 3 * 3600_000;
const eatDay = (d: Date | string) => new Date(new Date(d).getTime() + EAT_MS).toISOString().slice(0, 10);
const prevDay = (day: string) => new Date(new Date(day + "T00:00:00Z").getTime() - 86_400_000).toISOString().slice(0, 10);

/** Consecutive days with a run, ending today or yesterday (a streak is only lost after a fully missed day). */
export function streakFor(runs: readonly AclsRun[], now: Date = new Date()) {
  const days = new Set(runs.map((r) => eatDay(r.createdAt)));
  const today = eatDay(now);
  let cursor = days.has(today) ? today : prevDay(today);
  let count = 0;
  while (days.has(cursor)) { count++; cursor = prevDay(cursor); }
  return { days: count, doneToday: days.has(today), atRisk: count > 0 && !days.has(today) };
}

export type ScenarioStat = { scenarioId: AdultAclsScenarioId; attempts: number; best: number; lastScore: number | null; passed: boolean; stars: 0 | 1 | 2 | 3; qualifyingPassed: boolean };

export function scenarioStats(runs: readonly AclsRun[]): Map<string, ScenarioStat> {
  const out = new Map<string, ScenarioStat>();
  const ordered = [...runs].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  for (const s of ADULT_ACLS_SCENARIOS) out.set(s.id, { scenarioId: s.id as AdultAclsScenarioId, attempts: 0, best: 0, lastScore: null, passed: false, stars: 0, qualifyingPassed: false });
  const cleanBest = new Map<string, boolean>();
  for (const r of ordered) {
    const s = out.get(r.scenarioId); if (!s) continue;
    s.attempts++; s.lastScore = r.score;
    if (r.score >= s.best) { s.best = r.score; cleanBest.set(r.scenarioId, r.criticalFailures === 0); }
    if (r.score >= PASS_SCORE) s.passed = true;
    if (r.mode === "standard" && r.score >= PASS_SCORE && r.criticalFailures === 0) s.qualifyingPassed = true;
  }
  for (const s of out.values()) s.stars = starsFor(s.best, cleanBest.get(s.scenarioId) ?? false);
  return out;
}

export function totalXp(runs: readonly AclsRun[]): number {
  const ordered = [...runs].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  const cleared = new Set<string>();
  let xp = 0;
  for (const r of ordered) {
    const first = r.score >= PASS_SCORE && !cleared.has(r.scenarioId);
    xp += xpForRun(r, first);
    if (r.score >= PASS_SCORE) cleared.add(r.scenarioId);
  }
  return xp;
}

export type Badge = { id: string; title: string; description: string; earned: boolean };

export function badgesFor(runs: readonly AclsRun[], stats: Map<string, ScenarioStat>, streakDays: number): Badge[] {
  const passedAll = ACLS_ZONES.flatMap((z) => z.scenarioIds).every((id) => stats.get(id)?.passed);
  const zoneDone = (id: AclsZone["id"]) => ACLS_ZONES.find((z) => z.id === id)!.scenarioIds.every((s) => stats.get(s)?.passed);
  const cleanRuns = runs.filter((r) => r.score >= 80 && r.criticalFailures === 0).length;
  const comeback = [...stats.values()].some((s) => s.attempts >= 2 && s.passed && runs.some((r) => r.scenarioId === s.scenarioId && r.score < PASS_SCORE));
  return [
    { id: "first-run", title: "First code", description: "Finish your first simulation.", earned: runs.length >= 1 },
    { id: "first-pass", title: "First clear", description: "Score 70 or more.", earned: runs.some((r) => r.score >= PASS_SCORE) },
    { id: "shock-savvy", title: "Shock savvy", description: "Pass VF / pulseless VT with 80 or more.", earned: runs.some((r) => r.scenarioId === "vf-pulseless-vt" && r.score >= 80) },
    { id: "safe-hands", title: "Safe hands", description: "Three runs of 80+ with no critical errors.", earned: cleanRuns >= 3 },
    { id: "comeback", title: "Comeback", description: "Fail a scenario, then pass it.", earned: comeback },
    { id: "streak-3", title: "On a roll", description: "Train 3 days in a row.", earned: streakDays >= 3 },
    { id: "streak-7", title: "Unstoppable", description: "Train 7 days in a row.", earned: streakDays >= 7 },
    { id: "rhythm-room", title: "Rhythm Room cleared", description: "Pass every Rhythm Room scenario.", earned: zoneDone("rhythm") },
    { id: "arrest-room", title: "Arrest Room cleared", description: "Pass every Arrest Room scenario.", earned: zoneDone("arrest") },
    { id: "special-circumstances", title: "Cause finder", description: "Pass every Special Circumstances scenario.", earned: zoneDone("special") },
    { id: "perfect", title: "Perfect code", description: "Score 100 with no critical errors.", earned: runs.some((r) => r.score >= 100 && r.criticalFailures === 0) },
    { id: "full-code", title: "Full code", description: "Pass every scenario.", earned: passedAll },
  ];
}

/** What to do next, in plain words. Qualifying (counts-toward-Phase-2) work comes first. */
export function nextBestRun(stats: Map<string, ScenarioStat>, phase2: { requirements: Array<{ id: string; label: string; complete: boolean; scenarioIds?: readonly string[]; trackIds?: readonly string[] }> } | null): { scenarioId: AdultAclsScenarioId; reason: string; qualifying: boolean } {
  // Role drills and the megacode are not single scenarios; the Team roles panel and the Megacode card handle them.
  const unmet = phase2?.requirements.find((r) => !r.complete && !r.trackIds?.includes("acls_role_drill") && !r.trackIds?.includes("acls_megacode"));
  const pool: AdultAclsScenarioId[] = unmet?.scenarioIds?.length ? (unmet.scenarioIds as AdultAclsScenarioId[]) : ACLS_ZONES.flatMap((z) => z.scenarioIds);
  const candidates = pool.filter((id) => stats.has(id));
  const notQualified = candidates.filter((id) => !stats.get(id)!.qualifyingPassed);
  const untried = notQualified.find((id) => stats.get(id)!.attempts === 0);
  if (unmet) {
    const pick = untried ?? [...notQualified].sort((a, b) => stats.get(a)!.best - stats.get(b)!.best)[0] ?? candidates[0];
    return { scenarioId: pick, reason: `Counts toward Phase 2: ${unmet.label}`, qualifying: true };
  }
  const weakest = [...stats.values()].sort((a, b) => (a.attempts === 0 ? -1 : 0) - (b.attempts === 0 ? -1 : 0) || a.best - b.best)[0];
  return { scenarioId: weakest.scenarioId, reason: weakest.attempts === 0 ? "A scenario you have not tried yet" : "Your weakest scenario: beat your best", qualifying: false };
}

/** A scenario of the day: the same for everyone, so people talk about it. */
/** Nairobi calendar day, so "done today" agrees with the daily code and streaks wherever the browser is. */
export const eatDayKey = (d: Date | string): string => new Date(new Date(d).getTime() + EAT_MS).toISOString().slice(0, 10);

export function dailyCode(now: Date = new Date()): AdultAclsScenarioId {
  const ids = ACLS_ZONES.flatMap((z) => z.scenarioIds);
  const dayNumber = Math.floor((now.getTime() + EAT_MS) / 86_400_000);
  return ids[dayNumber % ids.length];
}

export const REFRESH_AFTER_DAYS = 21;

/** Scenarios the learner has cleared but not touched for a while. Skills fade; a short refresh keeps them sharp. */
export function refreshDue(runs: readonly AclsRun[], now: Date = new Date()): string[] {
  const last = new Map<string, number>(); const cleared = new Set<string>();
  for (const r of runs) { const t = +new Date(r.createdAt); if (t > (last.get(r.scenarioId) ?? 0)) last.set(r.scenarioId, t); if (r.score >= PASS_SCORE) cleared.add(r.scenarioId); }
  return [...cleared].filter((id) => now.getTime() - (last.get(id) ?? 0) >= REFRESH_AFTER_DAYS * 86_400_000);
}
