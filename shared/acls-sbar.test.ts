import { describe, expect, it } from "vitest";
import { SBAR_ANSWER, SBAR_ORDER, buildSbarCards, evaluateSbar, postRoscEcgFinding, sbarScript } from "./acls-sbar";
import { ADULT_ACLS_SCENARIOS, adultAclsComatose, createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "./adult-acls-simulation-world";
import { getAdultAclsCaseDefinition } from "./adult-acls-case-definitions";

const run = (s: AdultAclsState, ...c: AdultAclsCommand[]) => c.reduce((a, x) => reduceAdultAclsSimulation(a, x), s);
const w = { name: "Mercy", he: "she", He: "She", his: "her" };
const ready = (id: string) => {
  const base = run(createAdultAclsSimulation(id as never, "team_leader", "standard"), ...getAdultAclsCaseDefinition(id as never).honestPath.filter((c) => c.type !== "end_rehearsal"), { type: "obtain_ecg" }, { type: "assess", target: "mental_status" });
  const coma = adultAclsComatose(base);
  const items = coma ? ["icu_transfer", "temperature_control", "glucose", "eeg", "ct_head", "seizures", "neuro_review", "pci"] : ["icu_transfer", "glucose", "pci"];
  return run(base, { type: "plan_critical_care", items: items as never });
};
const answers = () => ({ ...SBAR_ANSWER }) as Record<string, string>;

describe("SBAR handover", () => {
  it("has a card for every answer, in a mixed order", () => {
    expect([...SBAR_ORDER].sort()).toEqual(Object.keys(SBAR_ANSWER).sort());
    expect(SBAR_ORDER.slice(0, 4).map((id) => SBAR_ANSWER[id])).not.toEqual(["S", "B", "A", "R"]);
  });
  it("evaluates a perfect sort and a wrong one", () => {
    expect(evaluateSbar(answers()).correct).toBe(evaluateSbar(answers()).total);
    const bad = { ...answers(), a_vitals: "R", x_family: "S" };
    const r = evaluateSbar(bad);
    expect(r.wrong.map((x) => x.id).sort()).toEqual(["a_vitals", "x_family"]);
  });
  it("is refused before the critical care plan, and counts as a harmless attempt after it", () => {
    const early = run(createAdultAclsSimulation("pea", "team_leader", "standard"), { type: "handover_sbar", placements: answers() });
    expect(early.events.at(-1)?.type).toBe("not_done");
    const s = ready("pea");
    const wrong = run(s, { type: "handover_sbar", placements: { ...answers(), a_vitals: "R" } });
    expect(wrong.events.at(-1)?.judgement).toBe("poor_choice");
    expect(wrong.criticalFailures.length).toBe(0);
    const right = run(wrong, { type: "handover_sbar", placements: answers() });
    expect(right.events.at(-1)?.code).toBe("sbar.complete");
  });
  it("builds readable cards for every arrest case, with no leftover placeholders and no pronoun slips", () => {
    for (const id of ["vf-pulseless-vt", "pea", "asystole", "reversible-cause-arrest", "tamponade-arrest", "hyperkalaemia-arrest", "hypothermia-arrest", "pulmonary-embolism-arrest"]) {
      const s = ready(id);
      const cards = buildSbarCards(s, w, adultAclsComatose(s));
      expect(cards.length).toBe(SBAR_ORDER.length);
      for (const c of cards) { expect(c.text, id + c.id).not.toMatch(/undefined|NaN|\{|\bhe\b|\bHe\b/); }
      expect(sbarScript(cards).flatMap((g) => g.lines).some((l) => /Kisumu|serviced|ward round/.test(l))).toBe(false);
    }
  });
});

describe("post-ROSC heart step", () => {
  it("shows a cause-specific ECG and only calls the cath lab when the ECG shows ST elevation", () => {
    const vf = run(createAdultAclsSimulation("vf-pulseless-vt", "team_leader", "standard"), ...getAdultAclsCaseDefinition("vf-pulseless-vt").honestPath.filter((c) => c.type !== "end_rehearsal"));
    const withEcg = run(vf, { type: "obtain_ecg" });
    expect(withEcg.events.at(-1)?.description).toContain("ST elevation");
    expect(run(withEcg, { type: "activate_reperfusion" }).events.at(-1)?.type).toBe("reperfusion");
    const pea = run(createAdultAclsSimulation("pea", "team_leader", "standard"), ...getAdultAclsCaseDefinition("pea").honestPath.filter((c) => c.type !== "end_rehearsal"), { type: "obtain_ecg" });
    expect(run(pea, { type: "activate_reperfusion" }).events.at(-1)?.type).toBe("not_done");
    for (const sc of ADULT_ACLS_SCENARIOS) expect(postRoscEcgFinding(sc.id).length).toBeGreaterThan(5);
  });
});

describe("learner-facing wording", () => {
  it("the debrief never shows the raw command name", async () => {
    const { plainPressed } = await import("./acls-debrief");
    expect(plainPressed("interpret_capnography (reading=adequate)")).toBe("a capnography read");
    expect(plainPressed("some_new_command (x=1)")).toBe("some new command");
  });
});
