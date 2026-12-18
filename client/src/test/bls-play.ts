import { fireEvent, screen } from "@testing-library/react";
import { BLS_ACTION_LABELS, BLS_SCENARIOS, reduceBlsSimulation, createBlsSimulation, type BlsAction, type BlsScenarioId } from "@shared/bls-simulation-world";

/**
 * The BLS run screen offers a few shuffled options per decision, so a test cannot click a fixed menu. This plays the given
 * correct actions, tracking the engine so it only ever clicks something the current step needs (never a tempting wrong
 * option), in whatever order the screen offers them. It fails clearly if the screen offers none.
 */
export function playBlsActions(actions: readonly string[], scenarioId: BlsScenarioId = "adult-witnessed-collapse") {
  const def = BLS_SCENARIOS.find((s) => s.id === scenarioId)!;
  let state = createBlsSimulation(scenarioId);
  const remaining = [...actions] as BlsAction[];
  let guard = 0;
  while (remaining.length) {
    if (++guard > 200) throw new Error("playBlsActions: too many rounds");
    const stage = def.stages.find((s) => s.id === state.stageId)!;
    const needed = new Set(stage.needs.filter((n) => !state.completed.includes(`${stage.id}.${n.id}`)).flatMap((n) => n.accepts));
    const idx = remaining.findIndex((a) => needed.has(a) && screen.queryByRole("button", { name: BLS_ACTION_LABELS[a] }));
    if (idx < 0) throw new Error(`playBlsActions: none of [${remaining.join(", ")}] is needed and on screen in step "${stage.id}"`);
    const [a] = remaining.splice(idx, 1);
    fireEvent.click(screen.getByRole("button", { name: BLS_ACTION_LABELS[a] }));
    state = reduceBlsSimulation(state, a);
  }
}
