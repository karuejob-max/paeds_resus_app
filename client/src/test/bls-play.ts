import { fireEvent, screen } from "@testing-library/react";
import { createBlsSimulation, getBlsScenario, reduceBlsSimulation, type BlsAction, type BlsScenarioId } from "@shared/bls-simulation-world";
import { blsCorrectPlan, blsStepText } from "@shared/bls-decision";

/**
 * The BLS run screen offers a few shuffled PLANS per decision, so a test cannot click a fixed menu. This plays the fully-right
 * plan of each round (found on screen by its steps, in whatever position it was shuffled to), tracking the engine so it always
 * knows what the current step needs. `rounds` limits how many plans to play; the default plays the whole situation.
 * `prior` is what was already played on screen (so a second call carries on); it returns every action so far.
 * `variant` must be the patient the screen was given ("base" unless the test chose another).
 */
export function playBlsRounds(rounds: number | "all" = "all", scenarioId: BlsScenarioId = "adult-witnessed-collapse", variant = "base", prior: BlsAction[] = []): BlsAction[] {
  const def = getBlsScenario(scenarioId, variant);
  let state = createBlsSimulation(scenarioId, variant);
  for (const a of prior) state = reduceBlsSimulation(state, a);
  const all: BlsAction[] = [...prior];
  for (let played = 0; !state.finished && (rounds === "all" || played < rounds); played++) {
    if (played > 40) throw new Error("playBlsRounds: too many rounds");
    const correct = blsCorrectPlan(def, state);
    const steps = correct.map((a) => blsStepText(def, a)).join("|");
    const button = screen.queryAllByTestId("bls-plan").find((b) => Array.from(b.querySelectorAll("li")).map((li) => li.textContent).join("|") === steps);
    if (!button) throw new Error(`playBlsRounds: the right plan [${steps}] is not on screen in step "${state.stageId}"`);
    fireEvent.click(button);
    for (const a of correct) { state = reduceBlsSimulation(state, a); all.push(a); }
  }
  return all;
}

/** Every plan currently on screen, as the list of its steps. */
export const plansOnScreen = (): string[][] => screen.queryAllByTestId("bls-plan").map((b) => Array.from(b.querySelectorAll("li")).map((li) => li.textContent ?? ""));
