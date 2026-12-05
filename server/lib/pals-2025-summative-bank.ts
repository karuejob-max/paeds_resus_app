/**
 * Canonical PALS 2025 summative question bank (course-level exam, 25 unique stems).
 * Aligned with the 2025 AHA/AAP Guidelines for CPR and ECC (Part 6 Pediatric BLS, Part 8 Pediatric ALS).
 * correctAnswer values are option *indices* at authoring time; seed encodes to option text.
 *
 * Content version 2 (audited 2025-12-05). Replaced items that taught superseded or incorrect points:
 * "CPR coach is a 2025 addition", "20 mL/kg standard bolus", the cuffed-tube rationale, and the "Rule of 60" item.
 */
export const PALS_2025_SUMMATIVE_QUIZ_TITLE = "PALS Summative Exam";

export type PalsSummativeQuestionSeed = {
  question: string;
  options: string[];
  correctAnswer: number | string;
  explanation: string;
};

/** Module 6 §2: reversible causes (H's and T's), 2025 AHA/AAP. */
export const PALS_MODULE6_PEA_SECTION2_HTML = `<h2>Reversible Causes: the H's and T's</h2>
<p>Asystole and pulseless electrical activity (PEA) are not shockable. The priority is high-quality CPR, <strong>epinephrine as early as possible</strong>, and an active search for a reversible cause while CPR continues.</p>
<div class="clinical-note">
  <strong>Epinephrine 0.01 mg/kg IV/IO</strong> (0.1 mL/kg of 0.1 mg/mL), repeated every 3 to 5 minutes. Most paediatric arrests are asphyxial, so ventilation and oxygenation are central.
</div>
<table>
  <thead><tr><th>Cause</th><th>Clues</th><th>Treatment</th></tr></thead>
  <tbody>
    <tr><td><strong>Hypoxia</strong></td><td>Preceding respiratory failure, cyanosis, bradycardia</td><td>Open airway, effective ventilation with oxygen</td></tr>
    <tr><td><strong>Hypovolemia</strong></td><td>Bleeding, diarrhoea, burns, sepsis</td><td>Fluid or blood in aliquots with reassessment; stop bleeding</td></tr>
    <tr><td><strong>Hydrogen ion (acidosis)</strong></td><td>Prolonged arrest, sepsis, DKA</td><td>Ventilation; treat cause; bicarbonate only for specific indications</td></tr>
    <tr><td><strong>Hypoglycemia</strong></td><td>Infants, sepsis, poor intake, insulin</td><td>Check glucose at once; dextrose 0.5 to 1 g/kg</td></tr>
    <tr><td><strong>Hypo-/Hyperkalemia and other electrolytes</strong></td><td>Renal failure, crush injury, diuretics; peaked T waves or wide QRS</td><td>Calcium for hyperkalaemia, bicarbonate, insulin and glucose, salbutamol</td></tr>
    <tr><td><strong>Hypothermia</strong></td><td>Cold exposure, drowning</td><td>Rewarm; continue CPR</td></tr>
    <tr><td><strong>Tension pneumothorax</strong></td><td>Trauma, ventilation, absent breath sounds on one side</td><td>Needle decompression then chest drain</td></tr>
    <tr><td><strong>Tamponade (cardiac)</strong></td><td>Trauma, post-cardiac surgery</td><td>Pericardiocentesis</td></tr>
    <tr><td><strong>Toxins</strong></td><td>Opioids, calcium-channel blockers, local anaesthetic, sodium-channel blockers</td><td>Antidotes (naloxone, calcium, lipid emulsion, bicarbonate); poison centre advice</td></tr>
    <tr><td><strong>Thrombosis</strong> (pulmonary or coronary)</td><td>Central line, congenital heart disease, thrombophilia</td><td>Expert advice, thrombolysis, ECPR where available</td></tr>
  </tbody>
</table>
<p>Use point-of-care ultrasound only if it does not interrupt compressions for more than 10 seconds.</p>`;

export const PALS_2025_SUMMATIVE_QUESTIONS: PalsSummativeQuestionSeed[] = [
  {
    question:
      "Which component of the Pediatric Assessment Triangle (PAT) evaluates the child's neurological status?",
    options: ["Appearance", "Work of Breathing", "Circulation to the Skin", "Disability"],
    correctAnswer: 0,
    explanation:
      "Appearance (tone, interactiveness, consolability, look/gaze, speech/cry) reflects brain perfusion and oxygenation and is assessed from the doorway before touching the child.",
  },
  {
    question:
      "A 3-year-old is lethargic, breathing quickly with grunting, and has pale mottled skin. All three sides of the triangle are abnormal. What does this indicate?",
    options: ["Cardiopulmonary failure needing immediate resuscitation", "A primary CNS problem", "Mild respiratory distress", "Compensated shock"],
    correctAnswer: 0,
    explanation:
      "When appearance, breathing and circulation are all abnormal the child is in cardiopulmonary failure and needs immediate intervention.",
  },
  {
    question:
      "What is the correct compression-to-ventilation ratio for 2-rescuer paediatric CPR (infant or child before puberty) when an advanced airway is NOT in place?",
    options: ["30:2", "15:2", "10:1", "Continuous compressions with 1 breath every 6 seconds"],
    correctAnswer: 1,
    explanation:
      "Two rescuers use 15:2 for infants and children; a single rescuer uses 30:2.",
  },
  {
    question:
      "In the 2025 guidelines, what arterial diastolic blood pressure should CPR aim for when invasive monitoring is available?",
    options: ["At least 20 mmHg in all ages", "At least 25 mmHg in infants and 30 mmHg in children", "At least 40 mmHg in infants", "At least 50 mmHg in children"],
    correctAnswer: 1,
    explanation:
      "Diastolic pressure reflects coronary perfusion; the targets are 25 mmHg in infants and 30 mmHg in children.",
  },
  {
    question:
      "Which statement about endotracheal tubes in infants and children is consistent with the 2025 guidelines?",
    options: ["Cuffed tubes are reasonable and, with correct sizing and cuff-pressure monitoring, are preferred when expertise is available", "Uncuffed tubes are mandatory below 8 years", "Tubes are never needed in arrest", "Cuff pressure should be kept above 50 cm H₂O"],
    correctAnswer: 0,
    explanation:
      "Cuffed tubes reduce leak and re-intubation. Choose the correct size and monitor the cuff pressure.",
  },
  {
    question:
      "A 4-year-old with septic shock has received two 20 mL/kg crystalloid aliquots with persistent poor perfusion and cold extremities. What is the next step?",
    options: ["Start an epinephrine or norepinephrine infusion, chosen to the clinical picture", "A third bolus of 40 mL/kg", "Dopamine only", "Wait for blood cultures"],
    correctAnswer: 0,
    explanation:
      "For fluid-refractory septic shock epinephrine or norepinephrine are recommended as first-line vasoactive drugs.",
  },
  {
    question:
      "A child in asystole has had CPR started and IO access obtained. When should epinephrine be given?",
    options: ["As soon as possible, then every 3 to 5 minutes", "After the second rhythm check", "After 10 minutes of CPR", "Only if the ETCO₂ is above 20 mmHg"],
    correctAnswer: 0,
    explanation:
      "For non-shockable rhythms epinephrine is given as early as possible.",
  },
  {
    question:
      "A child in VF has received a 2 J/kg shock and 2 minutes of CPR with VF persisting. What energy is recommended for the next shock?",
    options: ["2 J/kg", "4 J/kg", "6 J/kg", "1 J/kg"],
    correctAnswer: 1,
    explanation:
      "The second shock is 4 J/kg, with epinephrine after it; later shocks are at least 4 J/kg up to 10 J/kg or the adult dose.",
  },
  {
    question:
      "In shock-refractory VF or pulseless VT, which statement about antiarrhythmic drugs is correct?",
    options: ["Amiodarone 5 mg/kg or lidocaine 1 mg/kg may be given", "Calcium is the first-line antiarrhythmic", "Adenosine 0.1 mg/kg is first-line", "No drug is ever recommended"],
    correctAnswer: 0,
    explanation:
      "Amiodarone 5 mg/kg or lidocaine 1 mg/kg are options after unsuccessful defibrillation and epinephrine.",
  },
  {
    question:
      "A 6-month-old is bradycardic at 50/min, floppy and cyanosed after a choking episode. What is the correct first intervention?",
    options: ["Open the airway and ventilate with oxygen", "Give atropine before anything else", "Synchronised cardioversion", "Give adenosine"],
    correctAnswer: 0,
    explanation:
      "Paediatric bradycardia is usually caused by hypoxia. Oxygenation and ventilation come first; start CPR if the rate stays below 60/min with poor perfusion.",
  },
  {
    question:
      "What is the primary aim of temperature management after ROSC in a comatose child?",
    options: ["Prevent fever, using either normothermia or mild hypothermia for several days", "Keep the child as hot as possible", "Rewarm to 39 °C", "Temperature is not important"],
    correctAnswer: 0,
    explanation:
      "Fever must be avoided. Either normothermia or hypothermia for 2 to 5 days may be used.",
  },
  {
    question:
      "Which statement best describes the 2025 AHA Chain of Survival?",
    options: ["One universal chain for adult and paediatric, in-hospital and out-of-hospital cardiac arrest", "Four separate chains", "A chain for adults only", "A chain with no recovery link"],
    correctAnswer: 0,
    explanation:
      "The 2025 guidelines use a single six-link chain: recognition and activation, high-quality CPR, defibrillation, advanced resuscitation, post-arrest care, recovery.",
  },
  {
    question:
      "Which team member's role is to monitor CPR quality and give real-time feedback on rate, depth and recoil?",
    options: ["CPR coach or the team leader using feedback devices", "Pharmacist", "Family member", "Security officer"],
    correctAnswer: 0,
    explanation:
      "Real-time feedback by a coach or device improves compression quality; the team leader coordinates and ensures it is happening.",
  },
  {
    question:
      "What compression depth is recommended for an infant in cardiac arrest?",
    options: ["About 2 cm", "About 4 cm (at least one-third of chest depth)", "About 6 cm", "As deep as possible"],
    correctAnswer: 1,
    explanation:
      "Compress at least one-third of the AP diameter: about 4 cm (1.5 inches) in infants and 5 cm (2 inches) in children.",
  },
  {
    question:
      "A 5-year-old has a pulse but is breathing inadequately and needs rescue breaths. What rate is recommended?",
    options: ["1 breath every 2 to 3 seconds (20 to 30 per minute)", "1 breath every 6 seconds", "40 per minute", "Continuous insufflation"],
    correctAnswer: 0,
    explanation:
      "For infants and children with a pulse receiving breaths, a rate of 20 to 30 per minute is recommended.",
  },
  {
    question:
      "What is the maximum single dose of amiodarone in paediatric cardiac arrest?",
    options: ["150 mg", "300 mg", "450 mg", "600 mg"],
    correctAnswer: 1,
    explanation:
      "A single bolus is 5 mg/kg up to 300 mg; repeat doses (up to two) are limited to 150 mg.",
  },
  {
    question:
      "A 2-year-old has stable regular narrow-complex tachycardia at 240/min with a fixed rate and no P waves. Vagal manoeuvres fail. Which drug is used first?",
    options: ["Adenosine 0.1 mg/kg rapid push (maximum 6 mg)", "Amiodarone infusion", "Verapamil", "Atropine"],
    correctAnswer: 0,
    explanation:
      "Adenosine is first-line, with a rapid flush, then 0.2 mg/kg (maximum 12 mg) if needed.",
  },
  {
    question:
      "What are the recommended energy doses for synchronised cardioversion of unstable SVT with a pulse?",
    options: ["0.1 J/kg then 0.2 J/kg", "0.5 to 1 J/kg, then 2 J/kg", "4 J/kg then 10 J/kg", "Fixed 200 J"],
    correctAnswer: 1,
    explanation:
      "Start with 0.5 to 1 J/kg and increase to 2 J/kg if unsuccessful.",
  },
  {
    question:
      "After ROSC, what SpO₂ range should be targeted?",
    options: ["90 to 94%", "94 to 99%", "100% always", "85 to 90%"],
    correctAnswer: 1,
    explanation:
      "Titrate oxygen to 94% to 99% and avoid hyperoxia and hypoxaemia.",
  },
  {
    question:
      "A child collapses and is unresponsive with no normal breathing. You cannot feel a pulse within 10 seconds. What is your first action?",
    options: ["Start chest compressions with breaths and call for help and a defibrillator", "Wait for the ambulance", "Give fluid", "Do a head-to-toe examination"],
    correctAnswer: 0,
    explanation:
      "Start CPR at once and attach a monitor or defibrillator as soon as possible.",
  },
  {
    question:
      "Which sign is typical of upper airway obstruction?",
    options: ["Inspiratory stridor", "Expiratory wheeze", "Fine crackles", "Grunting"],
    correctAnswer: 0,
    explanation:
      "Stridor, especially inspiratory, points to the upper airway; wheeze indicates lower airway obstruction, and grunting or crackles suggest lung tissue disease.",
  },
  {
    question:
      "In septic shock, how should crystalloid fluid be given according to the 2025 guidelines?",
    options: ["10 or 20 mL/kg aliquots with reassessment after each", "A fixed 60 mL/kg in 15 minutes", "Only colloid", "None, under any circumstance"],
    correctAnswer: 0,
    explanation:
      "Give isotonic crystalloid in 10 or 20 mL/kg aliquots and reassess perfusion and signs of overload after each.",
  },
  {
    question:
      "A 7-year-old with severe choking is conscious but cannot cough, cry or speak. What is recommended?",
    options: ["Alternating 5 back blows and 5 abdominal thrusts until relieved or unresponsive", "Blind finger sweeps", "Chest compressions only", "Wait and watch"],
    correctAnswer: 0,
    explanation:
      "The 2025 guidelines use alternating back blows and abdominal thrusts for children; infants receive back blows and chest thrusts.",
  },
  {
    question:
      "In a 2025 PALS post-arrest team, which action is part of multimodal neuroprognostication?",
    options: ["Combining examination, EEG, imaging, evoked potentials and biomarkers, after sedation effects have cleared", "Using one pupil examination at ROSC", "Using CPR duration alone", "Using the ETCO₂ alone"],
    correctAnswer: 0,
    explanation:
      "Outcome prediction must use several modalities, interpreted by experienced clinicians after confounders are excluded.",
  },
  {
    question:
      "Which of the following is a reversible cause (an 'H') that must be checked in every paediatric arrest?",
    options: ["Hypoglycemia", "Happiness", "Hypertension", "Hyperphagia"],
    correctAnswer: 0,
    explanation:
      "Hypoglycemia, along with hypoxia, hypovolaemia, hydrogen ion (acidosis), potassium abnormalities and hypothermia, is a reversible cause.",
  },
];
