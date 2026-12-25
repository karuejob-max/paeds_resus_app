/**
 * PALS practice situations (Phase 2 practice for Paediatric Advanced Life Support).
 *
 * Twelve step-by-step situations a PALS provider meets: respiratory distress and failure, shock of four kinds,
 * unstable and stable tachycardia, bradycardia with poor perfusion, shockable and non-shockable arrest, and care
 * after the pulse returns. Taught the systematic way: scene, stimulate, call for help, breathing and pulse, then
 * airway, breathing, circulation, disability, exposure, each as assess, identify, intervene, reassess. The rhythm
 * is never shown up front: we manage the child, not the rhythm.
 *
 * Wording is story-style, no button is highlighted, and every response describes what you see or do, never the answer.
 * Guideline basis: AHA PALS 2020 with the 2025 update where it changed practice (AHA wins where sources differ).
 * Clinical review: pending; the clinical reviewer is the course owner. Learners can flag any error on the page.
 */
import { makeStepEngine, R, type StepScenarioDef, type StepStage } from "./step-sim-engine";

export const PALS_WORLD_VERSION = "1.0.1";
export const PALS_CLINICAL_STATUS = "clinical_review" as const;
export const PALS_PASS_MARK = 70;

export type PalsAction =
  | "scene_safety" | "stimulate" | "call_team" | "bring_trolley" | "check_breathing_pulse" | "weigh_length" | "attach_monitor" | "take_history"
  | "position_comfort" | "lie_flat" | "open_airway" | "opa" | "advanced_airway" | "inspect_throat"
  | "oxygen" | "bag_mask" | "salbutamol" | "ipratropium" | "magnesium" | "steroid" | "neb_epi" | "im_epi" | "antihistamine"
  | "iv_io" | "glucose_check" | "dextrose" | "fluid_20" | "fluid_small" | "antibiotics" | "epi_infusion" | "epinephrine_iv" | "atropine"
  | "vagal" | "adenosine" | "sync_cardioversion" | "check_rhythm" | "compressions_15_2" | "resume_cpr" | "shock_2j" | "shock_4j" | "amiodarone" | "reversible_causes"
  | "place_ett" | "attach_capnography" | "reposition_tube" | "coach_cpr" | "async_breaths" | "pause_check_pulse"
  | "name_vf" | "name_pea" | "name_asystole" | "name_sinus" | "secure_tube"
  | "check_avpu" | "expose_temp" | "reassess"
  | "titrate_o2" | "normal_ventilation" | "treat_bp" | "temp_control" | "cause_and_transfer" | "handover";

export const PALS_ACTION_LABELS: Readonly<Record<PalsAction, string>> = {
  scene_safety: "Check that the scene is safe for you and the child",
  stimulate: "Tap and shout: stimulate and ask the child's name",
  call_team: "Call for help: activate the resuscitation team",
  bring_trolley: "Ask for the resuscitation trolley, oxygen, suction and the defibrillator",
  check_breathing_pulse: "Check breathing and pulse together (no more than 10 seconds)",
  weigh_length: "Get the child's weight: length-based tape or the recorded weight",
  attach_monitor: "Attach the pulse oximeter, ECG leads and blood pressure cuff",
  take_history: "Ask the parent: what happened, allergies, medicines, last meal, past history",
  position_comfort: "Let the child stay in the position of comfort, with the parent, and keep them calm",
  lie_flat: "Lay the child flat and raise the legs",
  open_airway: "Open the airway (head tilt and chin lift, or jaw thrust if injured) and suction the mouth if needed",
  opa: "Insert an oropharyngeal airway (child unresponsive, no gag)",
  advanced_airway: "Call the most experienced airway person to prepare to secure the airway",
  inspect_throat: "Look into the throat with a tongue depressor",
  oxygen: "Give high-flow oxygen by mask with a reservoir (blow-by if the child will not tolerate a mask)",
  bag_mask: "Ventilate with a bag and mask on 100% oxygen: one breath every 2 to 3 seconds, watching the chest rise",
  salbutamol: "Give nebulised or inhaled salbutamol, repeating as needed",
  ipratropium: "Add nebulised ipratropium",
  magnesium: "Give IV magnesium sulfate 25 to 50 mg/kg (maximum 2 g) over 20 minutes",
  steroid: "Give a systemic corticosteroid",
  neb_epi: "Give nebulised epinephrine",
  im_epi: "Give epinephrine 0.01 mg/kg of 1 mg/mL (0.01 mL/kg) IM into the mid-outer thigh (maximum 0.5 mg)",
  antihistamine: "Give an antihistamine",
  iv_io: "Get IV access; use an intraosseous needle if IV access fails quickly",
  glucose_check: "Check the blood glucose at the bedside",
  dextrose: "Give 10% dextrose 5 mL/kg IV/IO for a low glucose",
  fluid_20: "Give an isotonic fluid bolus of 10 to 20 mL/kg over 5 to 20 minutes, then reassess",
  fluid_small: "Give a small isotonic bolus of 5 to 10 mL/kg slowly over 10 to 20 minutes, then reassess",
  antibiotics: "Give broad-spectrum antibiotics now (after a blood culture if no delay)",
  epi_infusion: "Start an epinephrine infusion and titrate to perfusion",
  epinephrine_iv: "Give epinephrine 0.01 mg/kg IV/IO (0.1 mL/kg of 0.1 mg/mL)",
  atropine: "Give atropine 0.02 mg/kg IV/IO",
  vagal: "Try a vagal manoeuvre: ice pack to the face (infant) or blowing through a narrow straw (older child)",
  adenosine: "Give adenosine 0.1 mg/kg (maximum 6 mg) by rapid IV push with an immediate flush",
  sync_cardioversion: "Synchronised cardioversion at 0.5 to 1 J/kg (2 J/kg if it does not work), with sedation if the child is awake",
  check_rhythm: "Pause compressions briefly and check the rhythm on the monitor",
  compressions_15_2: "Start compressions: lower half of the breastbone, one third of chest depth, 100 to 120 a minute, 15 compressions to 2 breaths",
  resume_cpr: "Resume compressions straight away",
  shock_2j: "Defibrillate at 2 J/kg (clear the patient first)",
  shock_4j: "Defibrillate at 4 J/kg (clear the patient first)",
  amiodarone: "Give amiodarone 5 mg/kg IV/IO",
  place_ett: "Place an advanced airway (a cuffed endotracheal tube) while compressions carry on",
  attach_capnography: "Attach waveform capnography to the airway and read the trace",
  reposition_tube: "Pull the tube back and reposition it, then check the trace again",
  coach_cpr: "Coach better compressions: depth, rate, full recoil, and swap the compressor",
  async_breaths: "Give one breath every 2 to 3 seconds with the airway in, without pausing compressions",
  secure_tube: "Confirm the tube position with capnography and secure it",
  name_vf: "Name the rhythm: ventricular fibrillation",
  name_pea: "Name the rhythm: pulseless electrical activity (PEA)",
  name_asystole: "Name the rhythm: asystole",
  name_sinus: "Name the rhythm: a normal rhythm",
  pause_check_pulse: "Pause compressions for no more than 10 seconds to check the rhythm and the pulse",
  reversible_causes: "Look for and treat reversible causes: hypoxia, hypovolaemia, hydrogen ions, hypo/hyperkalaemia, hypoglycaemia, hypothermia, tension pneumothorax, tamponade, toxins, thrombosis",
  check_avpu: "Check the level of consciousness (AVPU), the pupils and the posture",
  expose_temp: "Expose to look for rash, injury or bleeding, take the temperature, then cover to keep warm",
  reassess: "Reassess airway, breathing, circulation and the response to what you gave",
  titrate_o2: "Adjust the oxygen to keep the saturation 94 to 99%",
  normal_ventilation: "Ventilate at a normal rate and volume; avoid over-ventilating",
  treat_bp: "Treat low blood pressure with fluid and an infusion",
  temp_control: "Keep the temperature normal: treat fever and avoid overheating",
  cause_and_transfer: "Look for the cause and arrange transfer to paediatric intensive care",
  handover: "Hand over clearly: what you found, what you gave, and when",
};

export const PALS_ACTION_GROUPS: readonly { title: string; hint: string; actions: readonly PalsAction[] }[] = [
  { title: "Scene, help and first look", hint: "Safety, stimulate, get help moving, then find out how the child is.", actions: ["scene_safety", "stimulate", "call_team", "bring_trolley", "check_breathing_pulse", "weigh_length", "attach_monitor", "take_history"] },
  { title: "Airway", hint: "Is it open, and will it stay open?", actions: ["position_comfort", "lie_flat", "open_airway", "opa", "advanced_airway", "inspect_throat"] },
  { title: "Breathing", hint: "Oxygen, ventilation, and treatment of the cause.", actions: ["oxygen", "bag_mask", "salbutamol", "ipratropium", "magnesium", "steroid", "neb_epi", "im_epi", "antihistamine"] },
  { title: "Circulation and rhythm", hint: "Access, fluid, drugs and electricity.", actions: ["iv_io", "glucose_check", "dextrose", "fluid_20", "fluid_small", "antibiotics", "epi_infusion", "epinephrine_iv", "atropine", "vagal", "adenosine", "sync_cardioversion"] },
  { title: "Arrest", hint: "When there is no pulse.", actions: ["compressions_15_2", "resume_cpr", "check_rhythm", "shock_2j", "shock_4j", "amiodarone", "reversible_causes", "place_ett", "attach_capnography", "reposition_tube", "coach_cpr", "async_breaths", "pause_check_pulse", "name_vf", "name_pea", "name_asystole", "name_sinus"] },
  { title: "Disability, exposure and reassessment", hint: "Look again after every treatment.", actions: ["check_avpu", "expose_temp", "reassess"] },
  { title: "After the pulse returns", hint: "Protect the brain and find the cause.", actions: ["secure_tube", "titrate_o2", "normal_ventilation", "treat_bp", "temp_control", "cause_and_transfer"] },
  { title: "Handover", hint: "Close the case by clearly transferring the story, treatment and response.", actions: ["handover"] },
];

export type PalsScenarioId =
  | "severe-asthma" | "croup-stridor" | "septic-shock" | "hypovolaemic-shock" | "cardiogenic-shock" | "anaphylaxis"
  | "bradycardia-poor-perfusion" | "svt-stable" | "svt-unstable" | "vf-pvt-arrest" | "asystole-pea-arrest" | "post-rosc-care";

type Stage = StepStage<PalsAction>;
type Def = StepScenarioDef<PalsAction, PalsScenarioId>;

const NAMING_NOT_NEEDED = "Naming the rhythm is for the rhythm check in an arrest. Look at the child first.";

/** Care after the pulse returns, run on from an arrest: airway, breathing and oxygen targets, circulation, brain. */
const pcacStages = (): Stage[] => [
  { id: "pcac_air", title: "Post-arrest care: airway", intro: "A pulse is back and the child is not yet awake. The tube you placed is still in: it is his airway, so no other airway device is needed.", needs: [R("sec", "Confirm the tube position and secure it", ["secure_tube"], "You confirm the tube with the capnography trace, check the depth at the teeth and tie it securely.")], cues: [{ after: 3, text: "A tube that moves now would cost the child the airway." }] },
  { id: "pcac_breath", title: "Post-arrest care: breathing and oxygen", intro: "The child is being bagged on high oxygen and the saturation reads 100%. Targets: oxygen saturation 94 to 99%, end-tidal and arterial carbon dioxide 35 to 45 mmHg.", needs: [R("o2", "Adjust the oxygen to the target", ["titrate_o2"], "You turn the oxygen down until the saturation sits between 94 and 98%."), R("vent", "Ventilate to a normal carbon dioxide", ["normal_ventilation"], "One breath every 2 to 3 seconds. The end-tidal carbon dioxide settles at about 40 mmHg and a blood gas is sent.")], cues: [{ after: 3, text: "The saturation is 100% on high oxygen and the team is bagging fast." }] },
  { id: "pcac_circ", title: "Post-arrest care: circulation", intro: "The blood pressure is 78/40 and the hands are cool.", needs: [R("bp", "Treat the low blood pressure", ["treat_bp"], "You give a measured fluid bolus and start an infusion. The blood pressure rises to 100/60.")], cues: [{ after: 3, text: "The blood pressure is falling." }] },
  { id: "pcac_dis", title: "Post-arrest care: brain and temperature", intro: "The child is not responding. The temperature is 36.0 °C.", needs: [R("avpu", "Check consciousness and pupils", ["check_avpu"], "The child responds only to pain; both pupils react."), R("temp", "Keep the temperature normal", ["temp_control"], "You cover him with a blanket and aim for 36 to 37.5 °C, and treat any fever.")], cues: [{ after: 3, text: "You have not checked the neurological state." }] },
];

const GENERIC_NOT_NEEDED: Partial<Record<PalsAction, string>> = {
  secure_tube: "There is no tube to secure yet.",
  name_vf: NAMING_NOT_NEEDED, name_pea: NAMING_NOT_NEEDED, name_asystole: NAMING_NOT_NEEDED, name_sinus: NAMING_NOT_NEEDED,
  shock_2j: "This child has a pulse. A shock is not the treatment here.",
  shock_4j: "This child has a pulse. A shock is not the treatment here.",
  amiodarone: "This is not a shockable arrest.",
  compressions_15_2: "This child has a pulse and adequate perfusion for now. Compressions are not needed.",
  resume_cpr: "There is no CPR to resume.",
  check_rhythm: "Look at the child first. The monitor does not tell you how to treat.",
  adenosine: "There is no fast narrow rhythm to treat here.",
  sync_cardioversion: "There is no unstable rhythm that needs cardioversion here.",
  vagal: "That is for a fast narrow-complex rhythm and does not apply.",
  atropine: "Atropine is not what this child needs now.",
};

/** The first three steps are the same in every situation. Only the patient's story changes. */
const open = (scene: string, safe: string, help: string, found: string, bp: string): Stage[] => [
  { id: "scene", title: "Scene", intro: scene, needs: [R("safe", "Check the scene is safe", ["scene_safety"], safe)], cues: [{ after: 3, text: "The parent is holding the child and looking at you, waiting." }] },
  { id: "help", title: "Stimulate and call for help", intro: help, needs: [R("stim", "Stimulate and assess the response", ["stimulate"], found), R("call", "Call for the resuscitation team", ["call_team"], "A nurse presses the emergency bell and calls the team. They are coming.")], cues: [{ after: 3, text: "The nurse asks: “Shall I call someone?”" }] },
  { id: "look", title: "Breathing and pulse", intro: "The team is on its way. You now look at the chest and feel for the pulse.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], bp)], cues: [{ after: 3, text: "Seconds pass and you do not yet know whether there is a pulse." }] },
];

const monitor = (response: string): Stage["needs"][number] => R("mon", "Attach the monitor", ["attach_monitor"], response);

export const PALS_SCENARIOS: readonly Def[] = [
  {
    id: "severe-asthma",
    title: "Severe wheeze in a 6-year-old",
    subtitle: "A girl of about 20 kg is brought in breathing hard. She is sitting forward on her mother's lap.",
    guidelines: ["AHA PALS 2020/2025 (lower airway obstruction): oxygen to keep the saturation 94% or more, repeated inhaled short-acting bronchodilator, add ipratropium and a systemic steroid early in severe attacks, IV magnesium if the child is not responding; reassess after each step and prepare for failure."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { bag_mask: "She is breathing herself. Bag-mask ventilation is for a child who is not breathing adequately.", neb_epi: "Nebulised epinephrine is for upper airway swelling. Her problem is in the small airways.", fluid_20: "She is not in shock. A fluid bolus is not the treatment." },
    harmful: { antihistamine: "An antihistamine does nothing for an asthma attack and delays the treatment that works." },
    stages: [
      ...open("A mother rushes in carrying her daughter. The girl is sitting upright, leaning forward and struggling to say a few words. The room is calm.", "The room is safe. You kneel in front of her.", "The girl is awake and frightened. Her mother is beside her.", "She looks at you and nods. She cannot speak more than two or three words without a breath.", "She is breathing fast with her ribs pulling in. You hear a high wheeze on the breath out. You feel a fast, strong pulse."),
      { id: "airway", title: "Airway", intro: "She is breathing fast and talking in short phrases. She is clinging to her mother.", needs: [R("air", "Keep her calm in the position of comfort", ["position_comfort"], "She stays upright on her mother's lap. Her airway is open: she is talking and wheezing, with no stridor.")], cues: [{ after: 3, text: "She starts to cry and her breathing gets worse." }] },
      { id: "breathing", title: "Breathing", intro: "Her saturation reads 89%. She is using her neck muscles. You hear wheeze all over the chest.", needs: [R("o2", "Give oxygen", ["oxygen"], "You give oxygen by mask with a reservoir. Her saturation rises to 94%."), R("salb", "Give a bronchodilator", ["salbutamol"], "Salbutamol is given through a spacer and mask. The wheeze is louder because air is moving, but she is still working hard."), R("ipra", "Add ipratropium", ["ipratropium"], "You add ipratropium to the nebuliser."), R("ster", "Give a steroid", ["steroid"], "She takes a dose of a steroid by mouth.")], cues: [{ after: 3, text: "She is getting more tired and her wheeze is becoming quieter." }], worsenAfter: { idle: 6, to: "tiring", text: "She is becoming exhausted. The wheeze fades and her breathing is slower than before." } },
      { id: "circ", title: "Circulation", intro: "Her heart rate is 150 after the salbutamol. Her hands are warm and the capillary refill is 2 seconds. You are about to move to the next treatment if she does not improve.", needs: [R("iv", "Get IV access", ["iv_io"], "A cannula is in place and secured. You send a glucose sample at the same time.")], cues: [{ after: 3, text: "She is still working hard to breathe." }] },
      { id: "review", title: "Reassess", intro: "Twenty minutes have passed since the first treatment. Her saturation is 92% on oxygen. She still has wheeze and a short phrase of speech.", needs: [R("mg", "Add IV magnesium for a poor response", ["magnesium"], "Magnesium is given over 20 minutes. Her breathing begins to ease."), R("re", "Reassess", ["reassess"], "Breathing rate is 32, saturation 95%, she can say a sentence. You continue observation and prepare to move her to the high-dependency area.")], cues: [{ after: 3, text: "She is not improving enough." }] },
      { id: "tiring", title: "Tiring", intro: "She is silent, drowsy and her chest hardly moves. The saturation is falling.", needs: [R("bag", "Support her breathing with a bag and mask", ["bag_mask"], "You ventilate slowly with a bag and mask on 100% oxygen. Her chest rises and her colour improves."), R("exp", "Call the airway expert", ["advanced_airway"], "The most experienced airway person is called and starts to prepare.")] },
      { id: "handover", title: "Handover", intro: "The team has arrived and she is more settled.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the story, the findings, the treatment and her response, with times.")] },
    ],
    branchStages: ["tiring"],
  },
  {
    id: "croup-stridor",
    title: "Barking cough and noisy breathing at night",
    subtitle: "A 2-year-old boy of about 12 kg wakes with a harsh cough and a noise on breathing in.",
    guidelines: ["AHA PALS 2020/2025 (upper airway obstruction): keep the child calm, give oxygen if hypoxic, nebulised epinephrine for stridor at rest and a systemic steroid; avoid anything that distresses the child or examines the throat; call for expert airway help early."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { salbutamol: "The noise is in the upper airway, not wheeze from the small airways. Salbutamol will not help.", fluid_20: "He is not in shock." },
    harmful: { inspect_throat: "Looking in the throat of a child with stridor can cause sudden complete obstruction.", lie_flat: "Laying him flat can worsen the obstruction." },
    stages: [
      ...open("A father carries his son into the emergency room. The boy is on his father's shoulder, coughing like a seal and making a harsh noise each time he breathes in.", "The room is safe. You keep your voice low.", "The boy is awake and clings to his father.", "He cries when you approach, and his cry is hoarse.", "He is breathing fast. There is a harsh noise when he breathes in, even when he is quiet. His chest pulls in under the ribs. His pulse is fast and strong."),
      { id: "airway", title: "Airway", intro: "He has a harsh noise on every breath in, even at rest. He is drooling a little but he is not choking.", needs: [R("air", "Keep him calm on his father's lap", ["position_comfort"], "He settles a little against his father. The noise is still there but his breathing is steadier.")], cues: [{ after: 3, text: "He starts crying and the noise gets louder." }] },
      { id: "breathing", title: "Breathing", intro: "His saturation is 93% in air. He is working hard on each breath in.", needs: [R("o2", "Give oxygen without upsetting him", ["oxygen"], "You hold the oxygen close to his face (blow-by) while he sits on his father's lap. The saturation climbs to 96%."), R("epi", "Treat the swelling with nebulised epinephrine", ["neb_epi"], "He breathes the nebulised epinephrine on his father's lap. The noise at rest begins to fade within minutes."), R("ster", "Give a steroid", ["steroid"], "He is given a dose of dexamethasone by mouth.")], cues: [{ after: 3, text: "He is getting tired and the noise is increasing." }], worsenAfter: { idle: 6, to: "failing", text: "He becomes quiet and limp. His noisy breathing is fading, but his chest is moving less." } },
      { id: "mon", title: "Observe", intro: "The stridor at rest has gone. He still has a barking cough. His saturation is 97%.", needs: [monitor("The monitor is attached while he sits with his father. Saturation 97%."), R("re", "Reassess", ["reassess"], "He is calm, drinking, with no stridor at rest. You watch him for the next hours in case it returns.")] },
      { id: "failing", title: "Tiring", intro: "He is drowsy and his chest is moving poorly. The saturation is 85%.", needs: [R("bag", "Support his breathing with a bag and mask", ["bag_mask"], "You give gentle breaths with a bag and mask on 100% oxygen. The chest rises and his colour improves."), R("exp", "Call the airway expert", ["advanced_airway"], "The most experienced airway person is called to the bedside.")] },
      { id: "handover", title: "Handover", intro: "The doctor has arrived.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the story, the findings, the treatment and the response.")] },
    ],
    branchStages: ["failing"],
  },
  {
    id: "septic-shock",
    title: "Hot, floppy and not feeding",
    subtitle: "A 3-year-old girl of about 14 kg has had fever for two days. She is quiet and drowsy.",
    guidelines: ["AHA PALS 2020/2025 (septic shock): recognise early, check glucose, give isotonic fluid 10 to 20 mL/kg in small aliquots and reassess after each for improvement or overload, start antibiotics within the first hour, and start epinephrine if shock persists after fluid. In facilities with limited intensive care (FEAST), use the smaller aliquots and reassess carefully."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { epi_infusion: "Start with fluid and antibiotics. Epinephrine is for shock that persists after fluid.", fluid_small: "She is not in heart failure. A small bolus is not enough; give 10 to 20 mL/kg and reassess.", salbutamol: "There is no wheeze here." },
    stages: [
      ...open("A mother carries in her daughter. The girl is hot and floppy in her arms. She has had a fever for two days and stopped drinking.", "The room is safe.", "The girl is lying limp on the couch. Her mother is frightened.", "She opens her eyes when you pinch her finger and then closes them. She does not speak.", "She is breathing fast but not struggling. Her pulse is fast and weak. Her hands are cool."),
      { id: "airway", title: "Airway and breathing", intro: "Her airway is open and her breathing is fast and shallow. The saturation is 93%.", needs: [R("o2", "Give oxygen", ["oxygen"], "Oxygen is given by mask with a reservoir. The saturation rises to 98%.")], cues: [{ after: 3, text: "She looks greyer and less responsive." }] },
      { id: "circ", title: "Circulation", intro: "Her heart rate is 170. The pulse in her wrist is weak. Her capillary refill is 5 seconds. The blood pressure is 80/45.", needs: [monitor("Monitor on: heart rate 170, saturation 98%, blood pressure 80/45."), R("iv", "Get IV or IO access", ["iv_io"], "After one failed cannula, an IO needle is placed in the shin. Blood is taken for culture and glucose."), R("glu", "Check the glucose", ["glucose_check"], "Her blood glucose is 2.1 mmol/L. It is low.")], cues: [{ after: 3, text: "Her cold hands are turning mottled." }] },
      { id: "treat", title: "Treat shock", intro: "She is in shock with a low glucose. Her hands are cold and her pulse is weak.", needs: [R("dex", "Treat the low glucose", ["dextrose"], "She is given 10% dextrose and the glucose rises to 5.6 mmol/L."), R("fl", "Give a fluid bolus", ["fluid_20"], "You give a bolus of isotonic fluid and recheck. Her heart rate falls to 150 and the refill is 4 seconds."), R("abx", "Give antibiotics", ["antibiotics"], "Broad-spectrum antibiotics are given within the hour after the culture is taken.")], cues: [{ after: 3, text: "She is still drowsy, and each minute counts for the antibiotic." }] },
      { id: "reassess", title: "Reassess", intro: "After the first bolus she is a little better but her hands are still cool and the refill is 4 seconds. Her chest is clear and her liver is not enlarged.", needs: [R("re", "Reassess before giving more", ["reassess"], "Lungs clear, no new crackles, liver edge normal: no sign of overload. She needs more support."), R("f2", "Give a second bolus", ["fluid_20"], "A second bolus is given and rechecked. Her perfusion improves and the pulse is stronger.")], cues: [{ after: 3, text: "She is still showing signs of shock." }] },
      { id: "escalate", title: "Escalate", intro: "She is better but needs intensive care support.", needs: [R("ex", "Arrange transfer to paediatric intensive care", ["cause_and_transfer"], "You phone the intensive care team and prepare for transfer."), R("hand", "Hand over clearly", ["handover"], "You hand over the history, findings, glucose, fluid given, antibiotic time and response.")] },
    ],
  },
  {
    id: "hypovolaemic-shock",
    title: "Severe diarrhoea and vomiting",
    subtitle: "A 10-month-old boy of about 8 kg is brought in after three days of watery stools.",
    guidelines: ["AHA PALS 2020/2025 (hypovolaemic shock): isotonic fluid 10 to 20 mL/kg boluses with reassessment after each; check glucose; look for the cause. WHO: start oral rehydration as soon as the child can take it."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { epi_infusion: "He needs volume first. An infusion is for shock that persists after fluid.", antibiotics: "Antibiotics are not the first priority for dehydration from gastroenteritis.", fluid_small: "He is not in heart failure. He needs a full 10 to 20 mL/kg bolus." },
    stages: [
      ...open("A grandmother rushes in with a baby wrapped in a blanket. He has been vomiting and passing watery stool for three days and will not suckle.", "The room is safe.", "The baby lies still on the couch.", "He barely moves when you stimulate him. His eyes are sunken and he has no tears.", "He is breathing deeply and fast. His pulse is very fast and weak. His hands and feet are cold."),
      { id: "airway", title: "Airway and breathing", intro: "His breathing is deep and fast but the airway is open. The saturation is 97%.", needs: [R("o2", "Give oxygen", ["oxygen"], "You give oxygen by mask. The saturation stays 98%.")], cues: [{ after: 3, text: "He seems to be sinking into the couch." }] },
      { id: "circ", title: "Circulation", intro: "His heart rate is 190. The refill is 5 seconds. The fontanelle is sunken. The skin pinch goes back very slowly.", needs: [R("iv", "Get IV or IO access", ["iv_io"], "After two tries, an IO needle is placed. Blood is taken for glucose and electrolytes."), R("glu", "Check the glucose", ["glucose_check"], "The blood glucose is 2.8 mmol/L.")], cues: [{ after: 3, text: "His feet are cold and mottled." }] },
      { id: "treat", title: "Treat shock", intro: "He is in hypovolaemic shock with a low-normal glucose.", needs: [R("fl", "Give an isotonic fluid bolus", ["fluid_20"], "You give a bolus. His heart rate falls to 165 and his hands feel warmer."), R("dex", "Treat the low glucose", ["dextrose"], "He gets 10% dextrose and the glucose rises to 5 mmol/L.")], cues: [{ after: 3, text: "He is no better and his skin is mottled." }] },
      { id: "re", title: "Reassess", intro: "After the bolus he is a bit better but still has a weak pulse. His chest is clear.", needs: [R("re", "Reassess", ["reassess"], "Heart rate 150, refill 3 seconds, lungs clear. He needs another bolus."), R("f2", "Repeat the bolus", ["fluid_20"], "A second bolus is given. His pulse is strong and his hands are warm. He passes urine.")] },
      { id: "handover", title: "Handover", intro: "He is more alert and is crying.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the story, the fluid given, the glucose and the response, and plan oral and IV rehydration.")] },
    ],
  },
  {
    id: "cardiogenic-shock",
    title: "Breathless, pale and sweaty after a cold",
    subtitle: "A 7-year-old boy of about 22 kg is breathless a week after a flu-like illness. He cannot lie flat.",
    guidelines: ["AHA PALS 2020/2025 (cardiogenic shock): the heart is the problem. Give oxygen, treat with small fluid aliquots only if no signs of overload and reassess after each, start an inotrope early and involve cardiology or intensive care. Large rapid boluses can precipitate pulmonary oedema."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { antibiotics: "Antibiotics are not the first priority for this child. His heart is failing.", salbutamol: "He is not wheezing; his breathlessness comes from the lungs filling with fluid." },
    harmful: { fluid_20: "A large rapid bolus into a failing heart can fill the lungs with fluid and make him much worse." },
    stages: [
      ...open("A father supports his son, who is pale and sitting up. He has been breathless since the morning and sweating while resting.", "The room is safe.", "The boy is awake and looks very tired.", "He answers in single words. He says his belly hurts and he feels sick.", "He is breathing fast with ribs pulling in. His pulse is fast and weak. Hands are cold and clammy."),
      { id: "airway", title: "Airway and breathing", intro: "He is sitting up. There are fine crackles at both lung bases. The saturation is 88%.", needs: [R("pos", "Keep him sitting upright", ["position_comfort"], "He stays upright on the bed. He breathes more easily."), R("o2", "Give oxygen", ["oxygen"], "Oxygen is given by mask. The saturation rises to 94%.")], cues: [{ after: 3, text: "His saturation is falling and he is more breathless." }] },
      { id: "circ", title: "Circulation", intro: "His heart rate is 160. The refill is 4 seconds. The liver edge is 4 cm below the ribs. You hear a gallop. The blood pressure is 85/50.", needs: [monitor("Heart rate 160, saturation 94%, blood pressure 85/50."), R("iv", "Get IV access", ["iv_io"], "A cannula is placed. Blood is taken for glucose and troponin."), R("glu", "Check the glucose", ["glucose_check"], "The glucose is 5.2 mmol/L.")], cues: [{ after: 3, text: "He is getting more breathless." }] },
      { id: "treat", title: "Treat the heart failure", intro: "He is in shock from a weak heart. His lungs are filling with fluid.", needs: [R("inf", "Start an inotrope infusion and call for help from intensive care", ["epi_infusion"], "An epinephrine infusion is started. His blood pressure rises to 95/55 and his hands feel warmer."), R("icu", "Arrange urgent transfer to paediatric intensive care", ["cause_and_transfer"], "You call the intensive care and cardiology team and prepare for transfer.")], cues: [{ after: 3, text: "His blood pressure is falling." }] },
      { id: "re", title: "Reassess", intro: "He is more stable on the infusion.", needs: [R("re", "Reassess", ["reassess"], "Saturation 96%, heart rate 150, lungs unchanged, blood pressure holding. You stay with him until the transfer team arrives.")] },
      { id: "handover", title: "Handover", intro: "The transfer team has arrived.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the story, the findings, the infusion and the response.")] },
    ],
  },
  {
    id: "anaphylaxis",
    title: "Swelling and wheeze after a meal",
    subtitle: "A 9-year-old girl of about 28 kg has hives and a swollen lip within minutes of eating peanuts.",
    guidelines: ["AHA PALS 2020/2025 (anaphylaxis): IM epinephrine 0.01 mg/kg into the mid-outer thigh is first and is repeated every 5 to 15 minutes if needed; then oxygen, airway support, fluid for hypotension, and bronchodilator for wheeze. Antihistamines and steroids are second line only."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { steroid: "A steroid does not help in the first minutes. Epinephrine comes first.", antihistamine: "An antihistamine does not stop swelling or shock. Epinephrine comes first; an antihistamine is second line, after it." },
    stages: [
      ...open("A teacher carries a girl into the room. She has red blotches all over, her lip is swollen and she is coughing. She ate a biscuit with peanuts five minutes ago.", "The room is safe.", "The girl is awake and frightened and holding her throat.", "She tells you her throat feels tight and she cannot swallow.", "She is breathing fast with a wheeze and a hoarse voice. Her pulse is fast and weak. Her skin is warm and covered in raised hives."),
      { id: "epi", title: "Treat the cause now", intro: "She is swelling, wheezing and her pulse is weak. Each minute makes it worse.", needs: [R("epi", "Give epinephrine into the thigh", ["im_epi"], "Epinephrine is given into the outer thigh. Within a minute the wheeze eases a little and the tightness is less.")], cues: [{ after: 2, text: "Her voice is getting more hoarse and her lip is bigger." }], worsenAfter: { idle: 5, to: "worse", text: "Her voice is gone and she is gasping. Her lips are turning blue." } },
      { id: "airway", title: "Airway and breathing", intro: "Her lip and tongue are swollen. She is breathing fast with a wheeze. The saturation is 91%.", needs: [R("o2", "Give oxygen", ["oxygen"], "Oxygen is given by mask with a reservoir. The saturation rises to 97%."), R("sal", "Treat the wheeze", ["salbutamol"], "Salbutamol is given through a mask. The wheeze eases.")], cues: [{ after: 3, text: "She is struggling to breathe." }] },
      { id: "circ", title: "Circulation", intro: "Her heart rate is 150 and her blood pressure is 70/40.", needs: [R("pos", "Lay her flat with her legs raised", ["lie_flat"], "She lies flat with her legs on a pillow. Her colour improves a little."), R("iv", "Get IV access", ["iv_io"], "A cannula is placed."), R("fl", "Give a fluid bolus for the low blood pressure", ["fluid_20"], "A bolus is given. Her blood pressure rises to 95/60.")], cues: [{ after: 3, text: "Her blood pressure is falling." }] },
      { id: "re", title: "Reassess and repeat", intro: "Ten minutes after the first dose she is breathing better, but her voice is still hoarse and the hives are still there.", needs: [R("re", "Reassess", ["reassess"], "Saturation 97%, wheeze mild, heart rate 130, blood pressure 95/60. The swelling has not gone."), R("ep2", "Repeat the epinephrine", ["im_epi"], "A second dose is given in the other thigh. Her voice starts to return."), R("ant", "Now add an antihistamine as second-line treatment", ["antihistamine"], "She is given an antihistamine for the itching and hives.")], cues: [{ after: 3, text: "Her breathing is getting worse again." }] },
      { id: "handover", title: "Handover", intro: "She is stable and sitting up.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the allergen, the times of epinephrine, the treatment and the response, and arrange observation for several hours.")] },
      { id: "worse", title: "Critical", intro: "She is gasping, blue and weak. Her pulse is faint.", needs: [R("epi", "Give epinephrine into the thigh at once", ["im_epi"], "You give epinephrine into the thigh now. She starts breathing a little more freely."), R("bag", "Support her breathing with a bag and mask", ["bag_mask"], "You ventilate with a bag and mask on 100% oxygen. Her chest rises."), R("adv", "Call for the airway expert", ["advanced_airway"], "The most experienced airway person is called.")] },
    ],
    branchStages: ["worse"],
  },
  {
    id: "bradycardia-poor-perfusion",
    title: "Floppy baby with a slow heart",
    subtitle: "A 4-month-old girl of about 6 kg has been struggling with a chest infection for two days. She is becoming limp.",
    guidelines: ["AHA PALS 2020/2025 (bradycardia with a pulse): in children the usual cause is hypoxia, so open the airway, give oxygen and ventilate first. If the heart rate stays under 60 with poor perfusion despite effective oxygenation and ventilation, start compressions and give epinephrine. Atropine is for increased vagal tone or AV block. Do not shock a child who has a pulse."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { atropine: "Hypoxia is the cause. Atropine will not fix it. Oxygenate and ventilate first.", fluid_20: "She is not hypovolaemic. Oxygenation and ventilation come first." },
    harmful: { sync_cardioversion: "A shock is not the treatment for a slow heart rate.", adenosine: "Adenosine slows the heart even more. It is for fast rhythms." },
    stages: [
      ...open("A mother brings in her baby, who has been breathing fast for two days. Now she is limp and does not take the breast.", "The room is safe.", "The baby lies limp in her mother's arms.", "She does not respond to the voice. She moans weakly when you rub her chest.", "She is gasping with a slow, shallow breath. You feel a slow pulse at the arm, about 50 a minute. She is pale and cold."),
      { id: "airway", title: "Airway and breathing", intro: "The baby's lips are blue. She is breathing slowly and shallowly. The monitor is not on yet.", needs: [R("open", "Open the airway and clear the mouth", ["open_airway"], "You gently tilt her head to the sniffing position and clear secretions. The airway is open."), R("bag", "Support her breathing with a bag and mask on oxygen", ["bag_mask"], "You ventilate with oxygen, one breath every 2 to 3 seconds. The chest rises and her colour starts to pink.")], cues: [{ after: 3, text: "Her heart is slowing and her lips are bluer." }], worsenAfter: { idle: 5, to: "arrest-risk", text: "Her heart rate has fallen under 40 and she has no breathing effort." } },
      { id: "circ", title: "Circulation", intro: "After a minute of good ventilation, her colour is better but the heart rate is still 50 and the hands are cold. You feel a weak pulse. The refill is 5 seconds.", needs: [monitor("Heart rate 50, saturation 97% on oxygen, blood pressure low."), R("cpr", "Start compressions", ["compressions_15_2"], "You start compressions with two fingers or two thumbs; a second rescuer gives breaths at 15:2."), R("epi", "Give epinephrine", ["epinephrine_iv"], "You get IO access and give epinephrine. Within a minute, the heart rate rises to 130 and the pulse is stronger.")], cues: [{ after: 3, text: "Her heart rate is below 60 with poor circulation." }] },
      { id: "re", title: "Reassess", intro: "The heart rate is 130 and her hands are warm.", needs: [R("re", "Reassess", ["reassess"], "Saturation 98%, heart rate 140, refill 2 seconds. She is moving her arms."), R("glu", "Check the glucose", ["glucose_check"], "The glucose is 3.9 mmol/L. It is acceptable.")] },
      { id: "handover", title: "Handover", intro: "The intensive care team has arrived.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the story, the heart rate, the airway and breathing support, the epinephrine and the response.")] },
      { id: "arrest-risk", title: "Critical", intro: "Her heart rate is under 40 and she has no breathing effort. Her skin is grey.", needs: [R("cpr", "Start compressions at once", ["compressions_15_2"], "Compressions begin with breaths at 15:2."), R("epi", "Give epinephrine", ["epinephrine_iv"], "Epinephrine is given IO. Her heart rate rises slowly.")] },
    ],
    branchStages: ["arrest-risk"],
  },
  {
    id: "svt-stable",
    title: "Racing heart in a 10-year-old",
    subtitle: "A 10-year-old girl of about 30 kg feels her heart racing while playing. She is pale but talking.",
    guidelines: ["AHA PALS 2020/2025 (stable supraventricular tachycardia): confirm a regular narrow rhythm with a pulse and good perfusion, try vagal manoeuvres, then adenosine 0.1 mg/kg rapid push (maximum 6 mg), repeated at 0.2 mg/kg (maximum 12 mg) if needed; seek expert help."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { sync_cardioversion: "She is stable. Cardioversion is for a child who is unstable or when drugs fail.", fluid_20: "She is not in shock." },
    harmful: { shock_2j: "An unsynchronised shock in a child with a pulse can cause a dangerous rhythm." },
    stages: [
      ...open("A girl has stopped her game and sits on the bench. She says her heart is going very fast and she feels dizzy. The teacher brings her to the clinic.", "The room is safe.", "The girl is awake and a little scared.", "She answers all your questions. She says her heart started suddenly.", "She is breathing normally. Her pulse is too fast to count, over 200. She is pale but warm."),
      { id: "assess", title: "Airway, breathing and circulation", intro: "She is awake and breathing without trouble. The pulse is very fast and regular.", needs: [R("o2", "Attach the monitor and read the rhythm", ["attach_monitor"], "The monitor shows a heart rate of 220, saturation 98%, blood pressure 100/60. The rhythm is regular and narrow. She is stable."), R("iv", "Get IV access", ["iv_io"], "A cannula is placed in the arm.")], cues: [{ after: 3, text: "Her heart is still racing." }] },
      { id: "vagal", title: "First treatment", intro: "She is stable with a regular fast rhythm.", needs: [R("vag", "Try a vagal manoeuvre", ["vagal"], "She blows through a straw. The heart rate does not change.")], cues: [{ after: 3, text: "The rhythm continues unchanged." }] },
      { id: "drug", title: "Next treatment", intro: "The vagal manoeuvre did not work.", needs: [R("ade", "Give adenosine rapidly with a flush", ["adenosine"], "You give adenosine and flush at once. After a few seconds on the monitor she pauses, then the heart rate falls to 100 with a normal rhythm.")], cues: [{ after: 3, text: "She is still tachycardic and anxious." }] },
      { id: "re", title: "Reassess", intro: "Her heart rate is 100 and regular. She says she feels better.", needs: [R("re", "Reassess", ["reassess"], "Heart rate 98, blood pressure 105/65, saturation 99%. She is awake and comfortable.")] },
      { id: "handover", title: "Handover", intro: "She is stable and will be seen by cardiology.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the rhythm, the treatment and the response.")] },
    ],
  },
  {
    id: "svt-unstable",
    title: "Baby with a very fast heart, poor colour",
    subtitle: "A 3-month-old boy of about 5 kg has been unwell since the morning. He is pale, sweaty and feeds poorly.",
    guidelines: ["AHA PALS 2020/2025 (unstable SVT): if IV or IO access is immediately available, adenosine is reasonable, but do not delay synchronised cardioversion 0.5 to 1 J/kg (2 J/kg if it fails) in a child with poor perfusion, low blood pressure or reduced consciousness."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { vagal: "He has poor perfusion. A vagal manoeuvre must not delay treatment.", fluid_20: "A large bolus is not the treatment for the rhythm, and he may be in heart failure." },
    harmful: { shock_2j: "An unsynchronised shock in a baby with a pulse can cause a dangerous rhythm. Use a synchronised shock.", atropine: "Atropine would speed his heart more." },
    stages: [
      ...open("A father brings in a baby who has been pale and sweaty since morning and has not fed for six hours. The baby is breathing fast and is difficult to console.", "The room is safe.", "The baby is quiet and pale.", "He responds only weakly to your touch.", "He is breathing fast. His pulse is too fast to count, over 250. His hands and feet are cold."),
      { id: "assess", title: "Airway, breathing and circulation", intro: "He is pale, breathing fast and his liver is enlarged. The refill is 4 seconds.", needs: [R("o2", "Give oxygen", ["oxygen"], "Oxygen is given. The saturation reads 96%."), monitor("The monitor shows a heart rate of 260, regular and narrow. The blood pressure is 60/30. He has poor perfusion.")], cues: [{ after: 3, text: "He is growing more limp." }] },
      { id: "treat", title: "Treat the rhythm", intro: "He has a fast, regular, narrow rhythm with poor perfusion and a low blood pressure. He is unstable.", needs: [R("treat", "Treat with a drug or cardioversion at once", ["adenosine", "sync_cardioversion"], "The rhythm is treated and the monitor changes. After a pause, a normal rhythm returns at 150.")], cues: [{ after: 3, text: "He is getting worse by the minute." }] },
      { id: "re", title: "Reassess", intro: "The heart rate is 150 and regular. His hands are pink and warm.", needs: [R("re", "Reassess", ["reassess"], "Blood pressure 80/50, saturation 99%, refill 2 seconds."), R("glu", "Check the glucose", ["glucose_check"], "The glucose is 4.5 mmol/L.")] },
      { id: "handover", title: "Handover", intro: "The paediatric cardiology team is on its way.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the rhythm, treatment and response, and arrange transfer.")] },
    ],
  },
  {
    id: "vf-pvt-arrest",
    title: "Collapse on the ward: shockable rhythm",
    subtitle: "A 12-year-old boy of about 40 kg with a heart condition collapses on the ward during a visit.",
    guidelines: ["AHA PALS 2020/2025 (VF and pulseless VT): start CPR, defibrillate at 2 J/kg, resume CPR for 2 minutes, then 4 J/kg or more; epinephrine 0.01 mg/kg after the second shock and every 3 to 5 minutes; amiodarone 5 mg/kg for refractory VF/pVT; treat reversible causes."],
    notNeeded: { ...GENERIC_NOT_NEEDED, name_vf: undefined, name_pea: undefined, name_asystole: undefined, name_sinus: undefined, secure_tube: undefined, shock_2j: undefined, shock_4j: undefined, amiodarone: undefined, resume_cpr: undefined, compressions_15_2: undefined, check_rhythm: undefined },
    poor: { name_pea: "Not PEA. PEA has organised complexes. This trace is a chaotic wavy line with no organised complexes.", name_asystole: "Not asystole. Asystole is a flat line. This line is not flat: it is chaotic.", name_sinus: "Not a normal rhythm. There are no organised complexes, only a chaotic wavy line, and the child has no pulse.", compressions_15_2: "Compressions are already going; do not start them again. Once an advanced airway is in, breaths are given every 2 to 3 seconds without stopping compressions.", reposition_tube: "The trace shows the tube is in the right place. Taking out a tube that is correctly placed wastes time and risks losing the airway.", coach_cpr: "Compressions are already going. Coach them only when the trace is low; the trace here is flat or normal.",  sync_cardioversion: "He has no pulse and a shockable rhythm. Use an unsynchronised shock." },
    harmful: { adenosine: "Adenosine is not for cardiac arrest and wastes time." },
    stages: [
      { id: "scene", title: "Scene", intro: "You are on the ward when a boy of 12 falls from his chair and lies on the floor. His mother screams. Nothing dangerous is nearby.", needs: [R("safe", "Check the scene is safe", ["scene_safety"], "The floor is clear and the area is safe.")] },
      { id: "help", title: "Stimulate and call for help", intro: "He is on his back and does not move.", needs: [R("stim", "Stimulate and assess the response", ["stimulate"], "You tap and shout. He does not respond."), R("call", "Call the resuscitation team", ["call_team"], "The arrest bell is rung and the team is on its way with the defibrillator."), R("trolley", "Ask for the trolley and defibrillator", ["bring_trolley"], "A nurse runs to fetch the trolley and the defibrillator.")], cues: [{ after: 3, text: "The nurse asks: “What do you need me to do?”" }] },
      { id: "look", title: "Breathing and pulse", intro: "He is on the floor. His chest is not moving.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "In 8 seconds you see only an occasional gasp and feel no pulse. He is in cardiac arrest.")], cues: [{ after: 3, text: "His lips are turning blue." }] },
      { id: "cpr", title: "CPR", intro: "He has no pulse. You are kneeling beside him and a nurse is next to you.", needs: [R("cpr", "Start compressions", ["compressions_15_2"], "Compressions begin at the lower half of the breastbone, about 5 cm deep, 100 to 120 a minute. A second rescuer gives breaths at 15:2.")], cues: [{ after: 3, text: "Without compressions his brain is not getting any blood." }] },
      { id: "monitor", title: "Monitor and rhythm", intro: "The defibrillator has arrived. CPR is ongoing.", needs: [monitor("Pads are on and the rhythm is shown."), R("rhy", "Pause briefly and check the rhythm", ["check_rhythm"], "The monitor shows a chaotic, wavy line with no recognisable complexes. There is no pulse."), R("nm", "Name the rhythm", ["name_vf"], "Correct: ventricular fibrillation, a chaotic line with no organised complexes.")], cues: [{ after: 3, text: "The defibrillator is open next to you." }] },
      { id: "shock1", title: "First shock", intro: "The rhythm is ventricular fibrillation, no pulse.", needs: [R("sh", "Defibrillate at 2 J/kg", ["shock_2j"], "Everyone is clear. The first shock is delivered.")], cues: [{ after: 2, text: "VF is on the screen and the patient is not being treated." }] },
      { id: "cpr2", title: "CPR for two minutes", intro: "The shock has been delivered. He is still pulseless.", needs: [R("res", "Resume compressions at once", ["resume_cpr"], "You restart compressions immediately and continue for 2 minutes."), R("iv", "Get IV or IO access", ["iv_io"], "An IO needle is placed in the shin without stopping compressions.")], cues: [{ after: 2, text: "The AED counts down but no one is compressing." }] },
      { id: "shock2", title: "Second shock", intro: "Two minutes are up. You pause to check the rhythm. It is still VF.", needs: [R("rhy", "Check the rhythm", ["check_rhythm"], "VF remains, no pulse."), R("sh", "Defibrillate at a higher energy", ["shock_4j"], "Everyone is clear. A shock at 4 J/kg is delivered.")], cues: [{ after: 2, text: "VF persists and no one is shocking." }] },
      { id: "drugs", title: "Drugs and CPR", intro: "Compressions are resumed. IO access is in place.", needs: [R("res", "Resume compressions at once", ["resume_cpr"], "Compressions resume without delay."), R("epi", "Give epinephrine", ["epinephrine_iv"], "Epinephrine is given and flushed; the time is written down for the next dose in 3 to 5 minutes.")], cues: [{ after: 2, text: "No drug has been given since the second shock." }] },
      { id: "shock3", title: "Third shock", intro: "Two minutes later, the rhythm is still VF.", needs: [R("rhy", "Check the rhythm", ["check_rhythm"], "VF persists."), R("sh", "Defibrillate again", ["shock_4j"], "A shock is delivered at 4 J/kg or more."), R("res", "Resume compressions at once", ["resume_cpr"], "Compressions continue immediately.")] },
      { id: "airway", title: "Advanced airway", intro: "Compressions are going. The anaesthetist asks whether to secure the airway.", needs: [R("ett", "Place an advanced airway during compressions", ["place_ett"], "A cuffed tube is passed between the cords while compressions carry on. The chest seems to rise."), R("cap", "Attach waveform capnography", ["attach_capnography"], "The sensor is clipped on. The trace shows a good waveform, but the number is low: about 8 mmHg."), R("rate", "Give a breath every 2 to 3 seconds without pausing compressions", ["async_breaths"], "With the tube in, a colleague gives one breath every 2 to 3 seconds and compressions do not stop.")], cues: [{ after: 3, text: "The anaesthetist is still waiting for your answer." }] },
      { id: "quality", title: "Read the trace", intro: "The capnography shows a waveform, but only about 8 mmHg. Compressions have been going for several minutes.", needs: [R("coach", "Coach better compressions and swap the compressor", ["coach_cpr"], "You coach the compressor: harder, 100 to 120 a minute, full recoil. The trace climbs to about 22 mmHg.")], cues: [{ after: 3, text: "A low number during CPR means the blood flow is poor." }] },
      { id: "amio", title: "Refractory VF", intro: "He has had three shocks and the rhythm has not changed.", needs: [R("am", "Give amiodarone", ["amiodarone"], "Amiodarone is given through the IO, followed by a flush."), R("rev", "Look for reversible causes", ["reversible_causes"], "The team checks glucose, potassium, oxygenation, temperature, and looks for tension pneumothorax and tamponade. The glucose and oxygen are normal; the potassium is awaited.")], cues: [{ after: 3, text: "The next shock is due." }] },
      { id: "rosc", title: "Read the trace and check the pulse", intro: "After the amiodarone and the next shock, the capnography jumps from about 22 to about 36 mmHg and keeps climbing.", needs: [R("pulse", "Pause briefly to check the rhythm and the pulse", ["pause_check_pulse"], "You pause for no more than 10 seconds. The line shows an organised rhythm and you feel a pulse. He has a pulse again.")], cues: [{ after: 3, text: "A sudden rise in carbon dioxide is often the first sign the heart has restarted." }] },
      ...pcacStages(),
      { id: "handover", title: "Handover", intro: "He has a pulse and the intensive care team arrives.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the collapse time, rhythm, shocks, drugs, the post-arrest targets and times to the intensive care team.")] },
    ],
  },
  {
    id: "asystole-pea-arrest",
    title: "Collapse after severe dehydration: non-shockable arrest",
    subtitle: "A 2-year-old girl of about 12 kg stops breathing after three days of diarrhoea.",
    guidelines: ["AHA PALS 2020/2025 (asystole and PEA): start CPR, give epinephrine as soon as access is available and repeat every 3 to 5 minutes, do not shock a non-shockable rhythm, and treat reversible causes: hypovolaemia, hypoxia, hypoglycaemia, acidosis, hypo/hyperkalaemia."],
    notNeeded: { ...GENERIC_NOT_NEEDED, name_vf: undefined, name_pea: undefined, name_asystole: undefined, name_sinus: undefined, secure_tube: undefined, compressions_15_2: undefined, resume_cpr: undefined, check_rhythm: undefined },
    poor: { name_vf: "Not VF. VF is a chaotic wavy line with no organised complexes. This trace has organised complexes, and the child has no pulse.", name_asystole: "Not asystole. Asystole is a flat line. This trace has organised complexes, and the child has no pulse.", name_sinus: "Organised complexes alone do not make a normal rhythm: a normal rhythm gives a pulse, and this child has none.", compressions_15_2: "Compressions are already going; do not start them again. Once an advanced airway is in, breaths are given every 2 to 3 seconds without stopping compressions.", reposition_tube: "The trace shows the tube is in the right place. Taking out a tube that is correctly placed wastes time and risks losing the airway.", coach_cpr: "Not yet. A flat line means no gas is coming back, so check the tube before anything else.",  adenosine: "This is not a fast narrow rhythm. Adenosine is not used in arrest.", amiodarone: "Amiodarone is for shockable rhythms. It does not help asystole or PEA." },
    harmful: { shock_2j: "Shocking asystole or PEA does not help and interrupts compressions.", shock_4j: "Shocking asystole or PEA does not help and interrupts compressions." },
    stages: [
      { id: "scene", title: "Scene", intro: "You are the nurse on duty when the mother of a very dehydrated toddler screams. The girl has stopped moving in her arms.", needs: [R("safe", "Check the scene is safe", ["scene_safety"], "The room is safe.")] },
      { id: "help", title: "Stimulate and call for help", intro: "The girl is limp and grey on the bed.", needs: [R("stim", "Stimulate and assess the response", ["stimulate"], "You tap and shout. There is no response."), R("call", "Call the resuscitation team", ["call_team"], "The arrest team is called and is coming."), R("trolley", "Ask for the trolley and defibrillator", ["bring_trolley"], "The trolley arrives.")], cues: [{ after: 3, text: "Her colour is grey and the mother is crying." }] },
      { id: "look", title: "Breathing and pulse", intro: "She is lying limp on the bed and her skin is grey.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "You see no breathing and feel no pulse in 8 seconds.")], cues: [{ after: 3, text: "She is getting greyer." }] },
      { id: "cpr", title: "CPR", intro: "She has no pulse and the team is gathering round.", needs: [R("cpr", "Start compressions", ["compressions_15_2"], "You start compressions at 15:2 with a second rescuer giving breaths with a bag and mask.")], cues: [{ after: 3, text: "Her brain is not getting blood." }] },
      { id: "monitor", title: "Rhythm", intro: "The monitor arrives and the team gathers round her.", needs: [monitor("The leads are on."), R("rhy", "Pause briefly and check the rhythm", ["check_rhythm"], "The monitor shows organised complexes at about 70 a minute. You feel for a pulse: there is none."), R("nm", "Name the rhythm", ["name_pea"], "Correct: pulseless electrical activity (PEA): organised electrical activity but no pulse.")], cues: [{ after: 3, text: "The monitor is on but nobody has looked." }] },
      { id: "epi", title: "Epinephrine early", intro: "The rhythm is not shockable. IO access is needed.", needs: [R("iv", "Get IV or IO access", ["iv_io"], "An IO needle is placed in the shin."), R("epi", "Give epinephrine as soon as access is in", ["epinephrine_iv"], "Epinephrine is given and the time is written down.")], cues: [{ after: 3, text: "Epinephrine is not given yet." }] },
      { id: "cpr2", title: "Continue CPR", intro: "Epinephrine is in. You continue.", needs: [R("res", "Resume compressions at once", ["resume_cpr"], "Compressions continue for 2 minutes.")], cues: [{ after: 2, text: "Compressions have stopped." }] },
      { id: "airway", title: "Advanced airway", intro: "Epinephrine is in and compressions are going. The anaesthetist asks whether to secure the airway.", needs: [R("ett", "Place an advanced airway during compressions", ["place_ett"], "A tube is passed during compressions. The chest seems to rise."), R("cap", "Attach waveform capnography", ["attach_capnography"], "The sensor is clipped on. The monitor shows a flat line at 0 mmHg.")], cues: [{ after: 3, text: "The anaesthetist is waiting for your answer." }] },
      { id: "flat", title: "Read the trace", intro: "The capnography shows a flat line, 0 mmHg, even though her chest seems to rise.", needs: [R("fix", "Pull the tube back and reposition it", ["reposition_tube"], "The tube is pulled back and passed again. A waveform appears, but it is low: about 12 mmHg.")], cues: [{ after: 3, text: "A flat line means no gas is coming back from the lungs." }] },
      { id: "quality", title: "Read the trace again", intro: "The tube is in the right place and the trace shows a waveform, but only about 12 mmHg. Compressions are not producing enough blood flow.", needs: [R("coach", "Coach better compressions and swap the compressor", ["coach_cpr"], "You coach the compressor: harder, 100 to 120 a minute, full recoil, and swap. The trace climbs to about 22 mmHg."), R("rate", "Give a breath every 2 to 3 seconds without pausing compressions", ["async_breaths"], "With the tube in the right place, one breath every 2 to 3 seconds, and compressions do not stop.")], cues: [{ after: 3, text: "A low number during CPR means the blood flow is poor." }] },
      { id: "causes", title: "Reversible causes", intro: "She has no pulse. The cause is probably volume loss.", needs: [R("rev", "Look for reversible causes", ["reversible_causes"], "The team notes: hypovolaemia, low glucose and acidosis are likely. The potassium is awaited."), R("fl", "Give fluid for hypovolaemia", ["fluid_20"], "A fluid bolus is given through the IO."), R("glu", "Check the glucose", ["glucose_check"], "The glucose is 1.8 mmol/L. It is very low."), R("dex", "Treat the low glucose", ["dextrose"], "Dextrose is given and the glucose rises.")], cues: [{ after: 3, text: "The cause has not been treated." }] },
      { id: "rise", title: "Read the trace again", intro: "After treating the causes, the capnography suddenly jumps from about 20 to about 38 mmHg and keeps climbing with a sharp square waveform.", needs: [R("pulse", "Pause briefly to check the rhythm and the pulse", ["pause_check_pulse"], "You pause for no more than 10 seconds. There is an organised rhythm and a pulse you can feel. She has a pulse again.")], cues: [{ after: 3, text: "A sudden rise in carbon dioxide is often the first sign the heart has restarted." }] },
      ...pcacStages(),
      { id: "handover", title: "Handover", intro: "A pulse is felt and the monitor shows a rhythm. She is breathing weakly.", needs: [R("hand", "Hand over clearly", ["handover"], "You report the arrest, the rhythm, drugs and the causes found.")] },
    ],
  },
  {
    id: "post-rosc-care",
    title: "A pulse is back: protect the brain",
    subtitle: "A 5-year-old boy of about 18 kg has just regained a pulse after drowning-related arrest. He is unconscious.",
    guidelines: ["AHA PALS 2020/2025 (post-cardiac arrest care): avoid hypoxaemia and hyperoxaemia (saturation 94 to 99%), ventilate to a normal carbon dioxide level and avoid over-ventilation, treat hypotension, check glucose, avoid fever, look for the cause, and transfer to paediatric intensive care."],
    notNeeded: GENERIC_NOT_NEEDED,
    poor: { fluid_20: "Large boluses without reassessment can cause overload. Treat low blood pressure with measured fluid and an infusion." },
    harmful: { inspect_throat: "This delays care and does not help the unconscious child." },
    stages: [
      { id: "scene", title: "Pulse returns", intro: "After 8 minutes of CPR the monitor shows a rhythm and you feel a pulse. The boy is still unconscious and the bag-mask is in use.", needs: [R("bp", "Check breathing and pulse", ["check_breathing_pulse"], "You feel a pulse at 110. He is breathing weakly and unresponsive.")] },
      { id: "airway", title: "Airway and breathing", intro: "He is unconscious and is being ventilated. The saturation is 100%.", needs: [R("air", "Open and secure the airway with expert help", ["advanced_airway"], "The airway expert secures the airway."), R("o2", "Adjust the oxygen", ["titrate_o2"], "You turn the oxygen down until the saturation is 96%."), R("vent", "Ventilate at a normal rate and volume", ["normal_ventilation"], "You give one breath every 2 to 3 seconds. The chest rises normally.")], cues: [{ after: 3, text: "His saturation is 100% on high oxygen and the team is bagging fast." }] },
      { id: "circ", title: "Circulation", intro: "His heart rate is 125 and the blood pressure is 70/35. His hands are cool.", needs: [R("iv", "Keep IV access and check the glucose", ["glucose_check"], "The glucose is 3.0 mmol/L."), R("dex", "Treat the low glucose", ["dextrose"], "Dextrose is given. The glucose rises."), R("bp", "Treat the low blood pressure", ["treat_bp"], "You give a measured fluid bolus and start an infusion. The blood pressure rises to 90/55.")], cues: [{ after: 3, text: "His blood pressure is falling." }] },
      { id: "dis", title: "Disability and exposure", intro: "He is not responding. His temperature is 36.2 °C.", needs: [R("avpu", "Check consciousness and pupils", ["check_avpu"], "He responds only to pain; both pupils react."), R("temp", "Keep his temperature normal", ["temp_control"], "You cover him with a blanket and aim for 36 to 37.5 °C.")], cues: [{ after: 3, text: "You have not checked his neurological state." }] },
      { id: "cause", title: "Find the cause and transfer", intro: "He needs intensive care.", needs: [R("cause", "Look for the cause and arrange intensive care", ["cause_and_transfer"], "The cause is drowning. You arrange transfer to paediatric intensive care."), R("hand", "Hand over clearly", ["handover"], "You report the arrest time, CPR duration, drugs, rhythm, glucose, temperature and current support.")] },
    ],
  },
];

const engine = makeStepEngine<PalsAction, PalsScenarioId>({ labels: PALS_ACTION_LABELS, scenarios: PALS_SCENARIOS, passMark: PALS_PASS_MARK });
export const getPalsScenario = engine.getScenario;
export const createPalsSimulation = engine.create;
export const reducePalsSimulation = engine.reduce;
export const waitInPalsSimulation = engine.wait;
export const scorePalsSimulation = engine.score;
export const replayPalsRun = engine.replay;
export type PalsState = ReturnType<typeof engine.create>;
