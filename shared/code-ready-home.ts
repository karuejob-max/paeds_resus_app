/**
 * The signed-in Code Ready home: one next action, and a progress line from the team to the ResusPass.
 * Pure rules. A step that payment has not opened yet asks for payment first.
 */
import type { CodeReadyFeature } from "./code-ready-pricing";

export type HomeStep = { key: string; label: string; done: boolean; href: string };

export type HomeInput = {
  paidKes: number;
  features: readonly CodeReadyFeature[];
  hasTeam: boolean;
  steps: readonly HomeStep[];
};

export type HomeAction =
  | { kind: "pay" }
  | { kind: "team" }
  | { kind: "step"; step: HomeStep }
  | { kind: "done" };

/** The order a learner works in. Each step waits for the feature its payment opens. */
const STEP_ORDER: readonly [string, CodeReadyFeature][] = [
  ["bls-course", "bls_coursework"],
  ["bls-sims", "bls_simulations"],
  ["acls-course", "acls_coursework"],
  ["prework", "acls_prework"],
  ["acls-sims", "acls_team_simulations"],
  // Booking also waits for the team, so "paid for" is read from the same step's final exam.
  ["hands-on", "final_exam"],
  ["bls-exam", "final_exam"],
  ["acls-exam", "final_exam"],
];

export function homeAction({ paidKes, features, hasTeam, steps }: HomeInput): HomeAction {
  const open = new Set(features);
  if (!open.has("join_cohort") && paidKes < 1_000) return { kind: "pay" };
  for (const [key, feature] of STEP_ORDER) {
    const step = steps.find((s) => s.key === key);
    if (!step || step.done) continue;
    return open.has(feature) ? { kind: "step", step } : { kind: "pay" };
  }
  // With no steps yet there is nothing to call finished. A team is encouraged and never required, so it is
  // offered once everything else is done and never stands in front of a step.
  if (!steps.length) return { kind: "pay" };
  return hasTeam ? { kind: "done" } : { kind: "team" };
}

export type HomeStage = { label: string; done: boolean; current: boolean };

const STAGES: readonly [string, readonly string[]][] = [
  ["BLS", ["bls-course", "bls-sims"]],
  ["ACLS", ["acls-course", "prework"]],
  ["Simulations", ["acls-sims"]],
  ["Hands-on day", ["hands-on"]],
  ["ResusPass", ["bls-exam", "acls-exam"]],
];

export function homeProgress({ hasTeam, steps }: Pick<HomeInput, "hasTeam" | "steps">): HomeStage[] {
  const done = new Map(steps.map((s) => [s.key, s.done]));
  const stages = [{ label: "Team", done: hasTeam }, ...STAGES.map(([label, keys]) => ({ label, done: keys.every((k) => done.get(k) === true) }))];
  const current = stages.findIndex((s) => !s.done);
  return stages.map((s, i) => ({ ...s, current: i === current }));
}
