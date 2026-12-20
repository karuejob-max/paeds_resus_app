/**
 * BLS practice situations (Phase 2 practice for Basic Life Support).
 *
 * Deterministic, step-by-step rehearsals of the situations a BLS provider meets: adult, child and infant arrest,
 * choking, arrest in pregnancy, opioid overdose and drowning. Every situation is DATA: an ordered list of steps,
 * the actions each step needs, the actions that are harmful, and the cues the team gives when the learner hesitates.
 *
 * Rules the learner can rely on:
 *  - The step on screen is always named (e.g. "Step 3 of 7: Get help") but never answered.
 *  - A button that does not fit the moment is explained and not scored as harm. Order slips cost 5 points each (max 20),
 *    because order is the skill in BLS; the debrief lists them.
 *  - Only genuinely harmful actions are "critical" and hold the score at 60; the debrief names each one.
 *  - Delay is announced with cues (the patient's colour, breathing, responsiveness) before anything worsens.
 *  - Formative practice only: it never issues a credential and is not a Phase 2 gate until the owner signs it off.
 *
 * Guideline basis: AHA Guidelines for CPR and ECC (2020 BLS, with the 2025 update where it changed practice).
 */

import { BLS_VARIANTS, withBaseFindings } from "./bls-variants";

/**
 * Deliberately NOT bumped for the variants and findings added in the 2026-12 redesign. A run recorded with no variant replays
 * exactly as before, so every earlier clear, saved place and share link stays valid. A bump would silently void all of them
 * (see isCurrentScenarioEvidence in phase2-automation and the signed challenge token).
 */
export const BLS_WORLD_VERSION = "1.0.0";
export const BLS_CLINICAL_STATUS = "clinical_review" as const;
export const BLS_PASS_MARK = 70;

export type BlsAction =
  | "scene_safety" | "check_responsive" | "call_emergency" | "send_for_aed" | "check_breathing_pulse"
  | "open_airway" | "jaw_thrust"
  | "comp_adult" | "comp_child" | "comp_infant_two_finger" | "comp_infant_two_thumb"
  | "ratio_30_2" | "ratio_15_2" | "breaths_adult_pulse" | "breaths_child_pulse" | "two_breaths_first"
  | "dry_chest" | "attach_aed" | "aed_analyse" | "deliver_shock" | "resume_cpr"
  | "ask_choking" | "encourage_cough" | "abdominal_thrusts" | "back_blows" | "chest_thrusts_infant" | "check_mouth" | "blind_sweep"
  | "uterine_displacement" | "tilt_left_wedge" | "alert_obstetric_team"
  | "naloxone_nasal" | "recovery_position" | "stay_and_monitor"
  | "reach_throw" | "enter_water" | "lay_flat_firm" | "hand_over_ems";

export const BLS_ACTION_LABELS: Readonly<Record<BlsAction, string>> = {
  scene_safety: "Check that the scene is safe for you and the patient",
  check_responsive: "Tap and shout to check for a response",
  call_emergency: "Call the emergency number / activate the emergency response",
  send_for_aed: "Send someone for the AED and emergency equipment",
  check_breathing_pulse: "Check breathing and pulse together (no more than 10 seconds)",
  open_airway: "Open the airway: head tilt and chin lift",
  jaw_thrust: "Open the airway: jaw thrust, without tilting the head",
  comp_adult: "Compressions: heel of both hands, centre of the chest, 5 to 6 cm deep, 100 to 120 a minute",
  comp_child: "Compressions: one or two hands on the lower half of the breastbone, about 5 cm (one third of chest depth)",
  comp_infant_two_finger: "Compressions: two fingers just below the nipple line, about 4 cm (one third of chest depth)",
  comp_infant_two_thumb: "Compressions: two thumbs side by side, hands encircling the chest, about 4 cm",
  ratio_30_2: "Breaths with compressions: 30 compressions then 2 breaths",
  ratio_15_2: "Breaths with compressions: 15 compressions then 2 breaths",
  breaths_adult_pulse: "Rescue breaths only: 1 breath every 6 seconds (about 10 a minute)",
  breaths_child_pulse: "Rescue breaths only: 1 breath every 2 to 3 seconds (20 to 30 a minute)",
  two_breaths_first: "Give 2 effective rescue breaths first",
  dry_chest: "Dry the chest before attaching the pads",
  attach_aed: "Turn on the AED and attach the pads",
  aed_analyse: "Let the AED analyse the rhythm while no one touches the patient",
  deliver_shock: "Make sure everyone is clear, then press the shock button",
  resume_cpr: "Resume compressions straight away",
  ask_choking: "Ask: are you choking? Can you cough or speak?",
  encourage_cough: "Encourage forceful coughing and stay beside them",
  abdominal_thrusts: "Abdominal thrusts (inward and upward above the navel)",
  back_blows: "5 firm back blows between the shoulder blades",
  chest_thrusts_infant: "5 chest thrusts: two fingers, infant on the back, head lower than the body",
  check_mouth: "Look in the mouth and remove an object only if you can see it",
  blind_sweep: "Sweep a finger through the mouth without looking",
  uterine_displacement: "Manually push the uterus to the patient's left with your hands while compressions continue",
  tilt_left_wedge: "Tilt the whole patient onto her left side on a wedge",
  alert_obstetric_team: "Alert the obstetric and newborn team to prepare for an emergency delivery",
  naloxone_nasal: "Give naloxone nasal spray",
  recovery_position: "Roll onto the side into the recovery position",
  stay_and_monitor: "Stay with the patient and keep watching breathing and responsiveness",
  reach_throw: "Reach or throw a flotation aid from the shore; do not enter the water",
  enter_water: "Swim out and bring the child back yourself",
  lay_flat_firm: "Lay the child on their back on a firm, flat surface",
  hand_over_ems: "Hand over to the emergency team: what you found, what you did, and when",
};

export const BLS_ACTION_GROUPS: readonly { title: string; hint: string; actions: readonly BlsAction[] }[] = [
  { title: "Scene, response and help", hint: "Safety first, then find out how the patient is and get help moving.", actions: ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "reach_throw", "enter_water", "lay_flat_firm"] },
  { title: "Airway and breathing", hint: "Open the airway and breathe for the patient when it is needed.", actions: ["open_airway", "jaw_thrust", "two_breaths_first", "breaths_adult_pulse", "breaths_child_pulse", "recovery_position"] },
  { title: "Compressions", hint: "Choose the technique and the ratio that suit this patient and your team.", actions: ["comp_adult", "comp_child", "comp_infant_two_finger", "comp_infant_two_thumb", "ratio_30_2", "ratio_15_2", "resume_cpr", "uterine_displacement", "tilt_left_wedge", "alert_obstetric_team"] },
  { title: "AED", hint: "Use the AED as soon as it is with you.", actions: ["dry_chest", "attach_aed", "aed_analyse", "deliver_shock"] },
  { title: "Choking", hint: "Match the response to how much air is moving.", actions: ["ask_choking", "encourage_cough", "abdominal_thrusts", "back_blows", "chest_thrusts_infant", "check_mouth", "blind_sweep"] },
  { title: "Medicine and handover", hint: "Reversal, watching, and passing the patient on.", actions: ["naloxone_nasal", "stay_and_monitor", "hand_over_ems"] },
];

/**
 * Something the learner can read off the patient or the equipment once an action is done, e.g. "Pulse: none felt" or
 * "AED: no shock advised". `decides` marks a finding the NEXT choice depends on: a round of choices never runs past it,
 * so the learner has to read it before deciding what to do.
 */
export type BlsFinding = { key: string; label: string; value: string; tone?: "alert" | "ok" | "info"; decides?: boolean };

/** One thing a step needs. Any of the `accepts` actions completes it. */
export type BlsRequirement = { id: string; label: string; accepts: readonly BlsAction[]; response: string; /** Shown on the patient panel once this is done. */ shows?: readonly BlsFinding[] };

export type BlsStage = {
  id: string;
  /** Short name shown as the step title. Names the phase, never the answer. */
  title: string;
  /** What the learner sees at the start of the step. States facts, not instructions. */
  intro: string;
  /** All of these must be done, in any order, to finish the step. */
  needs: readonly BlsRequirement[];
  /** Said after this many unhelpful actions in a row, one cue per threshold: (idle count, text). */
  cues?: readonly { after: number; text: string }[];
  /** After this many unhelpful actions in a row the situation moves to another step. */
  worsenAfter?: { idle: number; to: string; text: string };
  /** Shown on the patient panel on arriving at this step. */
  shows?: readonly BlsFinding[];
  /** Step-specific versions of the scenario-level tables; these win while the learner is on this step. */
  harmful?: Readonly<Partial<Record<BlsAction, string>>>;
  poor?: Readonly<Partial<Record<BlsAction, string>>>;
  notNeeded?: Readonly<Partial<Record<BlsAction, string>>>;
};

export type BlsScenarioDef = {
  id: BlsScenarioId;
  title: string;
  subtitle: string;
  who: string;
  stages: readonly BlsStage[];
  /** Actions that cause harm in this situation. Critical: holds the score at 60. */
  harmful?: Readonly<Partial<Record<BlsAction, string>>>;
  /** Actions that are not harmful but are the wrong choice here. Cost 10 points each, once. */
  poor?: Readonly<Partial<Record<BlsAction, string>>>;
  /** Why an action does not apply in this situation (otherwise a generic line is used). */
  notNeeded?: Readonly<Partial<Record<BlsAction, string>>>;
  guidelines: readonly string[];
  /** Display-only wording for an action on the choice screen where the generic label would mislead here. Never used for scoring. */
  labels?: Readonly<Partial<Record<BlsAction, string>>>;
  /** Stage ids that are only reached by worsening; their needs count only if reached. */
  branchStages?: readonly string[];
};

export type BlsScenarioId =
  | "adult-witnessed-collapse" | "child-two-rescuer-arrest" | "infant-lone-rescuer-arrest"
  | "adult-choking" | "infant-choking" | "pregnant-woman-arrest" | "opioid-overdose" | "drowning-child";

const R = (id: string, label: string, accepts: readonly BlsAction[], response: string): BlsRequirement => ({ id, label, accepts, response });

const COMMON_NOT_NEEDED: Partial<Record<BlsAction, string>> = {
  naloxone_nasal: "There is no sign of an opioid overdose here, so naloxone is not needed.",
  uterine_displacement: "This patient is not pregnant.",
  alert_obstetric_team: "This patient is not pregnant.",
  tilt_left_wedge: "This patient is not pregnant.",
  reach_throw: "Nobody is in the water.",
  enter_water: "Nobody is in the water.",
};

export const BLS_SCENARIOS: readonly BlsScenarioDef[] = [
  {
    id: "adult-witnessed-collapse",
    title: "Adult collapses at a market (AED nearby)",
    subtitle: "A man in his fifties collapses in front of you. You are trained in BLS. A bystander is with you.",
    who: "He",
    guidelines: ["AHA BLS 2020/2025: scene safety, check response, activate emergency response and get an AED, check breathing and pulse for no more than 10 seconds, start compressions at 100 to 120/min and 5 to 6 cm, use the AED as soon as available, resume CPR immediately after each shock."],
    notNeeded: { ...COMMON_NOT_NEEDED, abdominal_thrusts: "He is not choking." },
    harmful: { blind_sweep: "A blind finger sweep can push an object deeper and is not part of CPR." },
    poor: { comp_infant_two_finger: "This is an infant technique and is too light for an adult.", comp_child: "The child technique is not deep enough for an adult.", ratio_15_2: "15:2 is for two rescuers on a child or infant. For an adult use 30:2." },
    stages: [
      { id: "scene", title: "Scene", intro: "A man in his fifties falls forward at a market stall and lies on the ground. People are crowding round. Nothing dangerous is near him.", needs: [R("safe", "Check the scene is safe", ["scene_safety"], "Floor dry, no traffic, nothing hanging over him. It is safe to go in.")], cues: [{ after: 3, text: "A bystander says: “Someone should do something!” He is still on the floor." }] },
      { id: "response", title: "Response", intro: "You kneel beside him. His eyes are closed and he is not moving.", needs: [R("resp", "Check for a response", ["check_responsive"], "You tap his shoulders and shout. There is no response.")], cues: [{ after: 3, text: "He is still lying completely still. The crowd is silent, waiting for you." }] },
      { id: "help", title: "Get help", intro: "He does not respond. A bystander stands next to you, looking at you. A phone is in your pocket. You were told there is an AED in the pharmacy opposite.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "The emergency call is made on speaker, with the address given. Help is coming."), R("aed", "Send for the AED", ["send_for_aed"], "The bystander runs to the pharmacy for the AED.")], cues: [{ after: 3, text: "The bystander asks: “What should I do?” and waits for you to tell them." }] },
      { id: "check", title: "Breathing and pulse", intro: "Help and the AED are on their way. His chest is not obviously moving.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds you see no normal breathing, only an occasional gasp, and you feel no definite pulse. He is in cardiac arrest.")], cues: [{ after: 3, text: "Time is passing and his lips are turning grey." }] },
      { id: "cpr", title: "CPR", intro: "He is in cardiac arrest. You are kneeling at his side on a firm floor.", needs: [R("comp", "Start effective compressions", ["comp_adult"], "Compressions begin: centre of the chest, hard and fast. His chest recoils fully between compressions."), R("ratio", "Add breaths at 30:2", ["ratio_30_2"], "After 30 compressions you open the airway and give 2 breaths that make the chest rise.")], cues: [{ after: 3, text: "The longer his heart is stopped, the less likely he is to recover." }] },
      { id: "aed", title: "AED", intro: "The bystander returns with the AED while you continue CPR.", needs: [R("on", "Turn on the AED and attach the pads", ["attach_aed"], "Pads are placed: one below the right collarbone, one on the left side under the arm."), R("analyse", "Let the AED analyse", ["aed_analyse"], "No one touches him. The AED says: “Shock advised.”"), R("shock", "Deliver the shock safely", ["deliver_shock"], "You check that everyone is clear, then press the button. The shock is delivered.")], cues: [{ after: 3, text: "The AED is waiting beside you with its lid open." }] },
      { id: "after", title: "After the shock", intro: "The AED tells you the shock has been delivered. He is still unresponsive.", needs: [R("resume", "Resume compressions at once", ["resume_cpr"], "You restart compressions immediately and continue for 2 minutes before the next analysis.")], cues: [{ after: 2, text: "The AED is counting down to the next check but no one is compressing." }] },
      { id: "handover", title: "Handover", intro: "The emergency team arrives with a stretcher.", needs: [R("handover", "Hand over clearly", ["hand_over_ems"], "You tell them: collapsed, witnessed, CPR started at once, one shock, time of each step.")] },
    ],
  },
  {
    id: "child-two-rescuer-arrest",
    title: "Child collapses in a school (two rescuers)",
    subtitle: "An 8-year-old collapses on the sports field. You and a colleague are both BLS-trained.",
    who: "She",
    guidelines: ["AHA BLS 2020/2025 (paediatric, two rescuers): one rescuer begins CPR while the second activates the response and fetches the AED; use 15 compressions to 2 breaths; use child pads or a paediatric dose if available."],
    notNeeded: { ...COMMON_NOT_NEEDED, abdominal_thrusts: "She is not choking." },
    poor: { ratio_30_2: "With two rescuers on a child the ratio is 15:2, not 30:2.", comp_adult: "Two hands at adult depth are not the right technique for a child this size; use one or two hands to about one third of chest depth.", comp_infant_two_finger: "That is an infant technique." },
    harmful: { blind_sweep: "A blind finger sweep can push an object deeper." },
    stages: [
      { id: "scene", title: "Scene", intro: "An 8-year-old girl drops to the ground during a race. Other children are running towards her. A teacher is beside you.", needs: [R("safe", "Check the scene is safe", ["scene_safety"], "The field is clear and nothing is moving towards her. It is safe.")], cues: [{ after: 3, text: "Children are crowding round and she is still on the ground." }] },
      { id: "response", title: "Response", intro: "You reach her. She is on her back and her eyes are closed.", needs: [R("resp", "Check for a response", ["check_responsive"], "You tap her shoulders and call her name. She does not respond.")], cues: [{ after: 3, text: "She has not moved at all." }] },
      { id: "check", title: "Breathing and pulse", intro: "She is unresponsive. Your colleague is next to you.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "You see no normal breathing and feel no definite pulse in 8 seconds. She is in cardiac arrest.")], cues: [{ after: 3, text: "Her lips are turning blue and the seconds are passing." }] },
      { id: "split", title: "Share the tasks", intro: "She is in cardiac arrest. There are two of you.", needs: [R("comp", "Start compressions", ["comp_child"], "You begin compressions, one hand, about one third of her chest depth."), R("call", "Your colleague activates the response", ["call_emergency"], "Your colleague calls the emergency number and gives the school address."), R("aed", "Your colleague gets the AED", ["send_for_aed"], "Your colleague runs for the AED, then comes back.")], cues: [{ after: 3, text: "Your colleague asks: “What do you need me to do?”" }] },
      { id: "cpr", title: "CPR with two rescuers", intro: "The AED has arrived. Your colleague is ready to give breaths.", needs: [R("ratio", "Use the right compression-to-breath ratio", ["ratio_15_2"], "You give 15 compressions, your colleague gives 2 breaths, and you swap every 2 minutes.")], cues: [{ after: 3, text: "Your colleague waits with the mask, not sure when to breathe." }] },
      { id: "aed", title: "AED", intro: "The AED is open next to you. A child pad set is in the bag.", needs: [R("on", "Turn on the AED and attach the pads", ["attach_aed"], "You attach the child pads front and back, with the AED switched on."), R("analyse", "Let the AED analyse", ["aed_analyse"], "Everyone is clear. The AED says: “Shock advised.”"), R("shock", "Deliver the shock safely", ["deliver_shock"], "You check clear and press the button. The shock is delivered.")], cues: [{ after: 3, text: "The AED is waiting and no one is using it." }] },
      { id: "after", title: "After the shock", intro: "The shock has been delivered. She is still unresponsive.", needs: [R("resume", "Resume compressions at once", ["resume_cpr"], "You resume compressions straight away and continue.")], cues: [{ after: 2, text: "No one is compressing and the AED is counting down." }] },
      { id: "handover", title: "Handover", intro: "The paramedics arrive.", needs: [R("handover", "Hand over clearly", ["hand_over_ems"], "You report what you found, what you did, and the times.")] },
    ],
  },
  {
    id: "infant-lone-rescuer-arrest",
    title: "Infant not responding (you are alone)",
    subtitle: "A 5-month-old is found limp in a cot. You are alone, and you have your phone.",
    who: "The baby",
    guidelines: ["AHA BLS 2020/2025 (infant, lone rescuer): check breathing and a brachial pulse; if not witnessed collapse, give about 2 minutes of CPR (30:2, two fingers) before leaving to call; use the phone on speaker where possible."],
    notNeeded: { ...COMMON_NOT_NEEDED, abdominal_thrusts: "The baby is not choking." },
    poor: { comp_adult: "Two hands are too much force for an infant.", comp_child: "That technique is for a child. For an infant use two fingers.", ratio_15_2: "15:2 is for two rescuers. You are alone, so use 30:2.", comp_infant_two_thumb: "Two thumbs encircling the chest is for two rescuers. You are alone, so use two fingers." },
    harmful: { abdominal_thrusts: "Abdominal thrusts can injure an infant.", blind_sweep: "A blind finger sweep can push an object deeper." },
    stages: [
      { id: "scene", title: "Scene", intro: "You are at a friend's home. You hear a cry and then silence. The baby is in a cot in a quiet room.", needs: [R("safe", "Check the scene is safe", ["scene_safety"], "The room is safe. Nothing is covering the baby's face.")], cues: [{ after: 3, text: "The room is silent. The baby has not moved." }] },
      { id: "response", title: "Response", intro: "You reach the cot. The baby is limp.", needs: [R("resp", "Check for a response", ["check_responsive"], "You tap the soles of the feet and call out. There is no response.")], cues: [{ after: 3, text: "The baby is still limp." }] },
      { id: "check", title: "Breathing and pulse", intro: "The baby does not respond. You are alone. You put the baby on a firm surface.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds there is no normal breathing and no brachial pulse. The baby is in cardiac arrest.")], cues: [{ after: 3, text: "The baby's lips are blue." }] },
      { id: "cpr", title: "CPR", intro: "The baby is in cardiac arrest. You are alone and the collapse was not witnessed.", needs: [R("comp", "Compress with the right technique", ["comp_infant_two_finger"], "Two fingers just below the nipple line, about one third of chest depth, 100 to 120 a minute."), R("ratio", "Use the ratio for one rescuer", ["ratio_30_2"], "After 30 compressions, you open the airway gently and give 2 small breaths over the nose and mouth.")], cues: [{ after: 3, text: "The baby still has no circulation; every second counts." }] },
      { id: "call", title: "Get help", intro: "You have given about 2 minutes of CPR. The phone is within reach.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "You call the emergency number on speaker. They tell you to continue CPR; help is on the way.")], cues: [{ after: 3, text: "Two minutes have passed and no one else knows." }] },
      { id: "aed", title: "AED", intro: "A neighbour arrives with a paediatric-capable AED.", needs: [R("on", "Turn on the AED and attach the pads", ["attach_aed"], "You attach infant pads: one on the chest, one on the back, not touching."), R("analyse", "Let the AED analyse", ["aed_analyse"], "No one touches the baby. “Shock advised.”"), R("shock", "Deliver the shock safely", ["deliver_shock"], "Everyone is clear and the shock is delivered.")] },
      { id: "after", title: "After the shock", intro: "The shock has been delivered. The baby is still limp.", needs: [R("resume", "Resume compressions at once", ["resume_cpr"], "You restart compressions immediately.")], cues: [{ after: 2, text: "No one is compressing while the AED counts down." }] },
      { id: "handover", title: "Handover", intro: "The paramedics arrive.", needs: [R("handover", "Hand over clearly", ["hand_over_ems"], "You report the timeline: found, CPR started, call made, shock given.")] },
    ],
  },
  {
    id: "adult-choking",
    title: "Adult choking at a restaurant",
    subtitle: "A woman grabs her throat at the next table. You are trained in BLS.",
    who: "She",
    guidelines: ["AHA BLS 2020/2025: mild obstruction (can cough or speak): encourage coughing. Severe obstruction (cannot speak, cough or breathe): abdominal thrusts until the object comes out or she becomes unresponsive; then call for help, start CPR and look in the mouth before each breath."],
    notNeeded: { ...COMMON_NOT_NEEDED },
    harmful: { blind_sweep: "A blind finger sweep can push the object deeper and block the airway completely." },
    poor: { back_blows: "In an adult, abdominal thrusts are the response to severe choking; back blows alone are not enough.", encourage_cough: "She cannot cough or speak, so coughing is not enough. She needs thrusts now." },
    branchStages: ["collapse"],
    stages: [
      { id: "ask", title: "Recognise", intro: "A woman at the next table stands up, holds her throat with both hands, and her mouth is open. She makes no sound.", needs: [R("ask", "Ask if she is choking", ["ask_choking"], "She nods. She cannot speak, cough or breathe. This is severe choking.")], cues: [{ after: 2, text: "She is turning pale and her eyes are wide." }] },
      { id: "relieve", title: "Relieve the obstruction", intro: "She is conscious but cannot speak, cough or breathe. You stand behind her.", needs: [R("thrust", "Give abdominal thrusts", ["abdominal_thrusts"], "You give firm inward and upward thrusts above her navel. On the fourth thrust the piece of meat shoots out and she gasps for air.")], cues: [{ after: 2, text: "Her lips are turning blue." }, { after: 4, text: "She is getting weak and slumping." }], worsenAfter: { idle: 6, to: "collapse", text: "She goes limp and you lower her to the floor. She has stopped responding." } },
      { id: "after", title: "Afterwards", intro: "She is coughing, breathing and pink again.", needs: [R("stay", "Stay with her and keep watching", ["stay_and_monitor"], "You sit her down, keep watching her breathing, and advise medical review because abdominal thrusts can cause injury.")], cues: [{ after: 3, text: "She is shaking and trying to stand." }] },
      { id: "collapse", title: "She has collapsed", intro: "She is on the floor on her back and is unresponsive.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "A bystander calls the emergency number."), R("comp", "Start compressions", ["comp_adult"], "You begin compressions straight away. They can also push the object out."), R("mouth", "Look in the mouth before breaths", ["check_mouth"], "Before each breath you look in the mouth. You see the object and remove it.")], cues: [{ after: 3, text: "She is not breathing. Every second without oxygen matters." }] },
      { id: "handover", title: "Handover", intro: "She is breathing again and the paramedics arrive.", needs: [R("handover", "Hand over clearly", ["hand_over_ems"], "You report: choking, thrusts, collapse, CPR, object removed, the times.")] },
    ],
  },
  {
    id: "infant-choking",
    title: "Infant choking at home",
    subtitle: "A 7-month-old is suddenly silent, gagging and turning blue. A parent is screaming.",
    who: "The baby",
    guidelines: ["AHA BLS 2020/2025 (infant): severe choking: alternate 5 back blows and 5 chest thrusts until the object is expelled or the infant becomes unresponsive; abdominal thrusts are not used in infants; then call for help and start CPR, looking in the mouth before breaths."],
    notNeeded: { ...COMMON_NOT_NEEDED },
    harmful: { abdominal_thrusts: "Abdominal thrusts can seriously injure an infant.", blind_sweep: "A blind finger sweep can push the object deeper." },
    poor: { encourage_cough: "The baby cannot cough or cry. This is severe choking and needs back blows and chest thrusts." },
    branchStages: ["collapse"],
    stages: [
      { id: "ask", title: "Recognise", intro: "A 7-month-old was chewing a piece of food. Now there is no sound, the mouth is open, and the baby is turning blue. The parent hands the baby to you.", needs: [R("scene", "Check the baby is making no sound or breath", ["check_responsive"], "The baby is awake but cannot cry, cough or breathe. This is severe choking.")], cues: [{ after: 2, text: "The baby's face is going dark blue." }] },
      { id: "relieve", title: "Relieve the obstruction", intro: "The baby is conscious but silent and cannot breathe. You hold the baby face down along your forearm, head low.", needs: [R("blows", "Give back blows", ["back_blows"], "You give 5 firm back blows between the shoulder blades. Nothing comes out yet."), R("thrusts", "Give chest thrusts", ["chest_thrusts_infant"], "You turn the baby onto the back, head lower than the body, and give 5 chest thrusts with two fingers. The food pops out and the baby cries.")], cues: [{ after: 2, text: "The baby is going floppy." }], worsenAfter: { idle: 5, to: "collapse", text: "The baby goes limp and stops responding." } },
      { id: "after", title: "Afterwards", intro: "The baby is crying, breathing and pink again.", needs: [R("stay", "Stay with the baby and keep watching", ["stay_and_monitor"], "You keep watching the breathing and advise a medical check.")] },
      { id: "collapse", title: "The baby has collapsed", intro: "The baby is limp and unresponsive on your lap.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "The parent calls the emergency number on speaker."), R("comp", "Start compressions", ["comp_infant_two_finger"], "You begin two-finger compressions on a firm surface."), R("mouth", "Look in the mouth before breaths", ["check_mouth"], "Before each breath you look in the mouth. You see a piece of food and remove it.")], cues: [{ after: 3, text: "The baby is not breathing." }] },
      { id: "handover", title: "Handover", intro: "The ambulance arrives.", needs: [R("handover", "Hand over clearly", ["hand_over_ems"], "You report what happened, what you did, and the times.")] },
    ],
  },
  {
    id: "pregnant-woman-arrest",
    title: "Pregnant woman collapses (about 32 weeks)",
    subtitle: "A pregnant woman collapses at a bus stop. You are trained in BLS and a bystander has an AED from a nearby shop.",
    who: "She",
    guidelines: ["AHA 2020/2025 cardiac arrest in pregnancy: standard CPR and defibrillation; manual left uterine displacement to relieve aortocaval compression (preferred over tilting, which makes compressions less effective); early alert of the obstetric and newborn team because emergency delivery may be needed."],
    notNeeded: { naloxone_nasal: COMMON_NOT_NEEDED.naloxone_nasal, reach_throw: COMMON_NOT_NEEDED.reach_throw, enter_water: COMMON_NOT_NEEDED.enter_water },
    poor: { tilt_left_wedge: "Tilting the whole patient makes compressions less effective. Push the uterus to the left manually instead.", comp_child: "The child technique is not deep enough for an adult.", comp_infant_two_finger: "That is an infant technique." },
    harmful: { blind_sweep: "A blind finger sweep has no place in CPR." },
    stages: [
      { id: "scene", title: "Scene", intro: "A woman, clearly heavily pregnant, falls beside a bus stop. A bystander is with you. The pavement is dry and no traffic is near.", needs: [R("safe", "Check the scene is safe", ["scene_safety"], "The pavement is dry and traffic is away. It is safe.")], cues: [{ after: 3, text: "She remains on the ground." }] },
      { id: "response", title: "Response", intro: "She is lying on her back and does not move.", needs: [R("resp", "Check for a response", ["check_responsive"], "You tap and shout. She does not respond.")], cues: [{ after: 3, text: "She is still unresponsive." }] },
      { id: "help", title: "Get help", intro: "She is unresponsive. A bystander is next to you with their phone. Another bystander says a shop nearby has an AED.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "The emergency call is made; you tell them she is about 32 weeks pregnant."), R("aed", "Send for the AED", ["send_for_aed"], "A bystander runs for the AED.")], cues: [{ after: 3, text: "The bystanders ask what to do." }] },
      { id: "check", title: "Breathing and pulse", intro: "Help is coming.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds there is no normal breathing and no definite pulse. Cardiac arrest.")], cues: [{ after: 3, text: "She is turning pale." }] },
      { id: "cpr", title: "CPR in pregnancy", intro: "She is in cardiac arrest. The large uterus is pressing on the big vessels when she lies flat.", needs: [R("comp", "Start effective compressions", ["comp_adult"], "You start standard chest compressions."), R("lud", "Relieve pressure on the big vessels", ["uterine_displacement"], "A bystander pushes the uterus to her left with both hands while you compress."), R("team", "Alert the obstetric and newborn team", ["alert_obstetric_team"], "You tell the emergency operator and the receiving team: pregnant, in arrest, prepare for emergency delivery.")], cues: [{ after: 3, text: "Compressions are not producing enough blood flow with the uterus pressing on her vessels." }] },
      { id: "aed", title: "AED", intro: "The AED arrives.", needs: [R("on", "Turn on the AED and attach the pads", ["attach_aed"], "Standard pads are placed on the chest."), R("analyse", "Let the AED analyse", ["aed_analyse"], "“Shock advised.”"), R("shock", "Deliver the shock safely", ["deliver_shock"], "Everyone is clear; the shock is delivered.")] },
      { id: "after", title: "After the shock", intro: "The shock has been delivered.", needs: [R("resume", "Resume compressions at once", ["resume_cpr"], "You resume compressions with uterine displacement maintained.")], cues: [{ after: 2, text: "No one is compressing." }] },
      { id: "handover", title: "Handover", intro: "The paramedics arrive.", needs: [R("handover", "Hand over clearly", ["hand_over_ems"], "You hand over: pregnant, about 32 weeks, arrest, CPR, uterine displacement, one shock, times.")] },
    ],
  },
  {
    id: "opioid-overdose",
    title: "Man unresponsive with a suspected opioid overdose",
    subtitle: "A man in his thirties is found on a bench with pinpoint pupils, slow shallow breathing, and a pulse. A naloxone nasal spray is in your first aid kit.",
    who: "He",
    guidelines: ["AHA 2020/2025 opioid-associated emergencies: unresponsive with a pulse but not breathing normally: activate the emergency response, give rescue breaths (1 every 6 seconds) and naloxone; if there is no pulse, start CPR. Place in the recovery position once breathing normally. Stay until help arrives because he can stop breathing again."],
    notNeeded: { uterine_displacement: COMMON_NOT_NEEDED.uterine_displacement, alert_obstetric_team: COMMON_NOT_NEEDED.alert_obstetric_team, tilt_left_wedge: COMMON_NOT_NEEDED.tilt_left_wedge, reach_throw: COMMON_NOT_NEEDED.reach_throw, enter_water: COMMON_NOT_NEEDED.enter_water, abdominal_thrusts: "He is not choking." },
    harmful: { blind_sweep: "A blind finger sweep has no place here." },
    poor: { comp_adult: "He has a pulse, so compressions are not needed. Support his breathing instead.", ratio_30_2: "He has a pulse, so compressions are not needed. Support his breathing instead.", breaths_child_pulse: "That rate is for a child. For an adult with a pulse use 1 breath every 6 seconds." },
    branchStages: [],
    stages: [
      { id: "scene", title: "Scene", intro: "A man is lying across a park bench. A syringe cap lies on the ground. Passers-by walk quickly past.", needs: [R("safe", "Check the scene is safe", ["scene_safety"], "You avoid the sharp, and there is no one aggressive nearby. It is safe to approach.")], cues: [{ after: 3, text: "He has not moved while you stand there." }] },
      { id: "response", title: "Response", intro: "You kneel beside him. His eyes are closed and his skin is cool.", needs: [R("resp", "Check for a response", ["check_responsive"], "You tap and shout. He does not respond.")], cues: [{ after: 3, text: "His lips are getting bluer." }] },
      { id: "help", title: "Get help", intro: "He is unresponsive. You have a phone and the naloxone kit.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "You call the emergency number and give the location.")], cues: [{ after: 3, text: "He is still not breathing normally." }] },
      { id: "check", title: "Breathing and pulse", intro: "His chest barely moves.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds you feel a slow pulse; his breathing is about 3 a minute and shallow. He has a pulse but is not breathing adequately.")], cues: [{ after: 3, text: "His lips are blue. His breathing is getting slower." }] },
      { id: "breath", title: "Breathe for him", intro: "He has a pulse but breathing is inadequate. He is on his back.", needs: [R("airway", "Open the airway", ["open_airway"], "You tilt the head and lift the chin."), R("breaths", "Give rescue breaths at the right rate", ["breaths_adult_pulse"], "You give 1 breath every 6 seconds; his chest rises and his colour improves a little.")], cues: [{ after: 3, text: "He is getting bluer. His chest barely moves." }] },
      { id: "naloxone", title: "Reverse the opioid", intro: "You are breathing for him. The naloxone nasal spray is in your hand.", needs: [R("nal", "Give naloxone", ["naloxone_nasal"], "You give the spray in one nostril. After a minute he starts to breathe on his own and groan.")], cues: [{ after: 3, text: "He is still not breathing by himself." }] },
      { id: "recover", title: "Aftercare", intro: "He is breathing by himself, but is drowsy.", needs: [R("rp", "Place in the recovery position", ["recovery_position"], "You roll him onto his side with the top knee bent and the airway open."), R("stay", "Stay and keep watching", ["stay_and_monitor"], "You stay with him, because the naloxone may wear off before the opioid does and he can stop breathing again.")], cues: [{ after: 3, text: "He is lying flat on his back and drowsy." }] },
      { id: "handover", title: "Handover", intro: "The paramedics arrive.", needs: [R("handover", "Hand over clearly", ["hand_over_ems"], "You report: found unresponsive, slow breathing, naloxone given at the time, current status.")] },
    ],
  },
  {
    id: "drowning-child",
    title: "Child pulled from a pool",
    subtitle: "A 6-year-old has been pulled out of a swimming pool by a lifeguard. You are the nearest BLS-trained adult, alone with the lifeguard.",
    who: "She",
    guidelines: ["AHA 2020/2025 drowning: hypoxia is the cause, so ventilation is the priority; give 2 effective breaths first, then CPR with compressions; dry the chest before attaching an AED; never enter the water unless trained, use reach or throw."],
    notNeeded: { ...COMMON_NOT_NEEDED, reach_throw: "She is already out of the water.", enter_water: "She is already out of the water.", abdominal_thrusts: "She is not choking; abdominal thrusts to remove water are not recommended." },
    harmful: { abdominal_thrusts: "Abdominal thrusts to remove water delay CPR and can cause vomiting and injury." },
    poor: { comp_adult: "Two hands at adult depth are too deep for a child; use one or two hands to about one third of chest depth." },
    stages: [
      { id: "scene", title: "Scene", intro: "A lifeguard has pulled a 6-year-old girl out of a pool onto the deck. She is wet and motionless. Other swimmers are leaving the water.", needs: [R("safe", "Check the scene is safe", ["scene_safety"], "The deck is clear and she is out of the water. It is safe.")], cues: [{ after: 3, text: "She is lying on the wet deck, still." }] },
      { id: "response", title: "Response", intro: "You reach her. Her lips are blue.", needs: [R("resp", "Check for a response", ["check_responsive"], "You tap and shout. She does not respond.")], cues: [{ after: 3, text: "She is still blue." }] },
      { id: "position", title: "Position", intro: "She is unresponsive and lying on her side on the wet deck.", needs: [R("flat", "Lay her on a firm, flat surface", ["lay_flat_firm"], "You roll her onto her back on the flat deck.")], cues: [{ after: 3, text: "She is lying awkwardly on her side." }] },
      { id: "help", title: "Get help", intro: "She is on her back. The lifeguard is beside you.", needs: [R("call", "Activate the emergency response", ["call_emergency"], "The lifeguard calls the emergency number and fetches the AED.")], cues: [{ after: 3, text: "The lifeguard asks: “What do you need?”" }] },
      { id: "check", title: "Breathing and pulse", intro: "Help has been called.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "You see no normal breathing and feel no definite pulse in 8 seconds. She is in cardiac arrest from lack of oxygen.")], cues: [{ after: 3, text: "She remains blue." }] },
      { id: "breaths", title: "Breathing first", intro: "She is in arrest. The cause is a lack of oxygen from drowning.", needs: [R("open", "Open the airway", ["open_airway"], "You tilt the head and lift the chin."), R("two", "Give 2 effective breaths", ["two_breaths_first"], "You give 2 breaths and her chest rises. There is no response yet.")], cues: [{ after: 3, text: "She still has no oxygen reaching her brain." }] },
      { id: "cpr", title: "CPR", intro: "She is still not breathing and has no pulse. You are alone with the lifeguard.", needs: [R("comp", "Start compressions", ["comp_child"], "You begin compressions with one hand, about one third of chest depth."), R("ratio", "Use the right ratio for two rescuers", ["ratio_15_2"], "You compress 15 times, the lifeguard gives 2 breaths, and you continue.")], cues: [{ after: 3, text: "She remains pulseless." }] },
      { id: "aed", title: "AED", intro: "The lifeguard brings the AED. She is wet.", needs: [R("dry", "Dry the chest first", ["dry_chest"], "You dry her chest with a towel so the pads stick."), R("on", "Turn on the AED and attach the pads", ["attach_aed"], "You attach the child pads."), R("analyse", "Let the AED analyse", ["aed_analyse"], "Everyone is clear. “No shock advised. Continue CPR.”")], cues: [{ after: 3, text: "The AED is beside you but the chest is still wet." }] },
      { id: "after", title: "Continue", intro: "The AED says no shock is advised.", needs: [R("resume", "Resume compressions at once", ["resume_cpr"], "You restart compressions immediately and continue until help arrives.")], cues: [{ after: 2, text: "No one is compressing." }] },
      { id: "handover", title: "Handover", intro: "The paramedics arrive.", needs: [R("handover", "Hand over clearly", ["hand_over_ems"], "You report: time submerged (estimated), CPR, AED, times.")] },
    ],
  },
];

export const BASE_VARIANT = "base";
const resolved = new Map<string, BlsScenarioDef>();

/** The ids a situation can be played as: the original ("base") first, then each twist. */
export const blsVariantIds = (id: BlsScenarioId): readonly string[] => [BASE_VARIANT, ...(BLS_VARIANTS[id] ?? []).map((v) => v.id)];
export const isBlsVariant = (id: BlsScenarioId, variantId: string): boolean => blsVariantIds(id).includes(variantId);

/**
 * The situation as played. "base" is the original script; a variant changes what the patient shows and what the right answer is.
 * An id the situation does not have plays the original, so an old or damaged saved run can never break a situation.
 * Findings are display-only, so the base script scores exactly as it always did.
 */
export function getBlsScenario(id: BlsScenarioId, variantId: string = BASE_VARIANT): BlsScenarioDef {
  const key = `${id}|${variantId}`;
  const hit = resolved.get(key);
  if (hit) return hit;
  const base = withBaseFindings(BLS_SCENARIOS.find((s) => s.id === id)!);
  const variant = variantId === BASE_VARIANT ? undefined : (BLS_VARIANTS[id] ?? []).find((v) => v.id === variantId);
  const def = variant ? variant.build(base) : base;
  resolved.set(key, def);
  return def;
}

/** Plain-words note on what was different about this patient, for the debrief. Empty for the original script. */
export const blsVariantNote = (id: BlsScenarioId, variantId: string): string => (BLS_VARIANTS[id] ?? []).find((v) => v.id === variantId)?.debrief ?? "";

export type BlsEvent = { index: number; type: "story" | "ok" | "not_done" | "poor" | "critical" | "cue" | "worsened" | "done"; stageId: string; text: string; action?: BlsAction; /** Set on the first event only, so a saved run records which patient it was. */ variant?: string };
export type BlsState = {
  scenarioId: BlsScenarioId;
  /** Which patient this is: "base" or one of the situation's twists. */
  variantId: string;
  /** What the learner has been shown so far: the latest value per key. `at` is the event that showed it. */
  findings: (BlsFinding & { at: number })[];
  stageId: string;
  /** Requirement ids completed, as `stageId.reqId`. */
  completed: string[];
  visited: string[];
  idle: number;
  slips: number;
  /** What each slip was, so the debrief can name it. */
  slipNotes?: string[];
  poor: string[];
  harm: string[];
  events: BlsEvent[];
  finished: boolean;
};

const stageById = (def: BlsScenarioDef, id: string) => def.stages.find((s) => s.id === id)!;
const push = (state: BlsState, e: Omit<BlsEvent, "index">): BlsState => ({ ...state, events: [...state.events, { ...e, index: state.events.length }] });
const defOf = (state: BlsState) => getBlsScenario(state.scenarioId, state.variantId);

/** Shows findings on the patient panel. Call after the event that revealed them has been pushed. */
function reveal(state: BlsState, shows: readonly BlsFinding[] | undefined): BlsState {
  if (!shows?.length) return state;
  const at = state.events.length - 1;
  const findings = [...state.findings];
  for (const f of shows) {
    const i = findings.findIndex((x) => x.key === f.key);
    if (i >= 0) findings[i] = { ...f, at }; else findings.push({ ...f, at });
  }
  return { ...state, findings };
}

/** Moves to a step: its introduction is told and anything it shows goes on the patient panel. */
function arrive(state: BlsState, def: BlsScenarioDef, to: string): BlsState {
  const target = stageById(def, to);
  return reveal(push({ ...state, stageId: to, idle: 0, visited: state.visited.includes(to) ? state.visited : [...state.visited, to] }, { type: "story", stageId: to, text: target.intro }), target.shows);
}

export function createBlsSimulation(scenarioId: BlsScenarioId, variantId: string = BASE_VARIANT): BlsState {
  const def = getBlsScenario(scenarioId, variantId);
  const first = def.stages[0];
  const known = def.id === scenarioId && isBlsVariant(scenarioId, variantId) ? variantId : BASE_VARIANT;
  const start: BlsState = { scenarioId, variantId: known, findings: [], stageId: first.id, completed: [], visited: [first.id], idle: 0, slips: 0, poor: [], harm: [], events: [], finished: false };
  const told = push(start, { type: "story", stageId: first.id, text: first.intro });
  if (known !== BASE_VARIANT) told.events[0] = { ...told.events[0], variant: known };
  return reveal(told, first.shows);
}

/** Stages the learner is expected to pass through, in order (branch stages only when visited). */
function mainStages(def: BlsScenarioDef) { return def.stages.filter((s) => !(def.branchStages ?? []).includes(s.id)); }
export function nextBlsStageId(def: BlsScenarioDef, current: string): string | null {
  const main = mainStages(def);
  const i = main.findIndex((s) => s.id === current);
  if (i >= 0) return main[i + 1]?.id ?? null;
  // From a branch stage, rejoin at the final stage (handover).
  return main[main.length - 1]?.id ?? null;
}

export function reduceBlsSimulation(state: BlsState, action: BlsAction): BlsState {
  if (state.finished) return state;
  const def = defOf(state);
  const stage = stageById(def, state.stageId);
  const key = (reqId: string) => `${stage.id}.${reqId}`;
  const req = stage.needs.find((r) => r.accepts.includes(action) && !state.completed.includes(key(r.id)));

  const harmReason = stage.harmful?.[action] ?? def.harmful?.[action];
  if (harmReason) {
    return push({ ...state, harm: state.harm.includes(harmReason) ? state.harm : [...state.harm, harmReason], idle: state.idle + 1 }, { type: "critical", stageId: stage.id, action, text: `${BLS_ACTION_LABELS[action]}: this is harmful here. ${harmReason}` });
  }
  if (req) {
    let next: BlsState = reveal(push({ ...state, completed: [...state.completed, key(req.id)], idle: 0 }, { type: "ok", stageId: stage.id, action, text: req.response }), req.shows);
    if (stage.needs.every((r) => next.completed.includes(key(r.id)))) {
      const to = nextBlsStageId(def, stage.id);
      if (!to) return push({ ...next, finished: true }, { type: "done", stageId: stage.id, text: "The situation is resolved. Review your debrief." });
      next = arrive(next, def, to);
    }
    return next;
  }
  // Wrong technique or wrong choice for this situation: not harmful, costs points once.
  const poorReason = stage.poor?.[action] ?? def.poor?.[action];
  if (poorReason) {
    const first = !state.poor.includes(poorReason);
    return push({ ...state, poor: first ? [...state.poor, poorReason] : state.poor, idle: state.idle + 1 }, { type: "poor", stageId: stage.id, action, text: `${BLS_ACTION_LABELS[action]}: not the best choice. ${poorReason}` });
  }
  // Already done in this step.
  const alreadyDone = stage.needs.some((r) => r.accepts.includes(action) && state.completed.includes(key(r.id)));
  if (alreadyDone) return push(state, { type: "not_done", stageId: stage.id, action, text: "You have already done that, and it does not need repeating." });
  // Slips: a later step's action done too early, or something that does not apply.
  let next: BlsState = { ...state, slips: state.slips + 1, idle: state.idle + 1, slipNotes: [...(state.slipNotes ?? []), BLS_ACTION_LABELS[action]] };
  const reason = stage.notNeeded?.[action] ?? def.notNeeded?.[action];
  const laterStage = def.stages.some((s) => s.id !== stage.id && s.needs.some((r) => r.accepts.includes(action)));
  const text = reason ?? (laterStage ? "That belongs to a later step. First finish what the situation in front of you needs." : "That does not apply to this patient right now.");
  next = push(next, { type: "not_done", stageId: stage.id, action, text });
  // Cues and worsening are driven by unhelpful actions in a row.
  const cue = stage.cues?.find((c) => c.after === next.idle);
  if (cue) next = push(next, { type: "cue", stageId: stage.id, text: cue.text });
  if (stage.worsenAfter && next.idle >= stage.worsenAfter.idle) {
    const to = stage.worsenAfter.to;
    next = push({ ...next, stageId: to, idle: 0, visited: next.visited.includes(to) ? next.visited : [...next.visited, to] }, { type: "worsened", stageId: to, text: stage.worsenAfter.text });
    next = arrive(next, def, to);
  }
  return next;
}

/** A learner who stops acting is nudged: asking for the cue for the current step. Never scores. */
export function waitInBlsSimulation(state: BlsState): BlsState {
  if (state.finished) return state;
  const def = defOf(state);
  const stage = stageById(def, state.stageId);
  let next: BlsState = { ...state, idle: state.idle + 1 };
  const cue = stage.cues?.find((c) => c.after === next.idle) ?? stage.cues?.[stage.cues.length - 1];
  next = push(next, { type: "cue", stageId: stage.id, text: cue?.text ?? "Time is passing. The patient needs you to act." });
  if (stage.worsenAfter && next.idle >= stage.worsenAfter.idle) {
    const to = stage.worsenAfter.to;
    next = push({ ...next, stageId: to, idle: 0, visited: next.visited.includes(to) ? next.visited : [...next.visited, to] }, { type: "worsened", stageId: to, text: stage.worsenAfter.text });
    next = arrive(next, def, to);
  }
  return next;
}

export type BlsScore = {
  score: number;
  checkpointsDone: number;
  checkpointsTotal: number;
  capped: boolean;
  passed: boolean;
  missing: string[];
  reasons: string[];
};

export function scoreBlsSimulation(state: BlsState): BlsScore {
  const def = defOf(state);
  const expected = def.stages.filter((s) => state.visited.includes(s.id) || !(def.branchStages ?? []).includes(s.id));
  const needs = expected.flatMap((s) => s.needs.map((r) => ({ key: `${s.id}.${r.id}`, label: r.label })));
  const done = needs.filter((n) => state.completed.includes(n.key));
  const missing = needs.filter((n) => !state.completed.includes(n.key)).map((n) => n.label);
  const base = needs.length ? Math.round((done.length / needs.length) * 100) : 0;
  const slipPoints = Math.min(20, state.slips * 5);
  const poorPoints = Math.min(30, state.poor.length * 10);
  const raw = Math.max(0, base - slipPoints - poorPoints);
  const capped = (state.harm.length > 0 || !state.finished) && raw > 60;
  const score = capped ? 60 : raw;
  const reasons: string[] = [];
  if (!state.finished) reasons.push("The situation was not finished.");
  for (const m of missing) reasons.push(`Not done: ${m}.`);
  if (state.slips > 0) reasons.push(`Order or fit: ${state.slips} action${state.slips === 1 ? " was" : "s were"} tried at the wrong moment or did not apply (−${slipPoints}).`);
  for (const n of [...new Set(state.slipNotes ?? [])].slice(0, 6)) reasons.push(`Tried at the wrong moment or not needed here: ${n}`);
  for (const p of state.poor) reasons.push(`Not the best choice (−10): ${p}`);
  for (const h of state.harm) reasons.push(`Harmful action: ${h}`);
  if (capped) reasons.unshift(`Your score is held at 60 until the items below are put right (your steps earned ${raw}).`);
  return { score, checkpointsDone: done.length, checkpointsTotal: needs.length, capped, passed: score >= BLS_PASS_MARK && state.harm.length === 0 && state.finished, missing, reasons };
}

/** Replays a recorded run through the engine. Used by the server so a score can never be claimed, only earned. A run with no variant is the original script. */
export function replayBlsRun(scenarioId: BlsScenarioId, actions: readonly (BlsAction | "wait")[], variantId: string = BASE_VARIANT): BlsState {
  let state = createBlsSimulation(scenarioId, variantId);
  for (const a of actions) state = a === "wait" ? waitInBlsSimulation(state) : reduceBlsSimulation(state, a);
  return state;
}

/**
 * What the learner read and what they did next. For each finding the next choice depended on, the first thing they did after
 * reading it, and whether that was right. This is the debrief's answer to "did you read the patient?".
 */
export type BlsReadingCheck = { label: string; value: string; next: string; good: boolean };
export function blsReadingChecks(state: BlsState): BlsReadingCheck[] {
  const out: BlsReadingCheck[] = [];
  for (const f of state.findings) {
    if (!f.decides) continue;
    const after = state.events.slice(f.at + 1).find((e) => e.action !== undefined);
    if (!after || !after.action) continue;
    const good = after.type === "ok";
    out.push({ label: f.label, value: f.value, next: good ? `You then: ${BLS_ACTION_LABELS[after.action]}.` : `Your next move was "${BLS_ACTION_LABELS[after.action]}". ${after.text.replace(/^.*?(?:harmful here\.|not the best choice\.)\s*/, "")}`, good });
  }
  return out;
}
