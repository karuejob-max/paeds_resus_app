/** Turns saved capstone phase attempts into "where learners struggle": per programme and phase, the steps most often missed or misordered in attempts that did not pass. */
export type CapstoneAttemptRow = { programType: string; phase: string; passed: boolean; missingCritical: string[]; misplaced: string[] };
export type CapstoneStep = { step: string; attempts: number; share: number };
export type CapstonePhaseStruggle = {
  programType: string;
  phase: string;
  attempts: number;
  failed: number;
  failRate: number;
  missedCritical: CapstoneStep[];
  misordered: CapstoneStep[];
};

function rank(counts: Map<string, number>, failed: number, top: number): CapstoneStep[] {
  return [...counts.entries()]
    .map(([step, n]) => ({ step, attempts: n, share: failed ? Math.round((n / failed) * 100) : 0 }))
    .sort((a, b) => b.attempts - a.attempts || a.step.localeCompare(b.step))
    .slice(0, top);
}

export function summariseCapstoneStruggles(rows: readonly CapstoneAttemptRow[], top = 3): CapstonePhaseStruggle[] {
  const groups = new Map<string, { programType: string; phase: string; attempts: number; failed: number; missed: Map<string, number>; order: Map<string, number> }>();
  for (const r of rows) {
    const key = `${r.programType}::${r.phase}`;
    const g = groups.get(key) ?? { programType: r.programType, phase: r.phase, attempts: 0, failed: 0, missed: new Map(), order: new Map() };
    g.attempts += 1;
    if (!r.passed) {
      g.failed += 1;
      for (const s of new Set(r.missingCritical)) g.missed.set(s, (g.missed.get(s) ?? 0) + 1);
      for (const s of new Set(r.misplaced)) g.order.set(s, (g.order.get(s) ?? 0) + 1);
    }
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({
      programType: g.programType,
      phase: g.phase,
      attempts: g.attempts,
      failed: g.failed,
      failRate: g.attempts ? Math.round((g.failed / g.attempts) * 100) : 0,
      missedCritical: rank(g.missed, g.failed, top),
      misordered: rank(g.order, g.failed, top),
    }))
    .sort((a, b) => b.failRate - a.failRate || b.failed - a.failed);
}
