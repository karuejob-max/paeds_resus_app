import type { BlsAction, BlsFinding, BlsRequirement, BlsScenarioDef, BlsScenarioId, BlsStage } from "./bls-simulation-world";

/**
 * Twists on the BLS situations. Each one is the SAME emergency with a patient who shows something different, so the right next
 * move is different and the learner has to read the patient instead of following a set order.
 *
 * Everything here is CLINICAL CONTENT awaiting sign-off from the clinical owner (BLS_CLINICAL_STATUS is "clinical_review").
 * `summary` is the plain statement of what changes clinically, used for that review. `debrief` is what the learner is told
 * afterwards about the patient they had.
 *
 * The original scripts are never altered here: "base" is the script exactly as before, so every earlier recorded run replays
 * the same. This file only ADDS twists and the (display-only) findings the patient panel shows.
 *
 * Type-only imports from the engine on purpose: the engine imports this file, and a runtime import back would be a cycle.
 */
export type BlsVariant = { id: string; summary: string; debrief: string; build: (base: BlsScenarioDef) => BlsScenarioDef };

const R = (id: string, label: string, accepts: readonly BlsAction[], response: string, shows?: readonly BlsFinding[]): BlsRequirement => ({ id, label, accepts, response, ...(shows ? { shows } : {}) });
const stageOf = (def: BlsScenarioDef, id: string): BlsStage => def.stages.find((s) => s.id === id)!;
const patchStage = (def: BlsScenarioDef, id: string, p: Partial<BlsStage>): BlsScenarioDef => ({ ...def, stages: def.stages.map((s) => (s.id === id ? { ...s, ...p } : s)) });
const pick = (def: BlsScenarioDef, ...ids: string[]): BlsStage[] => ids.map((id) => stageOf(def, id));
/** The last step is always the handover; only what the learner says changes with the patient. */
const withHandover = (def: BlsScenarioDef, response: string, intro?: string): BlsStage => {
  const h = stageOf(def, "handover");
  return { ...h, intro: intro ?? h.intro, needs: h.needs.map((r) => ({ ...r, response })) };
};
const same = (actions: readonly BlsAction[], text: string): Partial<Record<BlsAction, string>> => Object.fromEntries(actions.map((a) => [a, text])) as Partial<Record<BlsAction, string>>;

// ---- What the patient panel shows for the original scripts (display only: nothing here changes a score) ----

const NONE_RESPONSE: BlsFinding = { key: "response", label: "Response", value: "None: eyes closed, not moving", tone: "alert" };
const ARREST_BREATHING: BlsFinding = { key: "breathing", label: "Breathing", value: "No normal breathing, only an occasional gasp", tone: "alert" };
const noPulse = (where: string): BlsFinding => ({ key: "pulse", label: "Pulse", value: `None felt at the ${where} in 8 seconds`, tone: "alert", decides: true });
const AED_SHOCK: BlsFinding = { key: "aed", label: "AED", value: "SHOCK ADVISED", tone: "alert", decides: true };
const AED_NO_SHOCK: BlsFinding = { key: "aed", label: "AED", value: "NO SHOCK ADVISED. Continue CPR.", tone: "alert", decides: true };

const BASE_FINDINGS: Readonly<Record<string, Readonly<Record<string, readonly BlsFinding[]>>>> = {
  "adult-witnessed-collapse": { "response.resp": [NONE_RESPONSE], "check.bp": [ARREST_BREATHING, noPulse("neck")], "aed.analyse": [AED_SHOCK] },
  "child-two-rescuer-arrest": { "response.resp": [NONE_RESPONSE], "check.bp": [{ ...ARREST_BREATHING, value: "No normal breathing" }, noPulse("neck")], "aed.analyse": [AED_SHOCK] },
  "infant-lone-rescuer-arrest": { "response.resp": [NONE_RESPONSE], "check.bp": [{ ...ARREST_BREATHING, value: "No normal breathing" }, noPulse("arm (brachial)")], "aed.analyse": [AED_SHOCK] },
  "pregnant-woman-arrest": { "response.resp": [NONE_RESPONSE], "check.bp": [{ ...ARREST_BREATHING, value: "No normal breathing" }, noPulse("neck")], "aed.analyse": [AED_SHOCK] },
  "drowning-child": { "response.resp": [NONE_RESPONSE], "check.bp": [{ ...ARREST_BREATHING, value: "No normal breathing" }, noPulse("neck")], "aed.analyse": [AED_NO_SHOCK] },
  "opioid-overdose": {
    "response.resp": [NONE_RESPONSE],
    "check.bp": [{ key: "breathing", label: "Breathing", value: "About 3 a minute, shallow", tone: "alert" }, { key: "pulse", label: "Pulse", value: "Slow pulse felt", tone: "ok", decides: true }],
  },
  "adult-choking": {
    "ask.ask": [{ key: "speech", label: "Speech and cough", value: "Cannot speak, cough or breathe", tone: "alert", decides: true }],
    "relieve.thrust": [{ key: "airway", label: "Airway", value: "Object out, breathing again", tone: "ok" }],
  },
  "infant-choking": {
    "ask.scene": [{ key: "cry", label: "Cry and cough", value: "No sound, cannot cough or breathe", tone: "alert", decides: true }],
    "relieve.thrusts": [{ key: "airway", label: "Airway", value: "Object out, crying again", tone: "ok" }],
  },
};

/** Where the generic label of an action would mislead in this situation, the choice screen uses these (display only). */
const BASE_LABELS: Readonly<Partial<Record<BlsScenarioId, Readonly<Partial<Record<BlsAction, string>>>>>> = {
  "infant-choking": { check_responsive: "Check whether the baby can cry, cough or breathe" },
};

/** The original script with its findings and display labels added. Both are display-only, so the score of a base run is exactly what it was. */
export function withBaseFindings(def: BlsScenarioDef): BlsScenarioDef {
  const table = BASE_FINDINGS[def.id];
  const labels = BASE_LABELS[def.id];
  const withLabels = labels ? { ...def, labels } : def;
  if (!table) return withLabels;
  return { ...withLabels, stages: def.stages.map((s) => ({ ...s, needs: s.needs.map((r) => (table[`${s.id}.${r.id}`] ? { ...r, shows: table[`${s.id}.${r.id}`] } : r)) })) };
}

// ---- Twist: the AED advises NO shock (arrest situations that use an AED) ----

const SHOCK_POOR = "The AED said no shock is advised, so it will not deliver one. Pressing for a shock only delays compressions.";
const noShock = (b: BlsScenarioDef): BlsScenarioDef => {
  const aed = stageOf(b, "aed");
  const needs = aed.needs.filter((r) => r.id !== "shock").map((r) => (r.id === "analyse" ? { ...r, response: "No one touches the patient. The AED says: “No shock advised. Continue CPR.”", shows: [AED_NO_SHOCK] } : r));
  const withAed = patchStage(patchStage(b, "aed", { needs, notNeeded: { deliver_shock: "The AED has not advised a shock, so it will not deliver one. Wait for it to finish analysing." } }), "after", {
    title: "After the analysis",
    intro: `The AED says no shock is advised and tells you to carry on with CPR. ${b.who} is still unresponsive.`,
    poor: { deliver_shock: SHOCK_POOR },
  });
  // The handover must not claim a shock that was never advised.
  const handover = withAed.stages.find((st) => st.id === "handover");
  if (!handover) return withAed;
  const fixed = handover.needs.map((r) => ({ ...r, response: r.response.replace(/one shock/i, "no shock advised") }));
  return patchStage(withAed, "handover", { needs: fixed });
};
const NO_SHOCK_SUMMARY = "The AED analyses and advises NO shock. The shock step is removed; the learner must resume compressions at once, and pressing for a shock is a poor choice (-10, once).";
const NO_SHOCK_DEBRIEF = "This time the AED advised no shock. The right move was to carry on with compressions at once: a shock was never going to be delivered, and pressing for one only costs seconds.";

// ---- Twist: a pulse is felt, but the patient is not breathing normally (rescue breaths, not compressions) ----

const PULSE_POOR = "A pulse was felt, so the heart is still beating and compressions are not needed. Breathe for the patient and recheck the pulse about every 2 minutes.";
const AED_NOT_NOW = "A pulse was felt, so the AED is not needed right now. Keep it beside you in case the pulse is lost.";
const COMPRESSION_ACTIONS: readonly BlsAction[] = ["comp_adult", "comp_child", "comp_infant_two_finger", "comp_infant_two_thumb", "ratio_30_2", "ratio_15_2"];
const AED_ACTIONS: readonly BlsAction[] = ["attach_aed", "aed_analyse", "deliver_shock", "dry_chest", "resume_cpr"];
const pulseFelt = (where: string): BlsFinding[] => [
  { key: "breathing", label: "Breathing", value: "Not breathing normally", tone: "alert" },
  { key: "pulse", label: "Pulse", value: `Definite pulse felt at the ${where}`, tone: "ok", decides: true },
];
const recheck = (response: string, cue: string): BlsStage => ({
  id: "monitor", title: "Keep checking", intro: "Help is on its way. You keep the AED beside you, switched off.",
  needs: [R("recheck", "Recheck breathing and the pulse about every 2 minutes", ["stay_and_monitor"], response)],
  cues: [{ after: 3, text: cue }],
});
const stillBreathing = (pronoun: string) => `You keep breathing for ${pronoun} and recheck the pulse about every 2 minutes. It stays strong, and after a few minutes ${pronoun === "him" ? "he" : pronoun === "her" ? "she" : "the baby"} starts to breathe without help.`;

// ---- The situations ----

export const BLS_VARIANTS: Readonly<Record<BlsScenarioId, readonly BlsVariant[]>> = {
  "adult-witnessed-collapse": [
    { id: "no-shock", summary: NO_SHOCK_SUMMARY, debrief: NO_SHOCK_DEBRIEF, build: noShock },
    {
      id: "pulse-felt",
      summary: "At the breathing and pulse check a definite pulse IS felt although he is not breathing normally. Correct care becomes rescue breaths at 1 every 6 seconds and rechecking about every 2 minutes (no compressions, no AED yet). Compressions are a poor choice (-10, once); the AED steps are slips.",
      debrief: "This time you could feel a pulse. He was not breathing normally but his heart was still beating, so the right care was rescue breaths and rechecking the pulse, not compressions or the AED.",
      build: (b) => ({
        ...b,
        poor: same(COMPRESSION_ACTIONS, PULSE_POOR),
        notNeeded: { ...b.notNeeded, ...same(AED_ACTIONS, AED_NOT_NOW) },
        stages: [
          ...pick(b, "scene", "response", "help"),
          { id: "check", title: "Breathing and pulse", intro: "Help and the AED are on their way. His chest is not obviously moving.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds you see no normal breathing, only an occasional gasp, but you feel a definite, steady pulse at his neck. His heart is still beating.", pulseFelt("neck"))], cues: [{ after: 3, text: "Time is passing and his lips are turning grey." }] },
          { id: "breaths", title: "Breathe for him", intro: "He has a pulse but is not breathing normally. He is on his back.", needs: [R("airway", "Open the airway", ["open_airway"], "You tilt the head and lift the chin."), R("breaths", "Give rescue breaths at the right rate", ["breaths_adult_pulse"], "You give 1 breath every 6 seconds. His chest rises with each breath and his colour begins to improve.")], cues: [{ after: 3, text: "He is getting greyer. His chest barely moves." }] },
          recheck(stillBreathing("him"), "Two minutes have passed and no one has rechecked his pulse."),
          withHandover(b, "You tell them: collapsed, no normal breathing but a pulse, rescue breaths given, breathing returned, the times.", "The emergency team arrives with a stretcher. He is breathing, drowsy."),
        ],
      }),
    },
  ],

  "child-two-rescuer-arrest": [
    { id: "no-shock", summary: NO_SHOCK_SUMMARY, debrief: NO_SHOCK_DEBRIEF, build: noShock },
    {
      id: "pulse-felt",
      summary: "At the breathing and pulse check a definite pulse IS felt although she is not breathing normally. Correct care becomes rescue breaths at 1 every 2 to 3 seconds and rechecking about every 2 minutes (no compressions, no AED yet). Compressions are a poor choice (-10, once); the AED steps are slips.",
      debrief: "This time you could feel a pulse. She was not breathing normally but her heart was still beating, so the right care was rescue breaths and rechecking the pulse, not compressions.",
      build: (b) => ({
        ...b,
        poor: same(COMPRESSION_ACTIONS, PULSE_POOR),
        notNeeded: { ...b.notNeeded, ...same(AED_ACTIONS, AED_NOT_NOW) },
        stages: [
          ...pick(b, "scene", "response"),
          { id: "check", title: "Breathing and pulse", intro: "She is unresponsive. Your colleague is next to you.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds you see no normal breathing, but you feel a definite pulse in her neck. Her heart is still beating.", pulseFelt("neck"))], cues: [{ after: 3, text: "Her lips are turning blue and the seconds are passing." }] },
          { id: "breaths", title: "Breathe for her", intro: "She has a pulse but is not breathing normally.", needs: [R("airway", "Open the airway", ["open_airway"], "You tilt the head and lift the chin."), R("breaths", "Give rescue breaths at the right rate", ["breaths_child_pulse"], "You give 1 breath every 2 to 3 seconds. Her chest rises with each breath.")], cues: [{ after: 3, text: "Her chest is barely moving." }] },
          { id: "help", title: "Your colleague gets help", intro: "You keep breathing for her. Your colleague is beside you.", needs: [R("call", "Your colleague activates the response", ["call_emergency"], "Your colleague calls the emergency number and gives the school address."), R("aed", "Your colleague gets the AED", ["send_for_aed"], "Your colleague runs for the AED and brings it back.")], cues: [{ after: 3, text: "Your colleague asks: “What do you need me to do?”" }] },
          recheck(stillBreathing("her"), "Two minutes have passed and no one has rechecked her pulse."),
          withHandover(b, "You report: collapsed, no normal breathing but a pulse, rescue breaths given, breathing returned, the times.", "The paramedics arrive. She is breathing, drowsy."),
        ],
      }),
    },
  ],

  "infant-lone-rescuer-arrest": [
    { id: "no-shock", summary: NO_SHOCK_SUMMARY, debrief: NO_SHOCK_DEBRIEF, build: noShock },
    {
      id: "pulse-felt",
      summary: "At the breathing and pulse check a definite brachial pulse IS felt although the baby is not breathing normally. Correct care becomes rescue breaths at 1 every 2 to 3 seconds for about 2 minutes, then the call, rechecking about every 2 minutes (no compressions, no AED). Compressions are a poor choice (-10, once); the AED steps are slips.",
      debrief: "This time you could feel a pulse. The baby was not breathing normally but the heart was still beating, so the right care was rescue breaths and rechecking the pulse, not compressions.",
      build: (b) => ({
        ...b,
        poor: same(COMPRESSION_ACTIONS, PULSE_POOR),
        notNeeded: { ...b.notNeeded, ...same(AED_ACTIONS, AED_NOT_NOW) },
        stages: [
          ...pick(b, "scene", "response"),
          { id: "check", title: "Breathing and pulse", intro: "The baby does not respond. You are alone. You put the baby on a firm surface.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds there is no normal breathing, but you feel a definite brachial pulse in the upper arm. The heart is still beating.", pulseFelt("arm (brachial)"))], cues: [{ after: 3, text: "The baby's lips are blue." }] },
          { id: "breaths", title: "Breathe for the baby", intro: "The baby has a pulse but is not breathing. You are alone.", needs: [R("airway", "Open the airway", ["open_airway"], "You gently open the airway with the head in a neutral position."), R("breaths", "Give rescue breaths at the right rate", ["breaths_child_pulse"], "You give 1 small breath every 2 to 3 seconds over the nose and mouth. The chest rises each time.")], cues: [{ after: 3, text: "The baby is still blue." }] },
          { id: "call", title: "Get help", intro: "You have given rescue breaths for about 2 minutes. The phone is within reach.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "You call the emergency number on speaker and keep breathing for the baby while they send help.")], cues: [{ after: 3, text: "Two minutes have passed and no one else knows." }] },
          recheck(stillBreathing("the baby"), "Two minutes have passed and no one has rechecked the pulse."),
          withHandover(b, "You report the timeline: found, no normal breathing but a pulse, rescue breaths given, call made, breathing returned.", "The paramedics arrive. The baby is breathing and crying weakly."),
        ],
      }),
    },
  ],

  "pregnant-woman-arrest": [{ id: "no-shock", summary: NO_SHOCK_SUMMARY, debrief: NO_SHOCK_DEBRIEF, build: noShock }],

  "drowning-child": [
    {
      id: "shock-advised",
      summary: "After the pads are on the AED analyses and advises a SHOCK (the original script advises none). A new step is needed: deliver the shock safely, then resume compressions at once.",
      debrief: "This time the AED advised a shock. The right move was to make sure everyone was clear, deliver it, and resume compressions straight away.",
      build: (b) => {
        const aed = stageOf(b, "aed");
        const needs = [
          ...aed.needs.map((r) => (r.id === "analyse" ? { ...r, response: "Everyone is clear. The AED says: “Shock advised.”", shows: [AED_SHOCK] } : r)),
          R("shock", "Deliver the shock safely", ["deliver_shock"], "You check that everyone is clear, then press the button. The shock is delivered."),
        ];
        return patchStage(patchStage(b, "aed", { needs }), "after", { title: "After the shock", intro: "The AED tells you the shock has been delivered. She is still unresponsive." });
      },
    },
    {
      id: "pulse-felt",
      summary: "At the breathing and pulse check a definite pulse IS felt although she is not breathing. Correct care becomes 2 effective breaths, then rescue breaths at 1 every 2 to 3 seconds, rechecking about every 2 minutes (no compressions, no AED). Compressions are a poor choice (-10, once); the AED steps are slips.",
      debrief: "This time you could feel a pulse. She was not breathing, but her heart was still beating, so oxygen was what she needed: rescue breaths and rechecking, not compressions.",
      build: (b) => ({
        ...b,
        poor: same(COMPRESSION_ACTIONS, PULSE_POOR),
        notNeeded: { ...b.notNeeded, ...same(AED_ACTIONS, AED_NOT_NOW) },
        stages: [
          ...pick(b, "scene", "response", "position", "help"),
          { id: "check", title: "Breathing and pulse", intro: "Help has been called.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "You see no normal breathing, but you feel a definite pulse in her neck within 8 seconds. Her heart is still beating.", pulseFelt("neck"))], cues: [{ after: 3, text: "She remains blue." }] },
          { id: "breaths", title: "Breathing first", intro: "She has a pulse but is not breathing. The cause is a lack of oxygen from drowning.", needs: [R("open", "Open the airway", ["open_airway"], "You tilt the head and lift the chin."), R("two", "Give 2 effective breaths", ["two_breaths_first"], "You give 2 breaths and her chest rises."), R("rate", "Continue rescue breaths at the right rate", ["breaths_child_pulse"], "You carry on with 1 breath every 2 to 3 seconds and her colour starts to improve.")], cues: [{ after: 3, text: "She still has no oxygen reaching her brain." }] },
          recheck(stillBreathing("her"), "Two minutes have passed and no one has rechecked her pulse."),
          withHandover(b, "You report: time submerged (estimated), no normal breathing but a pulse, rescue breaths, breathing returned, times.", "The paramedics arrive. She is breathing and coughing."),
        ],
      }),
    },
  ],

  "opioid-overdose": [
    {
      id: "no-pulse",
      summary: "At the breathing and pulse check NO pulse is felt (the original script has a slow pulse). He is in cardiac arrest: compressions with breaths at 30:2, naloxone given without delaying them, then the AED (no shock advised) and compressions again. Rescue breaths alone are a poor choice (-10, once).",
      debrief: "This time there was no pulse. An opioid overdose that has stopped the heart needs compressions with breaths straight away, with naloxone given as soon as it can be, not rescue breaths alone.",
      build: (b) => ({
        ...b,
        poor: same(["breaths_adult_pulse", "breaths_child_pulse"], "He has no pulse, so breaths alone are not enough. He needs compressions with breaths."),
        notNeeded: { ...b.notNeeded, recovery_position: "He is in cardiac arrest, not breathing by himself. He needs CPR first." },
        stages: [
          ...pick(b, "scene", "response"),
          { id: "help", title: "Get help", intro: "He is unresponsive. You have a phone and the naloxone kit. A passer-by has stopped to help.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "You call the emergency number and give the location."), R("aed", "Send for the AED", ["send_for_aed"], "The passer-by runs to the shop opposite, which has an AED.")], cues: [{ after: 3, text: "He is still not breathing normally." }] },
          { id: "check", title: "Breathing and pulse", intro: "His chest is not moving.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds you see no breathing, only an occasional gasp, and you feel no pulse. His heart has stopped.", [{ key: "breathing", label: "Breathing", value: "None, only an occasional gasp", tone: "alert" }, noPulse("neck")])], cues: [{ after: 3, text: "His lips are blue and his skin is grey." }] },
          { id: "cpr", title: "CPR", intro: "He is in cardiac arrest. You are kneeling beside him on the ground.", needs: [R("comp", "Start effective compressions", ["comp_adult"], "Compressions begin: centre of the chest, hard and fast."), R("ratio", "Add breaths at 30:2", ["ratio_30_2"], "After 30 compressions you open the airway and give 2 breaths that make the chest rise.")], cues: [{ after: 3, text: "Every second without compressions lowers his chance." }] },
          { id: "naloxone", title: "Reverse the opioid", intro: "You are doing CPR. The naloxone nasal spray is within reach.", needs: [R("nal", "Give naloxone", ["naloxone_nasal"], "You give the spray in one nostril, with as little pause in compressions as possible.")], cues: [{ after: 3, text: "The spray is still in the kit and CPR is the only thing helping him." }] },
          { id: "aed", title: "AED", intro: "The passer-by returns with the AED.", needs: [R("on", "Turn on the AED and attach the pads", ["attach_aed"], "Pads are placed on the bare chest."), R("analyse", "Let the AED analyse", ["aed_analyse"], "No one touches him. The AED says: “No shock advised. Continue CPR.”", [AED_NO_SHOCK])], cues: [{ after: 3, text: "The AED is waiting beside you." }] },
          { id: "after", title: "Continue CPR", intro: "The AED says no shock is advised and tells you to carry on with CPR. He is still unresponsive.", needs: [R("resume", "Resume compressions at once", ["resume_cpr"], "You restart compressions immediately and continue until help arrives.")], poor: { deliver_shock: SHOCK_POOR }, cues: [{ after: 2, text: "No one is compressing." }] },
          withHandover(b, "You report: found unresponsive, no pulse, CPR started, naloxone given at the time, AED no shock advised, the times.", "The paramedics arrive."),
        ],
      }),
    },
  ],

  "adult-choking": [
    {
      id: "mild",
      summary: "When asked, she CAN cough and speak: MILD obstruction (the original script is severe). Correct care is to encourage forceful coughing and stay with her; abdominal thrusts and back blows are poor choices (-10, once). If she is left unhelped the obstruction becomes severe and the original thrust step follows.",
      debrief: "This time she could still cough and speak: mild choking. Forceful coughing is the right help and thrusts were not needed. Thrusts are for when someone cannot cough, speak or breathe.",
      build: (b) => ({
        ...b,
        poor: same(["abdominal_thrusts", "back_blows"], "She can still cough and speak, so air is moving. Forceful coughing is the best help; thrusts and blows are for when she cannot cough, speak or breathe."),
        branchStages: ["relieve", "collapse"],
        stages: [
          { id: "ask", title: "Recognise", intro: "A woman at the next table stands up, holds her throat and coughs. She looks frightened.", needs: [R("ask", "Ask if she is choking", ["ask_choking"], "She nods, coughs hard and gasps: “Yes… my food.” She can cough and speak. This is mild choking.", [{ key: "speech", label: "Speech and cough", value: "Coughing forcefully and able to speak", tone: "ok", decides: true }])], cues: [{ after: 2, text: "She is coughing and her eyes are watering." }] },
          { id: "cough", title: "Let her clear it", intro: "She is coughing forcefully and can speak. Air is still moving. You stand beside her.", needs: [R("cough", "Encourage coughing and stay with her", ["encourage_cough"], "You encourage her to keep coughing and stay beside her. After a few more coughs the piece of meat comes up and she can breathe freely.")], cues: [{ after: 2, text: "She is coughing hard but still getting air." }, { after: 4, text: "Her cough is getting weaker." }], worsenAfter: { idle: 6, to: "relieve", text: "Her cough fails. She clutches her throat and cannot speak or breathe. This has become severe choking." } },
          { ...stageOf(b, "relieve"), poor: { encourage_cough: "She can no longer cough or speak, so coughing is not enough. She needs thrusts now." } },
          stageOf(b, "after"),
          stageOf(b, "collapse"),
          stageOf(b, "handover"),
        ],
      }),
    },
  ],

  "infant-choking": [
    {
      id: "mild",
      summary: "When checked, the baby CAN still cry and cough: MILD obstruction (the original script is severe). Correct care is to let the baby cough and stay close; back blows and chest thrusts are poor choices (-10, once). If the baby is left unhelped the obstruction becomes severe and the original back-blow and chest-thrust steps follow. Abdominal thrusts stay harmful.",
      debrief: "This time the baby could still cry and cough: mild choking. Letting the baby cough while you stay close is right, and blows or thrusts were not needed. Those are for a baby who cannot cry, cough or breathe.",
      build: (b) => ({
        ...b,
        poor: same(["back_blows", "chest_thrusts_infant"], "The baby can still cry and cough, so air is moving. Let the baby cough; back blows and chest thrusts are for when the baby cannot cry, cough or breathe."),
        branchStages: ["relieve", "collapse"],
        stages: [
          { id: "ask", title: "Recognise", intro: "A 7-month-old was chewing a piece of food. Now the baby is coughing, red in the face, and crying between coughs. The parent hands the baby to you.", needs: [R("scene", "Check whether the baby can cry, cough or breathe", ["check_responsive"], "The baby is awake, coughing hard and crying between coughs. Air is moving. This is mild choking.", [{ key: "cry", label: "Cry and cough", value: "Crying and coughing hard", tone: "ok", decides: true }])], cues: [{ after: 2, text: "The baby is still coughing and red in the face." }] },
          { id: "cough", title: "Let the baby clear it", intro: "The baby is coughing and crying. You hold the baby upright and calm.", needs: [R("cough", "Let the baby cough and stay close", ["encourage_cough"], "You keep the baby calm and close, let the baby cough, and do not hit the back or press the chest. After a few coughs the food comes out and the baby cries loudly.")], cues: [{ after: 2, text: "The baby is still coughing." }, { after: 4, text: "The cough is getting weaker and the cry is fading." }], worsenAfter: { idle: 5, to: "relieve", text: "The cough stops and the cry fades. The baby cannot make a sound and is turning blue. This has become severe choking." } },
          { ...stageOf(b, "relieve"), poor: { encourage_cough: "The baby can no longer cry or cough. This is severe choking and needs back blows and chest thrusts." } },
          stageOf(b, "after"),
          stageOf(b, "collapse"),
          stageOf(b, "handover"),
        ],
      }),
    },
  ],
};
