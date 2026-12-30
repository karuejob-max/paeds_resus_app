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
  pathway?: "code_ready" | "bls_only";
};

export type HomeAction =
  | { kind: "pay" }
  | { kind: "team" }
  | { kind: "step"; step: HomeStep }
  | { kind: "done" };

/** The order a learner works in. Each step waits for the feature its payment opens. */
const CODE_READY_STEP_ORDER: readonly [string, CodeReadyFeature][] = [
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

const BLS_ONLY_STEP_ORDER: readonly [string, CodeReadyFeature][] = [
  ["bls-course", "bls_coursework"],
  ["bls-sims", "bls_simulations"],
  ["hands-on", "hands_on_booking"],
  ["bls-exam", "final_exam"],
];

export function homeAction({ paidKes, features, hasTeam, steps, pathway = "code_ready" }: HomeInput): HomeAction {
  const open = new Set(features);
  if (pathway === "code_ready" && !open.has("join_cohort") && paidKes < 1_000) return { kind: "pay" };
  if (pathway === "code_ready" && !hasTeam) return { kind: "team" };
  for (const [key, feature] of pathway === "bls_only" ? BLS_ONLY_STEP_ORDER : CODE_READY_STEP_ORDER) {
    const step = steps.find((s) => s.key === key);
    if (!step || step.done) continue;
    return open.has(feature) ? { kind: "step", step } : { kind: "pay" };
  }
  // With no steps yet there is nothing to call finished.
  return steps.length ? { kind: "done" } : { kind: "pay" };
}

export type HomeStage = { label: string; done: boolean; current: boolean };

const STAGES: readonly [string, readonly string[]][] = [
  ["BLS", ["bls-course", "bls-sims"]],
  ["ACLS", ["acls-course", "prework"]],
  ["Simulations", ["acls-sims"]],
  ["Hands-on day", ["hands-on"]],
  ["ResusPass", ["bls-exam", "acls-exam"]],
];

export function homeProgress({ hasTeam, steps, pathway = "code_ready" }: Pick<HomeInput, "hasTeam" | "steps" | "pathway">): HomeStage[] {
  const done = new Map(steps.map((s) => [s.key, s.done]));
  if (pathway === "bls_only") {
    const stages = [
      { label: "BLS coursework", done: done.get("bls-course") === true },
      { label: "BLS simulations", done: done.get("bls-sims") === true },
      { label: "Hands-on and AHA BLS eCard", done: done.get("hands-on") === true && done.get("bls-exam") === true },
    ];
    const current = stages.findIndex((s) => !s.done);
    return stages.map((s, i) => ({ ...s, current: i === current }));
  }
  const stages = [{ label: "Team", done: hasTeam }, ...STAGES.map(([label, keys]) => ({ label, done: keys.every((k) => done.get(k) === true) }))];
  const current = stages.findIndex((s) => !s.done);
  return stages.map((s, i) => ({ ...s, current: i === current }));
}
