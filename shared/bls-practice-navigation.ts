import { BASE_VARIANT, BLS_ACTION_LABELS, BLS_PASS_MARK, BLS_SCENARIOS, BLS_WORLD_VERSION, isBlsVariant, replayBlsRun, type BlsAction, type BlsScenarioId } from "./bls-simulation-world";

/** Per-situation progress as returned by blsPractice.myProgress. `cleared` = 70+ with no harmful action (counts for Phase 2). */
export type BlsBestMap = Record<string, { attempts: number; bestScore: number; cleared?: boolean }>;

export type BlsGroupStatus = { id: string; label: string; complete: boolean; scenarioIds?: readonly string[] };

export type NextBlsSituation = { scenarioId: BlsScenarioId; groupLabel: string; reason: string };

export function isBlsSituationCleared(best: BlsBestMap, scenarioId: string): boolean {
  const b = best[scenarioId];
  if (!b) return false;
  return b.cleared ?? b.bestScore >= BLS_PASS_MARK;
}

/**
 * The situation to do next, in the same spirit as the ACLS hub's "Next for Phase 2": work that still counts comes first,
 * untried before retried, weakest retry first. `after` is the situation just played, skipped while any other candidate remains.
 * Returns null when every group is cleared.
 */
export function nextBlsSituation(groups: readonly BlsGroupStatus[], best: BlsBestMap, after?: string | null): NextBlsSituation | null {
  const known = new Set<string>(BLS_SCENARIOS.map((s) => s.id));
  const candidates: Array<{ id: BlsScenarioId; groupLabel: string }> = [];
  for (const g of groups) {
    if (g.complete) continue;
    for (const id of g.scenarioIds ?? []) {
      if (known.has(id) && !isBlsSituationCleared(best, id)) candidates.push({ id: id as BlsScenarioId, groupLabel: g.label });
    }
  }
  const pool = candidates.some((c) => c.id !== after) ? candidates.filter((c) => c.id !== after) : candidates;
  if (!pool.length) return null;
  const untried = pool.find((c) => !best[c.id]?.attempts);
  const pick = untried ?? [...pool].sort((a, b) => (best[a.id]?.bestScore ?? 0) - (best[b.id]?.bestScore ?? 0))[0];
  return { scenarioId: pick.id, groupLabel: pick.groupLabel, reason: `Counts toward Phase 2: ${pick.groupLabel}` };
}

/** `variant` is which patient the learner was given. A place saved before twists existed has none, and resumes as the original. */
export type BlsResume = { scenarioId: BlsScenarioId; actions: (BlsAction | "wait")[]; variant: string };

export const blsResumeKey = (enrollmentId: number | null) => `bls-practice-resume:${enrollmentId ?? "none"}`;

export function serializeBlsResume(scenarioId: BlsScenarioId, actions: readonly (BlsAction | "wait")[], variant: string = BASE_VARIANT): string {
  return JSON.stringify(variant === BASE_VARIANT ? { v: BLS_WORLD_VERSION, scenarioId, actions } : { v: BLS_WORLD_VERSION, scenarioId, actions, variant });
}

/**
 * Read a stored unfinished run. Anything stale or odd (other world version, unknown situation or action, already finished,
 * no actions yet) is dropped rather than resumed, so a learner is never put into a broken situation.
 */
export function parseBlsResume(raw: string | null | undefined): BlsResume | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { v?: unknown; scenarioId?: unknown; actions?: unknown; variant?: unknown };
    if (data.v !== BLS_WORLD_VERSION || typeof data.scenarioId !== "string" || !Array.isArray(data.actions) || data.actions.length === 0) return null;
    if (!BLS_SCENARIOS.some((s) => s.id === data.scenarioId)) return null;
    if (!data.actions.every((a) => a === "wait" || (typeof a === "string" && a in BLS_ACTION_LABELS))) return null;
    const scenarioId = data.scenarioId as BlsScenarioId;
    const actions = data.actions as (BlsAction | "wait")[];
    const variant = data.variant === undefined ? BASE_VARIANT : data.variant;
    if (typeof variant !== "string" || !isBlsVariant(scenarioId, variant)) return null;
    if (replayBlsRun(scenarioId, actions, variant).finished) return null;
    return { scenarioId, actions, variant };
  } catch {
    return null;
  }
}
