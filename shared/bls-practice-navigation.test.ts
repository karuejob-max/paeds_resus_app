import { describe, expect, it } from "vitest";
import { BLS_WORLD_VERSION, reduceBlsSimulation, createBlsSimulation, type BlsAction } from "./bls-simulation-world";
import { blsResumeKey, isBlsSituationCleared, nextBlsSituation, parseBlsResume, serializeBlsResume, type BlsBestMap, type BlsGroupStatus } from "./bls-practice-navigation";
import { getPhase2Requirements } from "./phase2-automation";

const groups = (complete: string[] = []): BlsGroupStatus[] => getPhase2Requirements("bls").map((r) => ({ id: r.id, label: r.label, scenarioIds: r.scenarioIds, complete: complete.includes(r.id) }));
const cleared = (n = 80) => ({ attempts: 1, bestScore: n, cleared: true });

describe("nextBlsSituation", () => {
  it("starts with the first situation of the first group when nothing is done", () => {
    expect(nextBlsSituation(groups(), {})).toMatchObject({ scenarioId: "adult-witnessed-collapse", reason: "Counts toward Phase 2: Adult cardiac arrest with an AED" });
  });

  it("skips cleared situations and complete groups, and prefers untried over retried", () => {
    const best: BlsBestMap = { "adult-witnessed-collapse": cleared(), "child-two-rescuer-arrest": { attempts: 3, bestScore: 40, cleared: false } };
    // Child/infant group is still open: the untried infant situation comes before retrying the weaker child one.
    expect(nextBlsSituation(groups(["adult-arrest-aed"]), best)?.scenarioId).toBe("infant-lone-rescuer-arrest");
  });

  it("retries the weakest situation once everything open has been tried", () => {
    const best: BlsBestMap = {
      "child-two-rescuer-arrest": { attempts: 2, bestScore: 60, cleared: false },
      "infant-lone-rescuer-arrest": { attempts: 1, bestScore: 30, cleared: false },
    };
    expect(nextBlsSituation([{ id: "g", label: "Child and infant cardiac arrest", complete: false, scenarioIds: ["child-two-rescuer-arrest", "infant-lone-rescuer-arrest"] }], best)?.scenarioId).toBe("infant-lone-rescuer-arrest");
  });

  it("does not offer the situation just played while another is open, and falls back to it when it is the only one", () => {
    expect(nextBlsSituation(groups(), {}, "adult-witnessed-collapse")?.scenarioId).toBe("child-two-rescuer-arrest");
    const only: BlsGroupStatus[] = [{ id: "g", label: "Choking", complete: false, scenarioIds: ["adult-choking"] }];
    expect(nextBlsSituation(only, {}, "adult-choking")?.scenarioId).toBe("adult-choking");
  });

  it("does not offer a third special situation once the group needs only two", () => {
    const best: BlsBestMap = { "pregnant-woman-arrest": cleared(), "opioid-overdose": cleared() };
    // The special-situations group is complete (any two of three), so the untried third one is never offered.
    expect(nextBlsSituation(groups(["adult-arrest-aed", "child-infant-arrest", "choking", "special-situations"]), best)).toBeNull();
  });

  it("returns null when every group is cleared", () => {
    expect(nextBlsSituation(groups(groups().map((g) => g.id)), {})).toBeNull();
  });
});

describe("isBlsSituationCleared", () => {
  it("trusts the server flag, so a 90% run with a harmful action is not cleared", () => {
    expect(isBlsSituationCleared({ x: { attempts: 1, bestScore: 90, cleared: false } }, "x")).toBe(false);
    expect(isBlsSituationCleared({ x: { attempts: 1, bestScore: 70, cleared: true } }, "x")).toBe(true);
  });
  it("falls back to the pass mark when the flag is absent, and is false when untried", () => {
    expect(isBlsSituationCleared({ x: { attempts: 1, bestScore: 69 } }, "x")).toBe(false);
    expect(isBlsSituationCleared({ x: { attempts: 1, bestScore: 70 } }, "x")).toBe(true);
    expect(isBlsSituationCleared({}, "x")).toBe(false);
  });
});

describe("resume storage", () => {
  const midRun: BlsAction[] = ["scene_safety", "check_responsive"];

  it("round-trips an unfinished run", () => {
    expect(parseBlsResume(serializeBlsResume("adult-witnessed-collapse", midRun))).toEqual({ scenarioId: "adult-witnessed-collapse", actions: midRun, variant: "base" });
  });

  it("keeps which patient it was, and a place saved before twists existed resumes as the original", () => {
    expect(parseBlsResume(serializeBlsResume("adult-witnessed-collapse", midRun, "no-shock"))).toEqual({ scenarioId: "adult-witnessed-collapse", actions: midRun, variant: "no-shock" });
    // Exactly what the page wrote before twists existed.
    const legacy = JSON.stringify({ v: BLS_WORLD_VERSION, scenarioId: "adult-witnessed-collapse", actions: midRun });
    expect(legacy).not.toContain("variant");
    expect(parseBlsResume(legacy)).toEqual({ scenarioId: "adult-witnessed-collapse", actions: midRun, variant: "base" });
  });

  it("drops a place whose patient no longer exists rather than resuming a broken situation", () => {
    expect(parseBlsResume(JSON.stringify({ v: BLS_WORLD_VERSION, scenarioId: "adult-witnessed-collapse", actions: midRun, variant: "gone" }))).toBeNull();
    expect(parseBlsResume(JSON.stringify({ v: BLS_WORLD_VERSION, scenarioId: "adult-witnessed-collapse", actions: midRun, variant: 5 }))).toBeNull();
    // A twist of a different situation is not a twist of this one.
    expect(parseBlsResume(JSON.stringify({ v: BLS_WORLD_VERSION, scenarioId: "adult-witnessed-collapse", actions: midRun, variant: "mild" }))).toBeNull();
  });

  it("drops empty, malformed, stale-version, unknown-situation and unknown-action data", () => {
    expect(parseBlsResume(null)).toBeNull();
    expect(parseBlsResume("not json")).toBeNull();
    expect(parseBlsResume(serializeBlsResume("adult-witnessed-collapse", []))).toBeNull();
    expect(parseBlsResume(JSON.stringify({ v: "0.0.1", scenarioId: "adult-witnessed-collapse", actions: midRun }))).toBeNull();
    expect(parseBlsResume(JSON.stringify({ v: BLS_WORLD_VERSION, scenarioId: "nope", actions: midRun }))).toBeNull();
    expect(parseBlsResume(JSON.stringify({ v: BLS_WORLD_VERSION, scenarioId: "adult-witnessed-collapse", actions: ["scene_safety", "fly_away"] }))).toBeNull();
  });

  it("does not resume a run that has already finished", () => {
    const full: BlsAction[] = ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "comp_adult", "ratio_30_2", "attach_aed", "aed_analyse", "deliver_shock", "resume_cpr", "hand_over_ems"];
    let s = createBlsSimulation("adult-witnessed-collapse");
    for (const a of full) s = reduceBlsSimulation(s, a);
    expect(s.finished).toBe(true);
    expect(parseBlsResume(serializeBlsResume("adult-witnessed-collapse", full))).toBeNull();
  });

  it("keeps each enrolment's place separate", () => {
    expect(blsResumeKey(7)).not.toBe(blsResumeKey(8));
    expect(blsResumeKey(null)).not.toBe(blsResumeKey(7));
  });
});
