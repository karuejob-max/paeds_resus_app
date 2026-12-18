import { HS_EXAM_BANK_VERSION, HS_QUESTIONS, NRP_EXAM_BANK_VERSION, NRP_QUESTIONS, PALS_EXAM_BANK_VERSION, PALS_QUESTIONS } from "./life-support-exam-bank-extra";
/**
 * Paeds Resus Life Support final exam question bank (BLS and ACLS), for learners who do not need the AHA card
 * (for example the Institutional Life Support Programme). Server only: the answer key never reaches the browser.
 *
 * Written to the AHA Guidelines for CPR and ECC (2020, with the 2025 update), avoiding points the 2025 update
 * changed or left open. The exam only opens to learners after an admin marks the bank clinically reviewed.
 */
export type ExamCourse = "bls" | "acls" | "pals" | "nrp" | "hs";
export const EXAM_COURSES: readonly ExamCourse[] = ["bls", "acls", "pals", "nrp", "hs"];
export const EXAM_COURSE_LABEL: Record<ExamCourse, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP", hs: "Heartsaver" };
export type ExamQuestion = { id: string; course: ExamCourse; stem: string; options: [string, string, string, string]; answer: 0 | 1 | 2 | 3; explanation: string };

export const LIFE_SUPPORT_EXAM_BANK_VERSION = "ls-exam-v1-2026-12-12";
export const EXAM_QUESTIONS_PER_ATTEMPT = 20;
export const EXAM_PASS_PERCENT = 84;
export const EXAM_MINUTES = 40;
export const EXAM_ATTEMPTS_PER_DAY = 2;

const CORE_BANK: ExamQuestion[] = [
  // ── BLS ──────────────────────────────────────────────────────────────────
  { id: "bls-01", course: "bls", stem: "What compression rate is recommended for adult CPR?", options: ["60 to 80 per minute", "80 to 100 per minute", "100 to 120 per minute", "120 to 140 per minute"], answer: 2, explanation: "Compress at 100 to 120 per minute for all ages." },
  { id: "bls-02", course: "bls", stem: "What compression depth is recommended for an adult?", options: ["At least 3 cm", "At least 5 cm but not more than 6 cm", "At least 7 cm", "One quarter of the chest depth"], answer: 1, explanation: "Adults: at least 5 cm, avoiding more than 6 cm." },
  { id: "bls-03", course: "bls", stem: "A single rescuer is giving CPR to an adult with no advanced airway. What is the compression-to-ventilation ratio?", options: ["15:2", "30:2", "5:1", "Continuous compressions with a breath every 6 seconds"], answer: 1, explanation: "Adults: 30:2 for one or two rescuers without an advanced airway." },
  { id: "bls-04", course: "bls", stem: "Two rescuers are giving CPR to a 4-year-old child with no advanced airway. What is the ratio?", options: ["30:2", "15:2", "5:1", "3:1"], answer: 1, explanation: "Infants and children with two rescuers: 15:2." },
  { id: "bls-05", course: "bls", stem: "How deep should compressions be for a child?", options: ["About 2 cm", "At least one third of the chest depth, about 5 cm", "At least 7 cm", "As deep as possible"], answer: 1, explanation: "Children: at least one third of the anteroposterior chest depth, about 5 cm." },
  { id: "bls-06", course: "bls", stem: "How deep should compressions be for an infant?", options: ["At least one third of the chest depth, about 4 cm", "About 1 cm", "At least 5 cm", "One half of the chest depth"], answer: 0, explanation: "Infants: at least one third of the chest depth, about 4 cm." },
  { id: "bls-07", course: "bls", stem: "What is the longest you should take to check for a pulse?", options: ["5 seconds", "10 seconds", "20 seconds", "30 seconds"], answer: 1, explanation: "Check breathing and pulse together for no more than 10 seconds." },
  { id: "bls-08", course: "bls", stem: "Why must you let the chest recoil fully after each compression?", options: ["It lets the heart refill with blood before the next compression", "It reduces the risk of rib fracture to zero", "It gives the rescuer time to rest", "It improves the AED's rhythm analysis"], answer: 0, explanation: "Full recoil lets the heart refill; leaning reduces blood flow." },
  { id: "bls-09", course: "bls", stem: "Two rescuers are giving CPR. How often should they switch the compressor?", options: ["Every 30 seconds", "About every 2 minutes, or sooner if tired", "Every 10 minutes", "Only when the AED arrives"], answer: 1, explanation: "Switch about every 2 minutes (5 cycles of 30:2) to keep compressions effective." },
  { id: "bls-10", course: "bls", stem: "Where should you place your hands for adult chest compressions?", options: ["On the upper third of the sternum", "On the lower half of the sternum, in the centre of the chest", "Over the xiphoid process", "Over the left nipple"], answer: 1, explanation: "Heel of the hand on the lower half of the sternum." },
  { id: "bls-11", course: "bls", stem: "An AED arrives during CPR on an adult. What should you do first?", options: ["Finish 5 cycles of CPR, then switch it on", "Switch it on and follow the prompts as soon as it is available", "Wait for a doctor before using it", "Check the pulse for 30 seconds"], answer: 1, explanation: "Use the AED as soon as it is available; keep compressions going while pads go on." },
  { id: "bls-12", course: "bls", stem: "After the AED delivers a shock, what do you do next?", options: ["Check the pulse", "Restart CPR immediately, starting with compressions", "Wait for the AED to reanalyse", "Give two breaths and check the pulse"], answer: 1, explanation: "Resume CPR at once for about 2 minutes, then let the AED reanalyse." },
  { id: "bls-13", course: "bls", stem: "The AED says 'no shock advised'. What do you do?", options: ["Stop CPR", "Resume CPR immediately, starting with compressions", "Remove the pads", "Move the patient to the recovery position"], answer: 1, explanation: "No shock advised does not mean a pulse. Resume CPR straight away." },
  { id: "bls-14", course: "bls", stem: "An adult has a definite pulse but is not breathing normally. How often do you give rescue breaths?", options: ["1 breath every 2 to 3 seconds", "1 breath every 6 seconds", "1 breath every 10 seconds", "2 breaths every 30 seconds"], answer: 1, explanation: "Adult rescue breathing: 1 breath every 6 seconds (10 per minute)." },
  { id: "bls-15", course: "bls", stem: "An infant has a pulse but is not breathing normally. How often do you give rescue breaths?", options: ["1 breath every 2 to 3 seconds", "1 breath every 6 seconds", "1 breath every 10 seconds", "Only with compressions"], answer: 0, explanation: "Infants and children: 1 breath every 2 to 3 seconds (20 to 30 per minute)." },
  { id: "bls-16", course: "bls", stem: "An infant with breathing difficulty has a pulse below 60 per minute and signs of poor perfusion despite good ventilation. What do you do?", options: ["Keep ventilating only", "Start chest compressions", "Wait for the pulse to fall further", "Give back blows"], answer: 1, explanation: "In infants and children, a pulse below 60 with poor perfusion despite oxygenation and ventilation needs compressions." },
  { id: "bls-17", course: "bls", stem: "How long should each rescue breath take?", options: ["About 1 second, enough to make the chest rise", "About 3 seconds", "As long as the rescuer can blow", "Half a second, as forcefully as possible"], answer: 0, explanation: "Give each breath over about 1 second with visible chest rise; avoid excessive ventilation." },
  { id: "bls-18", course: "bls", stem: "Why is excessive ventilation harmful during CPR?", options: ["It raises chest pressure and reduces blood returning to the heart", "It makes the AED analyse wrongly", "It causes hypoxia", "It has no effect"], answer: 0, explanation: "Too many or too large breaths raise intrathoracic pressure, reduce venous return and can inflate the stomach." },
  { id: "bls-19", course: "bls", stem: "An advanced airway is in place in an adult in cardiac arrest. How do you ventilate?", options: ["30:2, pausing compressions for breaths", "1 breath every 6 seconds with continuous compressions", "1 breath every 2 seconds", "2 breaths every minute"], answer: 1, explanation: "With an advanced airway in an adult: continuous compressions and 1 breath every 6 seconds." },
  { id: "bls-20", course: "bls", stem: "Interruptions in chest compressions should be kept as short as possible. What is the usual limit?", options: ["Under 10 seconds", "Under 30 seconds", "Under 1 minute", "There is no limit"], answer: 0, explanation: "Keep pauses under 10 seconds; aim for compressions at least 60% of the time." },
  { id: "bls-21", course: "bls", stem: "You suspect an opioid overdose. The patient is unresponsive, not breathing normally, and has a pulse. What is right?", options: ["Give naloxone and wait without ventilating", "Support breathing and give naloxone if available, while activating emergency response", "Start compressions straight away", "Place in the recovery position and leave"], answer: 1, explanation: "With a pulse, support ventilation and give naloxone if available. Without a pulse, start CPR." },
  { id: "bls-22", course: "bls", stem: "A pregnant woman with a visibly enlarged uterus is in cardiac arrest. What helps compressions work?", options: ["Tilt the bed head up 45 degrees", "Manual left uterine displacement during CPR", "Compress higher on the sternum only", "Delay the AED until delivery"], answer: 1, explanation: "Displace the uterus to the left to relieve aortocaval compression while giving high-quality CPR." },
  { id: "bls-23", course: "bls", stem: "You are alone and witness an adult suddenly collapse. After checking the scene and the patient, what comes first?", options: ["Give 2 minutes of CPR before calling", "Call for help or activate emergency response and get an AED, then start CPR", "Give 5 rescue breaths", "Check the pulse for 30 seconds"], answer: 1, explanation: "Sudden witnessed adult collapse is usually cardiac: activate help and get the AED, then start CPR." },
  { id: "bls-24", course: "bls", stem: "What is the best sign that a team's compressions are effective when no monitoring is available?", options: ["The patient's colour changes", "Correct rate, depth and full recoil with minimal interruptions", "The patient gasps", "The rescuer is tired"], answer: 1, explanation: "Without monitoring, deliver the measurable elements of high-quality CPR." },
  { id: "bls-25", course: "bls", stem: "In team CPR, what is closed-loop communication?", options: ["The leader repeats every order twice", "A team member repeats an order back and confirms when it is done", "Only the leader speaks", "Writing every order down"], answer: 1, explanation: "The receiver repeats the order and reports when it is done, so nothing is missed." },

  // ── ACLS ─────────────────────────────────────────────────────────────────
  { id: "acls-01", course: "acls", stem: "An adult in cardiac arrest is in ventricular fibrillation. What is the first treatment?", options: ["Epinephrine 1 mg IV", "Defibrillation as soon as possible", "Amiodarone 300 mg IV", "Synchronised cardioversion"], answer: 1, explanation: "VF and pulseless VT: shock as soon as possible, then resume CPR." },
  { id: "acls-02", course: "acls", stem: "What is the dose and interval of epinephrine in adult cardiac arrest?", options: ["0.1 mg every 10 minutes", "1 mg IV/IO every 3 to 5 minutes", "1 mg IV once only", "3 mg every minute"], answer: 1, explanation: "Epinephrine 1 mg every 3 to 5 minutes." },
  { id: "acls-03", course: "acls", stem: "What is the first dose of amiodarone for VF or pulseless VT that persists after shocks?", options: ["150 mg IV", "300 mg IV/IO bolus", "450 mg IV", "1 mg/kg IV"], answer: 1, explanation: "Amiodarone 300 mg bolus, then 150 mg if needed." },
  { id: "acls-04", course: "acls", stem: "What is the second dose of amiodarone in refractory VF?", options: ["300 mg", "150 mg", "75 mg", "No second dose is given"], answer: 1, explanation: "The second dose is 150 mg." },
  { id: "acls-05", course: "acls", stem: "Which drug is an alternative to amiodarone for shock-refractory VF?", options: ["Adenosine", "Lidocaine", "Atropine", "Diltiazem"], answer: 1, explanation: "Lidocaine 1 to 1.5 mg/kg first dose may be used instead of amiodarone." },
  { id: "acls-06", course: "acls", stem: "A patient in asystole. When should the first dose of epinephrine be given?", options: ["After 3 shocks", "As soon as feasible", "After 10 minutes of CPR", "Never in asystole"], answer: 1, explanation: "In non-shockable rhythms, give epinephrine as soon as feasible." },
  { id: "acls-07", course: "acls", stem: "Should you defibrillate asystole?", options: ["Yes, at maximum energy", "No; continue CPR and give epinephrine, look for reversible causes", "Yes, synchronised", "Only after atropine"], answer: 1, explanation: "Asystole is not shockable." },
  { id: "acls-08", course: "acls", stem: "During CPR, end-tidal CO2 stays below 10 mmHg. What does that most likely mean?", options: ["Return of spontaneous circulation", "Compressions are not generating enough blood flow", "The tube is in the right place and all is well", "The patient is hyperventilated"], answer: 1, explanation: "ETCO2 below 10 mmHg suggests poor CPR quality; improve compressions." },
  { id: "acls-09", course: "acls", stem: "During CPR, ETCO2 suddenly rises from 15 to 42 mmHg. What is the likely cause?", options: ["The tube has moved into the oesophagus", "Return of spontaneous circulation", "A drug error", "Ventilation stopped"], answer: 1, explanation: "An abrupt sustained rise in ETCO2 suggests ROSC; check the pulse at the next rhythm check." },
  { id: "acls-10", course: "acls", stem: "What is the most reliable way to confirm and monitor endotracheal tube placement?", options: ["Listening over the stomach", "Continuous waveform capnography", "Chest rise alone", "Fogging in the tube"], answer: 1, explanation: "Continuous waveform capnography plus clinical assessment." },
  { id: "acls-11", course: "acls", stem: "Which of these is one of the 'H' reversible causes of cardiac arrest?", options: ["Hypovolaemia", "Hypertension", "Hyperglycaemia", "Hypercalcaemia"], answer: 0, explanation: "The Hs: hypovolaemia, hypoxia, hydrogen ion (acidosis), hypo or hyperkalaemia, hypothermia." },
  { id: "acls-12", course: "acls", stem: "Which of these is one of the 'T' reversible causes of cardiac arrest?", options: ["Tachycardia", "Tension pneumothorax", "Tremor", "Tachypnoea"], answer: 1, explanation: "The Ts: tension pneumothorax, tamponade, toxins, thrombosis (pulmonary and coronary)." },
  { id: "acls-13", course: "acls", stem: "A patient with symptomatic bradycardia (hypotension, confusion). What is the first drug?", options: ["Adenosine 6 mg", "Atropine 1 mg IV", "Amiodarone 150 mg", "Epinephrine 1 mg bolus"], answer: 1, explanation: "Atropine 1 mg IV, repeat every 3 to 5 minutes, maximum 3 mg." },
  { id: "acls-14", course: "acls", stem: "What is the maximum total dose of atropine for bradycardia?", options: ["1 mg", "3 mg", "6 mg", "10 mg"], answer: 1, explanation: "Maximum 3 mg." },
  { id: "acls-15", course: "acls", stem: "Atropine has not worked for an unstable bradycardia. What are the next options?", options: ["Adenosine or verapamil", "Transcutaneous pacing, or a dopamine or epinephrine infusion", "Synchronised cardioversion", "Wait and repeat atropine every minute"], answer: 1, explanation: "Pacing, dopamine 5 to 20 mcg/kg/min or epinephrine 2 to 10 mcg/min, and expert help." },
  { id: "acls-16", course: "acls", stem: "A stable patient has a regular narrow-complex tachycardia at 190 per minute. After vagal manoeuvres fail, what is next?", options: ["Adenosine 6 mg rapid IV push with a flush", "Unsynchronised shock", "Atropine 1 mg", "Epinephrine 1 mg"], answer: 0, explanation: "Adenosine 6 mg rapid push, then 12 mg if needed." },
  { id: "acls-17", course: "acls", stem: "What is the second dose of adenosine?", options: ["3 mg", "6 mg", "12 mg", "18 mg"], answer: 2, explanation: "12 mg rapid IV push." },
  { id: "acls-18", course: "acls", stem: "A patient with a tachycardia and a pulse is hypotensive, confused and has chest pain caused by the tachycardia. What is the treatment?", options: ["Adenosine only", "Immediate synchronised cardioversion", "Unsynchronised defibrillation", "Oral beta blocker"], answer: 1, explanation: "Unstable tachycardia with a pulse: synchronised cardioversion." },
  { id: "acls-19", course: "acls", stem: "Why must cardioversion be synchronised in a patient with a pulse?", options: ["To use less energy", "To avoid delivering the shock on the T wave, which can cause VF", "To make the shock painless", "To allow the monitor to record"], answer: 1, explanation: "Synchronisation avoids the relative refractory period on the T wave." },
  { id: "acls-20", course: "acls", stem: "After ROSC, what oxygen saturation target is recommended?", options: ["100% at all times", "92 to 98%", "85 to 88%", "Over 80%"], answer: 1, explanation: "Titrate oxygen to SpO2 92 to 98%; avoid hypoxia and hyperoxia." },
  { id: "acls-21", course: "acls", stem: "After ROSC, what blood pressure target is generally recommended?", options: ["Systolic above 90 mmHg and MAP at least 65 mmHg", "Systolic above 70 mmHg", "MAP above 120 mmHg", "No target"], answer: 0, explanation: "Avoid hypotension: SBP above 90 and MAP at least 65 mmHg." },
  { id: "acls-22", course: "acls", stem: "After ROSC, the ECG shows ST elevation. What is indicated?", options: ["Repeat ECG in 24 hours", "Emergency coronary angiography", "Adenosine", "No further action"], answer: 1, explanation: "ST elevation after ROSC: emergency coronary angiography." },
  { id: "acls-23", course: "acls", stem: "A patient with suspected acute coronary syndrome has no allergy or recent bleeding. Which drug should be given early?", options: ["Aspirin 162 to 325 mg chewed", "Adenosine 6 mg", "Atropine 1 mg", "Amiodarone 150 mg"], answer: 0, explanation: "Aspirin 162 to 325 mg chewed, unless contraindicated." },
  { id: "acls-24", course: "acls", stem: "A patient has a suspected acute stroke. What determines whether IV thrombolysis can be given?", options: ["The patient's age alone", "Time from last known well, and imaging that excludes haemorrhage", "Blood pressure alone", "Whether the family agrees on arrival"], answer: 1, explanation: "Time from last known well (generally within 4.5 hours) and CT excluding haemorrhage, with eligibility criteria." },
  { id: "acls-25", course: "acls", stem: "In a resuscitation team, who should assign roles and summarise the plan?", options: ["Whoever arrives first", "The team leader", "The recorder", "The pharmacist"], answer: 1, explanation: "The team leader assigns roles, directs care and summarises; members use closed-loop communication." },
];

export const LIFE_SUPPORT_EXAM_BANK: ExamQuestion[] = [...CORE_BANK, ...PALS_QUESTIONS, ...NRP_QUESTIONS, ...HS_QUESTIONS];

/** Each bank has its own version, so reviewing one never opens another. BLS and ACLS keep the version already reviewed. */
export const EXAM_BANK_VERSION: Record<ExamCourse, string> = {
  bls: LIFE_SUPPORT_EXAM_BANK_VERSION,
  acls: LIFE_SUPPORT_EXAM_BANK_VERSION,
  pals: PALS_EXAM_BANK_VERSION,
  nrp: NRP_EXAM_BANK_VERSION,
  hs: HS_EXAM_BANK_VERSION,
};

/** Questions as the learner sees them: no answers or explanations. */
export function publicQuestion(q: ExamQuestion) {
  return { id: q.id, stem: q.stem, options: q.options };
}

/** A fair draw: shuffle the course's questions and take the first N. */
export function drawQuestions(course: ExamCourse, n = EXAM_QUESTIONS_PER_ATTEMPT, rand: () => number = Math.random): ExamQuestion[] {
  const pool = LIFE_SUPPORT_EXAM_BANK.filter(q => q.course === course);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(n, pool.length));
}

export function markAttempt(questionIds: string[], answers: Record<string, number>): { correct: number; total: number; percent: number; passed: boolean } {
  const byId = new Map(LIFE_SUPPORT_EXAM_BANK.map(q => [q.id, q]));
  let correct = 0;
  for (const id of questionIds) if (byId.get(id)?.answer === answers[id]) correct++;
  const total = questionIds.length;
  const percent = total ? Math.round((correct / total) * 100) : 0;
  return { correct, total, percent, passed: percent >= EXAM_PASS_PERCENT };
}
