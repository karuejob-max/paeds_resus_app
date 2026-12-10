/** Where learners get stuck: turns saved run logs into a ranked list per scenario. Presentation only; scoring stays in the engine. */
export type StuckAttempt = { scenarioId: string; passed: boolean; eventLog: unknown };
export type StuckPoint = { text: string; runs: number; share: number; kind: "blocked" | "poor_choice" | "critical" };
export type ScenarioStuck = { scenarioId: string; failedRuns: number; points: StuckPoint[] };

const clean = (t: string) => t.replace(/\d+(\.\d+)?/g, "#").replace(/\s+/g, " ").trim().slice(0, 140);

export function summariseStuckPoints(attempts: readonly StuckAttempt[], perScenario = 5): ScenarioStuck[] {
  const by = new Map<string, { failed: number; counts: Map<string, { kind: StuckPoint["kind"]; text: string; runs: number }> }>();
  for (const a of attempts) {
    if (a.passed || !Array.isArray(a.eventLog)) continue;
    const g = by.get(a.scenarioId) ?? { failed: 0, counts: new Map() };
    g.failed += 1;
    const seen = new Set<string>();
    for (const e of a.eventLog as Array<Record<string, unknown>>) {
      // Adult ACLS logs a description and a judgement; the PALS, BLS and NRP step rooms log a text, a type and the action tried.
      const raw = typeof e.description === "string" ? e.description : typeof e.text === "string" ? e.text : "";
      const doing = typeof e.action === "string" ? `${e.action.replace(/_/g, " ")}: ` : "";
      const text = raw ? doing + clean(raw) : "";
      if (!text) continue;
      const kind = e.judgement === "critical" || e.type === "critical" ? "critical" : e.judgement === "poor_choice" || e.type === "poor" ? "poor_choice" : e.type === "not_done" ? "blocked" : null;
      if (!kind) continue;
      const key = `${kind}:${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const c = g.counts.get(key) ?? { kind, text, runs: 0 };
      c.runs += 1;
      g.counts.set(key, c);
    }
    by.set(a.scenarioId, g);
  }
  return [...by.entries()].map(([scenarioId, g]) => ({
    scenarioId, failedRuns: g.failed,
    points: [...g.counts.values()].sort((x, y) => y.runs - x.runs).slice(0, perScenario).map((c) => ({ text: c.text, kind: c.kind, runs: c.runs, share: Math.round((c.runs / g.failed) * 100) })),
  })).sort((a, b) => b.failedRuns - a.failedRuns);
}
