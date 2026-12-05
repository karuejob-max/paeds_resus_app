/**
 * NRP practice situations (Phase 2 practice for Neonatal Resuscitation).
 *
 * Ten step-by-step situations, from preparing for a high-risk birth to care after resuscitation, told as a story and
 * scored on competency: the first minute (warm, dry, position, stimulate), effective ventilation and the corrective
 * steps, compressions and oxygen, epinephrine and volume, the preterm baby, meconium, and the first hour afterwards.
 * Rules are the same as the other practice rooms: the step is named but never answered, nothing is highlighted,
 * order slips and poor choices cost points, and a harmful action holds the score at 60.
 *
 * Guideline basis: 2025 AHA/AAP Neonatal Resuscitation (Part 5; AHA wins where sources differ). Clinical review: pending; the clinical reviewer is the course owner. Learners can flag any error.
 */
import { makeStepEngine, R, type StepScenarioDef, type StepStage } from "./step-sim-engine";

export const NRP_SITUATIONS_VERSION = "1.0.0";
export const NRP_SITUATIONS_CLINICAL_STATUS = "clinical_review" as const;
export const NRP_SITUATIONS_PASS_MARK = 70;

export type NrpAction =
  | "team_briefing" | "check_equipment" | "ask_questions" | "delay_cord"
  | "warm_position" | "dry_stimulate" | "plastic_wrap" | "skin_to_skin" | "suction_mouth" | "tracheal_suction"
  | "check_hr_breathing" | "attach_oximeter" | "attach_ecg"
  | "ppv_air" | "ppv_low_o2" | "cpap" | "mr_sopa" | "alt_airway" | "o2_100" | "titrate_o2"
  | "compressions_3_1" | "uvc" | "epi_iv" | "epi_et" | "volume" | "reassess_hr"
  | "glucose_check" | "temp_check" | "post_care" | "talk_to_parents" | "debrief";

export const NRP_ACTION_LABELS: Readonly<Record<NrpAction, string>> = {
  team_briefing: "Hold a team briefing: who does what, the risks, and the plan",
  check_equipment: "Check the warmer, suction, bag and mask, oxygen blender, pulse oximeter and airway equipment",
  ask_questions: "Ask the four questions: how many weeks, is the fluid clear, what other risk factors, what is the cord plan",
  delay_cord: "Delay cord clamping for at least 60 seconds while keeping the baby warm",
  warm_position: "Place the baby under the radiant warmer and position the head in the sniffing position",
  dry_stimulate: "Dry the baby and stimulate by rubbing the back or the soles of the feet; remove the wet cloth",
  plastic_wrap: "Put the baby, without drying, into a plastic bag or wrap up to the neck under the warmer, and put on a hat",
  skin_to_skin: "Place the baby dry and warm on the mother's chest and keep watching",
  suction_mouth: "Suction the mouth and nose",
  tracheal_suction: "Intubate and suction the trachea before anything else",
  check_hr_breathing: "Check breathing and listen for the heart rate",
  attach_oximeter: "Put the pulse oximeter probe on the right hand or wrist and read the saturation",
  attach_ecg: "Attach ECG leads for an accurate heart rate",
  ppv_air: "Start positive-pressure ventilation with a bag and mask or T-piece: 30 to 60 inflations a minute, starting in room air (21%)",
  ppv_low_o2: "Start positive-pressure ventilation at 30 to 60 inflations a minute with the starting oxygen for the gestation (30 to 100% under 32 weeks, then titrate to the saturation target)",
  cpap: "Give CPAP to a baby who is breathing but working hard",
  mr_sopa: "Take the corrective steps in order: mask seal, reposition, suction if obstructed, open the mouth, increase the pressure, alternative airway",
  alt_airway: "Place an endotracheal tube or a laryngeal mask",
  o2_100: "Increase the oxygen to 100%",
  titrate_o2: "Adjust the oxygen to match the saturation target for the minutes of life",
  compressions_3_1: "Start chest compressions: two thumbs on the lower third of the breastbone, 3 compressions to 1 breath",
  uvc: "Insert an umbilical venous catheter",
  epi_iv: "Give epinephrine 0.01 to 0.03 mg/kg (0.1 to 0.3 mL/kg of 0.1 mg/mL) through the umbilical vein, then a 3 mL saline flush",
  epi_et: "Give epinephrine 0.05 to 0.1 mg/kg (0.5 to 1 mL/kg of 0.1 mg/mL) through the tube while the umbilical line is placed",
  volume: "Give 10 mL/kg of normal saline over 5 to 10 minutes",
  reassess_hr: "Reassess breathing, heart rate and saturation after 30 seconds",
  glucose_check: "Check the blood glucose",
  temp_check: "Check the temperature and keep it 36.5 to 37.5 °C",
  post_care: "Move to post-resuscitation care: monitoring and a plan for feeding and observation",
  talk_to_parents: "Tell the parents what is happening and what you are doing",
  debrief: "Debrief with the team: what went well and what to change",
};

export const NRP_ACTION_GROUPS: readonly { title: string; hint: string; actions: readonly NrpAction[] }[] = [
  { title: "Before and at birth", hint: "Prepare, ask and decide about the cord.", actions: ["team_briefing", "check_equipment", "ask_questions", "delay_cord"] },
  { title: "The first minute", hint: "Warmth, position and what to do about the airway.", actions: ["warm_position", "dry_stimulate", "plastic_wrap", "skin_to_skin", "suction_mouth", "tracheal_suction"] },
  { title: "Looking at the baby", hint: "Breathing, heart rate and saturation.", actions: ["check_hr_breathing", "attach_oximeter", "attach_ecg", "reassess_hr"] },
  { title: "Breathing support", hint: "Ventilation, oxygen and the airway.", actions: ["ppv_air", "ppv_low_o2", "cpap", "mr_sopa", "alt_airway", "o2_100", "titrate_o2"] },
  { title: "Circulation", hint: "Compressions, access, drugs and fluid.", actions: ["compressions_3_1", "uvc", "epi_iv", "epi_et", "volume"] },
  { title: "Afterwards", hint: "Care after resuscitation and the family.", actions: ["glucose_check", "temp_check", "post_care", "talk_to_parents", "debrief"] },
];

export type NrpSituationId =
  | "prebirth-high-risk" | "term-vigorous-baby" | "term-apnoeic-initial-steps" | "ppv-not-working" | "meconium-non-vigorous" | "preterm-29-weeks"
  | "brady-compressions" | "epinephrine-case" | "hypovolaemia-pale-baby" | "post-resuscitation-care";

type Stage = StepStage<NrpAction>;
type Def = StepScenarioDef<NrpAction, NrpSituationId>;

const NOT_NEEDED: Partial<Record<NrpAction, string>> = {
  compressions_3_1: "Compressions are for a heart rate under 60 after effective ventilation. That is not where this baby is.",
  epi_iv: "Epinephrine is for a heart rate under 60 after effective ventilation and compressions.",
  epi_et: "Epinephrine is for a heart rate under 60 after effective ventilation and compressions.",
  uvc: "An umbilical line is not needed at this stage.",
  volume: "There is no sign of blood loss here.",
  o2_100: "Increase oxygen only when compressions are needed. For now, follow the saturation.",
  alt_airway: "An alternative airway comes only after the corrective ventilation steps have not worked.",
};

const R_ = R<NrpAction>;

export const NRP_SITUATIONS: readonly Def[] = [
  {
    id: "prebirth-high-risk",
    title: "Preparing for a high-risk birth",
    subtitle: "You are called to the delivery room: a mother at 34 weeks with fever and a baby with a slow heart rate on the trace is about to be born.",
    guidelines: ["2025 AHA/AAP: before every birth do a risk assessment (gestation, fluid, number of babies, other risk factors, cord plan), assign a person to the baby, brief the team for high-risk births and check the equipment, so that ventilation can start within the first minute."],
    notNeeded: NOT_NEEDED,
    poor: { ppv_air: "The baby is not born yet. Preparation comes first.", dry_stimulate: "The baby is not born yet. Preparation comes first." },
    stages: [
      { id: "ask", title: "Ask the questions", intro: "The midwife tells you: the mother is 34 weeks with a fever, and the delivery is in about ten minutes.", needs: [R_("q", "Ask the four questions", ["ask_questions"], "Gestation 34 weeks. The fluid is clear. Risk factors: maternal fever and a baby that may need help. The plan is to delay the cord if the baby is stable.")], cues: [{ after: 3, text: "The midwife says: “She is pushing now.”" }] },
      { id: "team", title: "Gather the team", intro: "You have a second nurse and a doctor on the way. The room is cold.", needs: [R_("brief", "Brief the team", ["team_briefing"], "You name the airway person, the person on the clock and monitors, the one who will help with drugs, and what each does if the baby does not breathe.")], cues: [{ after: 3, text: "The second nurse asks: “What do you want me to do?”" }] },
      { id: "kit", title: "Check the equipment", intro: "The warmer is on. The baby will be at 34 weeks, so likely small.", needs: [R_("eq", "Check the equipment", ["check_equipment"], "Warmer is warm, suction works, the bag and mask hold pressure, the oxygen blender is set to 21%, the oximeter is on and the small mask sizes are on the tray.")], cues: [{ after: 3, text: "The baby's head is showing." }] },
      { id: "cord", title: "Plan the cord", intro: "The baby is about to be born.", needs: [R_("cord", "Agree the plan for the cord", ["delay_cord"], "If the baby is breathing and has good tone, the cord is left for at least 60 seconds with the baby kept warm.")] },
      { id: "talk", title: "The family", intro: "The mother is anxious and asks you what is happening.", needs: [R_("par", "Tell the parents what to expect", ["talk_to_parents"], "You tell her who is present, what you will do, and that someone will talk to her afterwards.")] },
    ],
  },
  {
    id: "term-vigorous-baby",
    title: "A term baby cries at birth",
    subtitle: "A baby at 39 weeks is born with clear fluid. She cries at once and moves her arms and legs.",
    guidelines: ["2025 AHA/AAP: a term baby who is breathing or crying with good tone stays with the mother, is dried, kept warm skin to skin and observed; cord clamping is deferred at least 60 seconds; routine suction and positive-pressure ventilation are not needed."],
    notNeeded: NOT_NEEDED,
    poor: { suction_mouth: "She is crying and her airway is clear. Routine suction is not needed.", ppv_air: "She is breathing well. Ventilation is not needed." },
    harmful: { tracheal_suction: "There is no meconium and she is breathing. This is a harmful, unneeded procedure." },
    stages: [
      { id: "ask", title: "Before the birth", intro: "A term pregnancy, clear fluid and no risk factors. The baby is about to be born.", needs: [R_("q", "Ask the four questions", ["ask_questions"], "Term, clear fluid, no other risk factors, plan to delay clamping.")] },
      { id: "cord", title: "At birth", intro: "The baby is born, crying loudly.", needs: [R_("cord", "Delay cord clamping", ["delay_cord"], "You hold off clamping for at least 60 seconds while the baby stays warm.")], cues: [{ after: 3, text: "The baby is lying on a cold surface." }] },
      { id: "warm", title: "Dry and warm", intro: "She is pink, crying and moving.", needs: [R_("dry", "Dry her and take away the wet cloth", ["dry_stimulate"], "You dry her thoroughly and discard the wet cloth."), R_("skin", "Place her on her mother's chest", ["skin_to_skin"], "She lies skin to skin on her mother with a warm cover over both.")], cues: [{ after: 3, text: "She is getting cold." }] },
      { id: "watch", title: "Observe", intro: "She is feeding and calm after ten minutes.", needs: [R_("hr", "Check breathing and heart rate", ["check_hr_breathing"], "Breathing 45 a minute, heart rate 140, pink."), R_("tmp", "Check the temperature", ["temp_check"], "Temperature 36.8 °C.")] },
      { id: "par", title: "The family", intro: "The mother asks if the baby is well.", needs: [R_("par", "Reassure the parents", ["talk_to_parents"], "You tell her the baby is breathing well and that you will keep watching.")] },
    ],
  },
  {
    id: "term-apnoeic-initial-steps",
    title: "A term baby does not breathe",
    subtitle: "A baby at 40 weeks is born floppy and not breathing. The fluid is clear.",
    guidelines: ["2025 AHA/AAP: if the baby is not breathing or has poor tone, move to the warmer, position, dry and stimulate, then check breathing and heart rate; start positive-pressure ventilation within 60 seconds if the baby is apnoeic or gasping or the heart rate is under 100; babies of 35 weeks or more start in room air; place a pulse oximeter on the right hand or wrist as soon as possible."],
    notNeeded: NOT_NEEDED,
    poor: { skin_to_skin: "This baby is not breathing and needs help at the warmer.", suction_mouth: "Suction only if the airway is blocked. Do not suction routinely.", ppv_low_o2: "A baby of 35 weeks or more starts in room air (21%).", cpap: "CPAP is for a baby who is breathing, not for one who is apnoeic." },
    harmful: { tracheal_suction: "This baby has clear fluid. Intubating to suction delays breathing support." },
    stages: [
      { id: "ask", title: "At birth", intro: "A midwife hands you a pale, floppy baby, not breathing. You are the airway person.", needs: [R_("warm", "Move to the warmer and position the head", ["warm_position"], "The baby is under the warmer with the head in the sniffing position.")], cues: [{ after: 3, text: "The baby is limp and getting colder." }] },
      { id: "dry", title: "Dry and stimulate", intro: "The baby is under the warmer, still not breathing.", needs: [R_("dry", "Dry and stimulate", ["dry_stimulate"], "You dry her vigorously, remove the wet cloth and rub her back. She gasps once.")], cues: [{ after: 3, text: "She is not breathing." }] },
      { id: "check", title: "Look and listen", intro: "About 30 seconds have passed. She is still gasping.", needs: [R_("hr", "Check breathing and heart rate", ["check_hr_breathing"], "Occasional gasps, heart rate 70, poor tone."), R_("sat", "Put the saturation probe on her right wrist", ["attach_oximeter"], "The probe is on the right wrist. The saturation takes a moment to appear.")], cues: [{ after: 3, text: "Her heart rate is slowing." }] },
      { id: "ppv", title: "Breathing support", intro: "She is apnoeic and the heart rate is 70. About a minute has passed.", needs: [R_("ppv", "Start ventilation with a bag and mask", ["ppv_air"], "You start at 40 to 60 breaths a minute in room air. The chest begins to rise.")], cues: [{ after: 2, text: "A minute has passed and she is still not breathing." }] },
      { id: "re", title: "Reassess", intro: "You have given 30 seconds of ventilation.", needs: [R_("hr", "Reassess the heart rate", ["reassess_hr"], "Heart rate 130, colour improving. She starts to breathe on her own."), R_("o2", "Adjust the oxygen to the saturation target", ["titrate_o2"], "The saturation reads 82% at 4 minutes; you keep room air and watch the numbers rise.")], cues: [{ after: 3, text: "The heart rate needs to be checked." }] },
      { id: "after", title: "Afterwards", intro: "She is breathing and pink.", needs: [R_("par", "Tell the parents", ["talk_to_parents"], "You explain that the baby needed breathing help and is now doing well."), R_("care", "Plan observation after resuscitation", ["post_care"], "She is observed with monitoring and a plan for feeding and glucose.")] },
    ],
  },
  {
    id: "ppv-not-working",
    title: "Ventilation, but the heart rate stays low",
    subtitle: "A baby at 38 weeks has been ventilated for 30 seconds. The heart rate is 70 and the chest is not moving.",
    guidelines: ["2025 AHA/AAP: if the heart rate is not rising and the chest is not moving, take the corrective steps in order (mask adjustment, reposition, suction, open the mouth, increase the pressure, alternative airway) before escalating; effective ventilation is the most important step."],
    notNeeded: NOT_NEEDED,
    poor: { compressions_3_1: "Compressions are not yet indicated. The chest is not moving, so ventilation is not effective. Fix the ventilation first." },
    stages: [
      { id: "ppv", title: "Ventilation", intro: "You have started ventilation. The chest is not rising and the heart rate is 70.", needs: [R_("hr", "Check the heart rate and chest movement", ["reassess_hr"], "Heart rate 70, no chest rise. The ventilation is not working.")], cues: [{ after: 3, text: "The heart rate is falling." }] },
      { id: "fix", title: "Corrective steps", intro: "The chest is not moving. The cause is a poor seal or a blocked airway.", needs: [R_("sopa", "Take the corrective steps in order", ["mr_sopa"], "You adjust the mask, reposition the head, suction the mouth and nose, open the mouth, and raise the pressure. The chest begins to rise.")], cues: [{ after: 3, text: "The heart rate is falling and the chest is still not moving." }] },
      { id: "re", title: "Reassess", intro: "After 30 seconds of effective breaths the chest is rising.", needs: [R_("hr", "Reassess the heart rate", ["reassess_hr"], "Heart rate 120 and rising. She is pinking up."), R_("sat", "Check the saturation", ["attach_oximeter"], "The saturation climbs to 85%. You adjust the oxygen to the target.")], cues: [{ after: 3, text: "You do not know if the heart rate has improved." }] },
      { id: "after", title: "Afterwards", intro: "She starts to breathe on her own.", needs: [R_("care", "Plan post-resuscitation care", ["post_care"], "She goes to close observation with monitoring."), R_("deb", "Debrief with the team", ["debrief"], "You review what happened and what to change.")] },
    ],
  },
  {
    id: "meconium-non-vigorous",
    title: "Meconium-stained fluid and a floppy baby",
    subtitle: "A baby at 41 weeks is born through thick meconium. He is floppy and not breathing.",
    guidelines: ["2025 AHA/AAP: routine suction, including tracheal suction for meconium, is not recommended; start the initial steps and give positive-pressure ventilation if apnoeic or heart rate under 100; intubate and suction the trachea only for suspected tracheal obstruction."],
    notNeeded: NOT_NEEDED,
    harmful: { tracheal_suction: "Routine tracheal suction delays ventilation and is not recommended. Start the initial steps and ventilate if the baby is not breathing." },
    poor: { suction_mouth: "Suction only if secretions are blocking the airway. Do not delay the initial steps.", skin_to_skin: "He is not breathing and needs help at the warmer." },
    stages: [
      { id: "ask", title: "Before the birth", intro: "The midwife tells you the fluid is thick with meconium, term baby.", needs: [R_("brief", "Brief the team and check the equipment", ["team_briefing"], "You assign roles and ready the bag and mask, suction and airway equipment."), R_("eq", "Check the equipment", ["check_equipment"], "Everything is ready, including the intubation set.")], cues: [{ after: 3, text: "The baby is crowning." }] },
      { id: "birth", title: "At birth", intro: "He is born floppy with no breathing. He is covered in meconium.", needs: [R_("warm", "Move to the warmer and position", ["warm_position"], "He is under the warmer with his head in the sniffing position.")], cues: [{ after: 3, text: "He is limp and not breathing." }] },
      { id: "dry", title: "Dry and stimulate", intro: "He is still not breathing.", needs: [R_("dry", "Dry and stimulate", ["dry_stimulate"], "You dry and stimulate. He makes weak gasps.")], cues: [{ after: 3, text: "He is still gasping." }] },
      { id: "ppv", title: "Ventilation", intro: "A minute has passed. He is gasping and the heart rate is 80.", needs: [R_("hr", "Check breathing and heart rate", ["check_hr_breathing"], "Gasping, heart rate 80."), R_("ppv", "Start ventilation", ["ppv_air"], "You start ventilation in room air. The chest rises.")], cues: [{ after: 2, text: "A minute has passed and he is still not ventilated." }] },
      { id: "re", title: "Reassess", intro: "After 30 seconds the chest is rising.", needs: [R_("hr", "Reassess", ["reassess_hr"], "Heart rate 120, he starts to breathe.")] },
      { id: "after", title: "Afterwards", intro: "He is breathing.", needs: [R_("care", "Plan post-resuscitation care", ["post_care"], "He is observed for breathing problems after meconium.")] },
    ],
  },
  {
    id: "preterm-29-weeks",
    title: "A baby born at 29 weeks",
    subtitle: "A baby is born at 29 weeks. She is small, floppy and breathing weakly. The delivery room is cool.",
    guidelines: ["2025 AHA/AAP: for babies under 32 weeks, put the baby in a plastic bag or wrap up to the neck without drying, under a radiant warmer with a hat; starting at 30 to 100% oxygen may be reasonable, titrated to the saturation target; CPAP is reasonable if breathing but working hard; ventilate if apnoeic or heart rate under 100."],
    notNeeded: NOT_NEEDED,
    poor: { dry_stimulate: "In a baby under 32 weeks, put her in plastic without drying; drying first loses heat.", ppv_air: "For a baby under 32 weeks the starting oxygen is higher than room air (30 to 100%), then titrate to the saturation target.", skin_to_skin: "She needs help at the warmer before she can go to her mother." },
    harmful: { tracheal_suction: "There is no reason to delay breathing support for tracheal suction." },
    stages: [
      { id: "ask", title: "Prepare", intro: "You are told the baby will be born at 29 weeks.", needs: [R_("q", "Ask the four questions", ["ask_questions"], "29 weeks, clear fluid, risk of respiratory problems and cold stress."), R_("eq", "Check the equipment and set the room warm", ["check_equipment"], "The warmer is on, the room is warm, the plastic wrap, hat and small masks are ready.")], cues: [{ after: 3, text: "The baby is being born." }] },
      { id: "warm", title: "Keep her warm", intro: "She is born small and weak. Her skin is wet.", needs: [R_("wrap", "Put her in plastic without drying and put on a hat", ["plastic_wrap"], "She is in the plastic bag up to her neck with a hat on under the warmer.")], cues: [{ after: 3, text: "She is getting cold quickly." }] },
      { id: "look", title: "Look and listen", intro: "She is gasping weakly. A minute has passed.", needs: [R_("hr", "Check breathing and heart rate", ["check_hr_breathing"], "Gasping, heart rate 90."), R_("sat", "Put the saturation probe on her right wrist", ["attach_oximeter"], "The probe is on. The saturation is 55%.")], cues: [{ after: 3, text: "Her heart rate is low." }] },
      { id: "ppv", title: "Breathing support", intro: "She is gasping and the heart rate is 90.", needs: [R_("ppv", "Start ventilation in low oxygen", ["ppv_low_o2"], "You start ventilation at 30 to 100% oxygen, a gestation-based start for under 32 weeks, and watch the saturation. The chest rises gently.")], cues: [{ after: 2, text: "She is still gasping." }] },
      { id: "re", title: "Reassess and adjust", intro: "After 30 seconds of ventilation.", needs: [R_("hr", "Reassess", ["reassess_hr"], "Heart rate 140 and she is pinking up."), R_("o2", "Adjust the oxygen to the target", ["titrate_o2"], "You turn the oxygen up and down to follow the saturation target of the minute.")], cues: [{ after: 3, text: "You are not adjusting to her saturation." }] },
      { id: "cpap", title: "Continue support", intro: "She is breathing but working hard.", needs: [R_("cpap", "Give CPAP", ["cpap"], "She receives CPAP and her breathing eases.")] },
      { id: "after", title: "Afterwards", intro: "She will go to the neonatal unit.", needs: [R_("temp", "Check the temperature", ["temp_check"], "Temperature 36.7 °C."), R_("glu", "Check the glucose", ["glucose_check"], "Glucose 2.9 mmol/L; the unit will start feeding or an IV."), R_("par", "Talk to the parents", ["talk_to_parents"], "You tell the parents what happened and where she is going.")] },
    ],
  },
  {
    id: "brady-compressions",
    title: "Heart rate under 60 after good ventilation",
    subtitle: "A baby at 37 weeks has been ventilated effectively for 30 seconds. The chest rises, but the heart rate is 45.",
    guidelines: ["2025 AHA/AAP: if the heart rate stays under 60 after 30 seconds of effective ventilation, secure the airway (endotracheal tube or laryngeal mask), increase the oxygen to 100%, use an ECG, start compressions at 3:1 with two thumbs over the lower third of the sternum, and get umbilical venous access for drugs."],
    notNeeded: NOT_NEEDED,
    poor: { epi_iv: "Epinephrine comes after at least 60 seconds of effective compressions.", mr_sopa: "The chest is rising. The ventilation is already effective." },
    stages: [
      { id: "hr", title: "Heart rate", intro: "You have given 30 seconds of effective breaths. The chest rises with each one.", needs: [R_("hr", "Check the heart rate", ["reassess_hr"], "Heart rate 45. The baby is blue and floppy.")], cues: [{ after: 3, text: "The heart rate is still low." }] },
      { id: "airway", title: "Secure the airway and oxygen", intro: "The heart rate is 45 after good ventilation.", needs: [R_("alt", "Place an endotracheal tube or laryngeal mask", ["alt_airway"], "An endotracheal tube is placed and the chest rises equally."), R_("o2", "Increase the oxygen to 100%", ["o2_100"], "The oxygen is raised to 100%.")], cues: [{ after: 3, text: "The airway is not secure yet." }] },
      { id: "comp", title: "Compressions", intro: "The airway is secure and the oxygen is 100%. The heart rate is still 45.", needs: [R_("ecg", "Attach the ECG leads", ["attach_ecg"], "The monitor shows a heart rate of 44."), R_("cpr", "Start compressions", ["compressions_3_1"], "Two thumbs on the lower third of the breastbone, 3 compressions to 1 breath, 90 compressions and 30 breaths a minute.")], cues: [{ after: 3, text: "The heart rate is still under 60." }] },
      { id: "iv", title: "Prepare for drugs", intro: "Compressions are going well.", needs: [R_("uvc", "Insert an umbilical venous catheter", ["uvc"], "An umbilical venous catheter is placed and flushed.")], cues: [{ after: 3, text: "You may need a drug soon." }] },
      { id: "re", title: "Reassess", intro: "After 60 seconds of compressions.", needs: [R_("hr", "Reassess", ["reassess_hr"], "Heart rate 110. You stop compressions and continue ventilation.")], cues: [{ after: 3, text: "You do not know the heart rate yet." }] },
      { id: "after", title: "Afterwards", intro: "She is recovering.", needs: [R_("care", "Plan post-resuscitation care", ["post_care"], "She is monitored closely and transferred to the neonatal unit."), R_("deb", "Debrief with the team", ["debrief"], "You review the sequence, the times and the communication.")] },
    ],
  },
  {
    id: "epinephrine-case",
    title: "Still under 60 after a minute of compressions",
    subtitle: "A baby at 40 weeks has an endotracheal tube, 100% oxygen and 60 seconds of good compressions. The heart rate is 40.",
    guidelines: ["2025 AHA/AAP: if the heart rate stays under 60 after coordinated compressions with ventilation through a secure airway, give epinephrine 0.01 to 0.03 mg/kg IV (0.1 to 0.3 mL/kg of 0.1 mg/mL) followed by a 3 mL flush, repeat every 3 to 5 minutes; the tracheal dose 0.05 to 0.1 mg/kg may be given while access is obtained; consider hypovolaemia and pneumothorax."],
    notNeeded: NOT_NEEDED,
    poor: { volume: "There is no sign of blood loss yet. Give epinephrine first, then consider volume if there is no response." },
    stages: [
      { id: "hr", title: "Heart rate", intro: "The team has done 60 seconds of good compressions with 100% oxygen. The tube is in place.", needs: [R_("hr", "Check the heart rate", ["reassess_hr"], "Heart rate 40 on the monitor.")], cues: [{ after: 3, text: "The heart rate is still very low." }] },
      { id: "access", title: "Drug access", intro: "The heart rate is still 40.", needs: [R_("uvc", "Insert an umbilical venous catheter", ["uvc"], "The line is in and flushes easily.")], cues: [{ after: 3, text: "The line is not in yet." }] },
      { id: "epi", title: "Epinephrine", intro: "You have vascular access. The heart rate is 40.", needs: [R_("epi", "Give epinephrine through the umbilical vein", ["epi_iv"], "The dose is given and flushed. Compressions continue.")], cues: [{ after: 2, text: "No drug has been given yet." }] },
      { id: "re", title: "Reassess", intro: "After the drug and 60 seconds of compressions.", needs: [R_("hr", "Reassess", ["reassess_hr"], "Heart rate 100 and rising."), R_("tmp", "Check the glucose", ["glucose_check"], "The glucose is 3.2 mmol/L.")] },
      { id: "after", title: "Afterwards", intro: "She is recovering.", needs: [R_("par", "Talk to the parents", ["talk_to_parents"], "You tell the parents what happened."), R_("deb", "Debrief with the team", ["debrief"], "You review the timeline.")] },
    ],
  },
  {
    id: "hypovolaemia-pale-baby",
    title: "A pale baby after a bleed before birth",
    subtitle: "A baby at 36 weeks is born pale after a placental abruption. She is floppy and her heart rate is 40 despite ventilation and compressions.",
    guidelines: ["2025 AHA/AAP: if blood loss is known or suspected and the heart rate does not respond to ventilation, compressions and epinephrine, give 10 mL/kg of normal saline (or blood) over 5 to 10 minutes; look for other reversible causes such as pneumothorax."],
    notNeeded: NOT_NEEDED,
    stages: [
      { id: "story", title: "The story", intro: "The midwife says the mother had heavy bleeding before the birth. The baby is pale and floppy.", needs: [R_("hr", "Check heart rate and breathing", ["check_hr_breathing"], "No breathing, heart rate 40, pale with poor tone."), R_("ppv", "Start ventilation", ["ppv_air"], "You ventilate with a bag and mask and the chest rises.")], cues: [{ after: 3, text: "The baby is very pale." }] },
      { id: "comp", title: "Compressions and drugs", intro: "After 30 seconds the heart rate is still under 60. The tube is in.", needs: [R_("alt", "Secure the airway", ["alt_airway"], "An endotracheal tube is in place."), R_("o2", "Increase the oxygen to 100%", ["o2_100"], "Oxygen is raised to 100%."), R_("cpr", "Start compressions", ["compressions_3_1"], "Compressions at 3:1 begin."), R_("uvc", "Insert an umbilical venous catheter", ["uvc"], "The line is placed.")], cues: [{ after: 3, text: "She is still blue and pale." }] },
      { id: "epi", title: "Epinephrine", intro: "The heart rate is 40 after one minute of compressions.", needs: [R_("epi", "Give epinephrine", ["epi_iv"], "Epinephrine is given and flushed.")], cues: [{ after: 3, text: "The heart rate is not improving." }] },
      { id: "vol", title: "Blood loss", intro: "The heart rate is still 45. The baby is pale and has weak pulses. There was a large bleed before the birth.", needs: [R_("vol", "Give volume", ["volume"], "You give 10 mL/kg of normal saline over a few minutes. The heart rate rises to 90, then 130.")], cues: [{ after: 3, text: "The baby is still pale and her heart rate is low." }] },
      { id: "after", title: "Afterwards", intro: "She is recovering. She needs blood and intensive care.", needs: [R_("care", "Plan post-resuscitation care", ["post_care"], "She is monitored and transferred to the neonatal intensive care unit."), R_("par", "Talk to the parents", ["talk_to_parents"], "You tell them what happened and what is next.")] },
    ],
  },
  {
    id: "post-resuscitation-care",
    title: "The first hour after resuscitation",
    subtitle: "A term baby needed ventilation and is now breathing and pink. She is still on the warmer.",
    guidelines: ["2025 AHA/AAP: after resuscitation, monitor breathing, heart rate, saturation, temperature and glucose; keep the temperature 36.5 to 37.5 °C and avoid hyperthermia; plan feeding and observation; talk to the parents and debrief the team."],
    notNeeded: NOT_NEEDED,
    poor: { ppv_air: "She is breathing well and does not need ventilation." },
    stages: [
      { id: "look", title: "Look again", intro: "She is breathing and pink, 20 minutes after birth.", needs: [R_("hr", "Check breathing and heart rate", ["check_hr_breathing"], "Breathing 50 a minute, heart rate 140."), R_("sat", "Check the saturation", ["attach_oximeter"], "The saturation is 95% in air.")], cues: [{ after: 3, text: "Nobody has looked at her for a while." }] },
      { id: "temp", title: "Temperature", intro: "She is under the warmer, uncovered.", needs: [R_("tmp", "Check the temperature", ["temp_check"], "Temperature 36.3 °C. You cover her and adjust the warmer, aiming for 36.5 to 37.5 °C.")], cues: [{ after: 3, text: "She is cool to the touch." }] },
      { id: "glu", title: "Glucose", intro: "She had a hard start and may have used a lot of sugar.", needs: [R_("glu", "Check the glucose", ["glucose_check"], "The glucose is 2.4 mmol/L. It is low and she is fed and the glucose is rechecked.")], cues: [{ after: 3, text: "She is sleepy and not feeding." }] },
      { id: "plan", title: "Plan", intro: "She is stable and quiet on the warmer.", needs: [R_("care", "Move to post-resuscitation care", ["post_care"], "You plan monitoring, feeding and the next checks and decide where she should stay."), R_("par", "Talk to the parents", ["talk_to_parents"], "You sit with the parents and explain what happened.")] },
      { id: "deb", title: "Debrief", intro: "The team is stepping back.", needs: [R_("deb", "Debrief with the team", ["debrief"], "You review what went well and what to change.")] },
    ],
  },
];

const engine = makeStepEngine<NrpAction, NrpSituationId>({ labels: NRP_ACTION_LABELS, scenarios: NRP_SITUATIONS, passMark: NRP_SITUATIONS_PASS_MARK });
export const getNrpSituation = engine.getScenario;
export const createNrpSituation = engine.create;
export const reduceNrpSituation = engine.reduce;
export const waitInNrpSituation = engine.wait;
export const scoreNrpSituation = engine.score;
export const replayNrpSituation = engine.replay;
export type NrpSituationState = ReturnType<typeof engine.create>;
