/**
 * PALS cognitive coursework, aligned with the 2025 AHA/AAP Guidelines for CPR and ECC
 * (Part 6 Pediatric BLS, Part 8 Pediatric Advanced Life Support; Circulation 2025).
 *
 * Content version 2 (audited 2025-12-05). Corrections to the earlier seed text:
 *   - "Recovery was introduced as a sixth link in 2025" removed (introduced 2020; the 2025 guideline uses ONE universal chain)
 *   - fluid in septic shock is 10 or 20 mL/kg aliquots with reassessment after each (not a fixed 40-60 mL/kg target)
 *   - FBAO: children alternate 5 back blows and 5 abdominal thrusts; infants 5 back blows and 5 chest thrusts
 *   - infant compressions: heel of one hand or two-thumb encircling technique; two-finger technique removed
 *   - synchronized cardioversion: 0.5 to 1 J/kg, then 2 J/kg (not 1 to 2 J/kg)
 *   - the SVT sotalol line restated to the actual recommendation (when expert help is not available)
 *   - "rehabilitation referral is a 2025 mandate" removed; survivors should be assessed for needs within the first year
 *   - ETCO2 is a CPR-quality marker only; a single cutoff must not be used to stop resuscitation
 *   - post-ROSC: SpO2 94-99%, normocapnia, prevent fever (core 37.5 C or less), BP above the 10th percentile, continuous EEG
 * Clinical review: the clinical reviewer is the course owner. Learners can flag errors from the player.
 */
import { PALS_MODULE6_PEA_SECTION2_HTML } from "./pals-2025-summative-bank";

export const PALS_CONTENT_VERSION = "2025-aha-aap-v2";

export const PALS_MODULES = [
  {
    order: 1,
    title: "Module 1: Introduction to PALS & Pediatric Assessment",
    description:
      "Understand the scope of PALS, master the Pediatric Assessment Triangle (PAT), and perform a systematic primary and secondary assessment.",
    content:
      "This module introduces the fundamental concepts of PALS and equips learners with the pediatric assessment skills used in every later module.",
    duration: 60,
    sections: [
      {
        order: 1,
        title: "Introduction to PALS: Mission and the Universal Chain of Survival",
        content: `<h2>Why PALS Matters</h2>
<p>Pediatric Advanced Life Support (PALS) is built around a systematic approach: <strong>recognise a child who is becoming sicker, treat the cause early, and prevent cardiac arrest</strong>. Most paediatric arrests are the end of respiratory failure or shock, not a sudden rhythm problem, so early recognition changes outcomes.</p>
<div class="clinical-note">
  <strong>The Paeds Resus mission:</strong> to reduce preventable deaths with practical, rollout-ready improvements for low-resource hospitals. PALS is a cornerstone of this mission.
</div>
<h3>The 2025 Universal Chain of Survival</h3>
<p>The 2025 guidelines use <strong>one</strong> Chain of Survival for all cardiac arrests: adult and paediatric, in hospital and out of hospital. Its six links are:</p>
<ol>
  <li>Recognition and emergency activation</li>
  <li>High-quality CPR (compressions and breaths)</li>
  <li>Defibrillation</li>
  <li>Advanced resuscitation</li>
  <li>Post-cardiac arrest care</li>
  <li>Recovery and survivorship</li>
</ol>
<p>Prevention and preparedness (recognising the deteriorating child, training, equipment) happen before the chain starts and are the focus of most of this course. The Recovery link was added in 2020 and is kept in the single 2025 chain.</p>
<h3>What changed in 2025 that matters most to you</h3>
<ul>
  <li>Alternating 5 back blows and 5 abdominal thrusts for children with severe choking; infants get 5 back blows and 5 chest thrusts</li>
  <li>Infant compressions with the heel of one hand or the two-thumb encircling technique (the two-finger technique is removed)</li>
  <li>Epinephrine as early as possible for non-shockable rhythms; epinephrine if defibrillation is not immediately possible</li>
  <li>Septic shock fluid in 10 or 20 mL/kg aliquots with frequent reassessment; epinephrine or norepinephrine for fluid-refractory shock</li>
  <li>IV sotalol as an option for refractory SVT when expert help is not available</li>
  <li>New post-arrest recommendations: prevent fever, blood pressure above the 10th percentile, continuous EEG, and multimodal neuroprognostication</li>
  <li>Family presence should be offered during resuscitation, with a team member to support them</li>
</ul>`,
      },
      {
        order: 2,
        title: "The Pediatric Assessment Triangle (PAT)",
        content: `<h2>Rapid visual assessment: the PAT</h2>
<p>The PAT is a quick visual and auditory assessment done in the first 30 seconds, <em>before touching the child</em>. It tells you whether the child is sick, which system is failing, and how urgent the response is.</p>
<ul>
  <li><strong>Appearance</strong> (TICLS: Tone, Interactiveness, Consolability, Look/Gaze, Speech/Cry): reflects brain perfusion and oxygenation. It is the most sensitive single sign.</li>
  <li><strong>Work of breathing:</strong> abnormal sounds (stridor, wheeze, grunting), position (tripod, sniffing), retractions, nasal flaring, head bobbing</li>
  <li><strong>Circulation to skin:</strong> pallor, mottling, cyanosis</li>
</ul>
<table>
  <thead><tr><th>Appearance</th><th>Breathing</th><th>Circulation</th><th>Likely problem</th></tr></thead>
  <tbody>
    <tr><td>Abnormal</td><td>Normal</td><td>Normal</td><td>Primary CNS or metabolic problem (for example hypoglycaemia, seizure, poisoning)</td></tr>
    <tr><td>Abnormal</td><td>Abnormal</td><td>Normal</td><td>Respiratory distress</td></tr>
    <tr><td>Abnormal</td><td>Abnormal</td><td>Abnormal</td><td>Cardiopulmonary failure: act immediately</td></tr>
    <tr><td>Normal</td><td>Abnormal</td><td>Normal</td><td>Respiratory distress, compensated</td></tr>
    <tr><td>Abnormal</td><td>Normal</td><td>Abnormal</td><td>Shock</td></tr>
  </tbody>
</table>
<div class="clinical-note">
  <strong>Key principle:</strong> any abnormal side of the triangle means the child needs attention now. A child who looks "quiet" or "sleepy" may be very sick.
</div>`,
      },
      {
        order: 3,
        title: "Systematic Primary Assessment: ABCDE",
        content: `<h2>Hands-on assessment: assess, identify, intervene</h2>
<p>At each step, <strong>evaluate, identify the problem, intervene, then reassess</strong>. Fix the airway before moving on to circulation.</p>
<ul>
  <li><strong>A, Airway:</strong> patent, maintainable with positioning or suction, or needs an adjunct or advanced airway? Look for stridor, gurgling, snoring, foreign body.</li>
  <li><strong>B, Breathing:</strong> rate and effort, air entry, breath sounds, <strong>SpO₂</strong>, and ETCO₂ if available</li>
  <li><strong>C, Circulation:</strong> heart rate, central and peripheral pulses, capillary refill, skin temperature, <strong>blood pressure</strong>, urine output, and, in the arrest, rhythm</li>
  <li><strong>D, Disability:</strong> AVPU or GCS, pupils, posture, and <strong>glucose (mmol/L)</strong>. Treat low glucose at once.</li>
  <li><strong>E, Exposure:</strong> undress fully to look for rash, bruising, bleeding, burns or injury; keep the child warm; check temperature</li>
</ul>
<h3>Secondary assessment</h3>
<p>After stabilisation take a focused history (<strong>SAMPLE</strong>: Signs and symptoms, Allergies, Medications, Past history, Last meal, Events) and a head-to-toe examination, and plan investigations and disposition.</p>
<div class="warning-note">
  <strong>Unresponsive and not breathing normally?</strong> Stop assessing and start the BLS and cardiac arrest pathway at once. Check the pulse for no more than 10 seconds; if you are not sure, start CPR.
</div>`,
      },
      {
        order: 4,
        title: "Vital Signs by Age & Recognising Distress, Failure and Shock",
        content: `<h2>Know the numbers, and what they mean</h2>
<p>Typical awake ranges (approximate; use your hospital chart):</p>
<table>
  <thead><tr><th>Age</th><th>Heart rate</th><th>Respiratory rate</th><th>Hypotension: systolic BP below</th></tr></thead>
  <tbody>
    <tr><td>Infant (under 1 year)</td><td>100 to 160</td><td>30 to 60</td><td>70 mmHg</td></tr>
    <tr><td>Toddler (1 to 3 years)</td><td>90 to 150</td><td>24 to 40</td><td>70 + (2 x age in years)</td></tr>
    <tr><td>Preschool (3 to 5 years)</td><td>80 to 140</td><td>22 to 34</td><td>70 + (2 x age in years)</td></tr>
    <tr><td>School age (6 to 12 years)</td><td>70 to 120</td><td>18 to 30</td><td>70 + (2 x age in years)</td></tr>
    <tr><td>Adolescent (over 12 years)</td><td>60 to 100</td><td>12 to 20</td><td>90 mmHg</td></tr>
  </tbody>
</table>
<p>Sleeping heart rates are lower; fever, crying and pain raise heart rate. Always interpret numbers with the child's appearance.</p>
<table>
  <thead><tr><th>Condition</th><th>Key signs</th><th>Immediate goal</th></tr></thead>
  <tbody>
    <tr><td><strong>Respiratory distress</strong></td><td>Increased work of breathing, tachypnoea, normal or mildly low SpO₂, alert</td><td>Support breathing, oxygen, treat cause, prevent exhaustion</td></tr>
    <tr><td><strong>Respiratory failure</strong></td><td>Altered mental status, weak or absent effort, poor air entry, cyanosis or low SpO₂ despite oxygen, bradypnoea</td><td>Assist ventilation, secure the airway</td></tr>
    <tr><td><strong>Compensated shock</strong></td><td>Tachycardia, cool extremities, delayed capillary refill, weak peripheral pulses, <strong>normal blood pressure</strong></td><td>Treat now. Blood pressure falls late.</td></tr>
    <tr><td><strong>Hypotensive shock</strong></td><td>Hypotension, weak central pulses, altered mental status, bradycardia as a late sign</td><td>Immediate resuscitation, vasoactive support, expert help</td></tr>
  </tbody>
</table>
<div class="warning-note">
  <strong>Bradycardia in a sick child</strong> is usually caused by hypoxia and is a pre-arrest sign. Oxygenate and ventilate first.
</div>`,
      },
    ],
    quiz: {
      title: "Check: Introduction to PALS & Pediatric Assessment",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "Which component of the Pediatric Assessment Triangle best reflects brain perfusion and oxygenation?",
          options: JSON.stringify(["Appearance", "Work of breathing", "Circulation to skin", "Temperature"]),
          correctAnswer: "Appearance",
          explanation: "Appearance (tone, interactiveness, consolability, look/gaze, speech/cry) is the most sensitive indicator of brain perfusion and oxygenation.",
        },
        {
          order: 2,
          questionText: "The 2025 AHA Chain of Survival for cardiac arrest is:",
          options: JSON.stringify([
            "Separate chains for adults, children, in-hospital and out-of-hospital",
            "A single universal chain for adult and paediatric, in-hospital and out-of-hospital arrest, ending with recovery",
            "A five-link chain without recovery",
            "Only for out-of-hospital arrest",
          ]),
          correctAnswer: "A single universal chain for adult and paediatric, in-hospital and out-of-hospital arrest, ending with recovery",
          explanation: "The 2025 guidelines reverted to one universal chain with six links: recognition and activation, high-quality CPR, defibrillation, advanced resuscitation, post-arrest care, and recovery.",
        },
        {
          order: 3,
          questionText: "A child has increased work of breathing and tachypnoea, but is alert and the SpO₂ is 94% on oxygen. This is best described as:",
          options: JSON.stringify(["Respiratory failure", "Compensated shock", "Respiratory distress", "Decompensated shock"]),
          correctAnswer: "Respiratory distress",
          explanation: "Distress means increased work of breathing with adequate gas exchange and preserved mental status. Failure brings altered consciousness, poor effort, or cyanosis.",
        },
        {
          order: 4,
          questionText: "A 4-year-old has a heart rate of 170, cool hands, capillary refill of 5 seconds and a blood pressure of 95/60. The best description is:",
          options: JSON.stringify(["Normal for age", "Compensated shock", "Hypotensive shock", "Respiratory failure"]),
          correctAnswer: "Compensated shock",
          explanation: "Tachycardia and poor perfusion with a normal blood pressure is compensated shock. Hypotension appears late. The lower limit of systolic pressure at 4 years is about 78 mmHg (70 + 2 x 4).",
        },
        {
          order: 5,
          questionText: "In the primary assessment, which finding must be checked and corrected during 'D' (disability)?",
          options: JSON.stringify(["Blood glucose", "Haemoglobin", "Urea", "Chest X-ray"]),
          correctAnswer: "Blood glucose",
          explanation: "A low glucose is a rapidly reversible cause of altered mental status and cardiac arrest. Check it early and treat it at once.",
        },
      ],
    },
  },
  {
    order: 2,
    title: "Module 2: Basic Life Support (BLS) for Infants & Children",
    description:
      "Deliver high-quality CPR, use an AED, and manage foreign-body airway obstruction according to the 2025 pediatric BLS guidelines.",
    content: "This module covers the essential skills of pediatric BLS, the foundation for all advanced interventions.",
    duration: 50,
    sections: [
      {
        order: 1,
        title: "High-Quality CPR: Infants and Children",
        content: `<h2>High-quality CPR is the foundation</h2>
<p>For infants and children, <strong>breaths are as important as compressions</strong>, because most paediatric arrests are caused by a respiratory problem. Healthcare providers give conventional CPR with compressions and breaths.</p>
<ul>
  <li><strong>Check responsiveness and breathing</strong>; check a pulse (brachial in infants, carotid or femoral in children) for <strong>no more than 10 seconds</strong>. If there is no pulse, or you are unsure, start compressions. Start CPR for a heart rate under 60/min with poor perfusion despite oxygenation and ventilation.</li>
  <li><strong>Rate:</strong> 100 to 120 compressions per minute</li>
  <li><strong>Depth:</strong> at least one-third of the chest's anterior-posterior diameter: about <strong>4 cm (1.5 inches) in infants</strong> and <strong>5 cm (2 inches) in children</strong></li>
  <li><strong>Full recoil</strong> after every compression; do not lean on the chest</li>
  <li><strong>Minimise interruptions</strong>: keep each pause under 10 seconds</li>
  <li><strong>Avoid excessive ventilation</strong>. Each breath takes about 1 second and should make the chest rise.</li>
  <li><strong>Change compressors</strong> every 2 minutes, or sooner if tired</li>
</ul>
<h3>Technique</h3>
<ul>
  <li><strong>Infant:</strong> use the <strong>two-thumb encircling-hands technique</strong> when two rescuers are present and the chest can be encircled; otherwise the <strong>heel of one hand</strong>. The two-finger technique is no longer recommended. Compress the lower half of the sternum, just below the nipple line.</li>
  <li><strong>Child:</strong> heel of one hand (or two hands for a larger child) on the lower half of the sternum. For a child at or beyond puberty use the adult technique.</li>
</ul>
<h3>Compression-to-ventilation ratio (no advanced airway)</h3>
<table>
  <thead><tr><th>Situation</th><th>Ratio</th></tr></thead>
  <tbody>
    <tr><td>One rescuer, any age</td><td><strong>30:2</strong></td></tr>
    <tr><td>Two rescuers, infant or child (before puberty)</td><td><strong>15:2</strong></td></tr>
    <tr><td>Two rescuers, after puberty</td><td><strong>30:2</strong></td></tr>
    <tr><td>Advanced airway in place</td><td>Continuous compressions (100 to 120/min) and <strong>1 breath every 2 to 3 seconds (20 to 30 breaths/min)</strong></td></tr>
  </tbody>
</table>
<h3>Breathing support when there is a pulse</h3>
<p>For a child with a pulse of 60/min or more who is not breathing adequately, give <strong>1 breath every 2 to 3 seconds (20 to 30 per minute)</strong> and check the pulse every 2 minutes.</p>`,
      },
      {
        order: 2,
        title: "Automated External Defibrillator (AED) Use",
        content: `<h2>AED in infants and children</h2>
<p>Attach an AED <strong>as soon as possible</strong> to a child in cardiac arrest, while CPR continues. Follow the prompts.</p>
<ul>
  <li><strong>Pads:</strong> use paediatric pads with a paediatric attenuator (dose reducer) if available for infants and children (up to about 8 years or 25 kg). If none are available, use adult pads; ensure the pads do not touch or overlap.</li>
  <li><strong>Infants:</strong> a manual defibrillator is preferred. If not available, use an AED with a paediatric dose attenuator; if neither is available, use an AED without an attenuator.</li>
  <li><strong>Placement:</strong> anterolateral (right upper chest and left lower chest), or anterior-posterior (front and back) in small children when pads would touch</li>
  <li>Resume CPR immediately after the shock</li>
</ul>
<div class="warning-note">
  <strong>Never delay CPR.</strong> If an AED or defibrillator is not immediately available, continue high-quality CPR until it is.
</div>`,
      },
      {
        order: 3,
        title: "Foreign-Body Airway Obstruction (FBAO): 2025 Update",
        content: `<h2>Severe choking</h2>
<p>A child with severe FBAO cannot cough, cry, or breathe; they may clutch the throat, be silent, and become cyanosed. A child who coughs forcefully has a mild obstruction: encourage coughing and watch.</p>
<table>
  <thead><tr><th>Patient</th><th>2025 treatment (conscious)</th></tr></thead>
  <tbody>
    <tr><td><strong>Child (1 year to puberty)</strong></td><td>Repeated cycles of <strong>5 back blows alternating with 5 abdominal thrusts</strong>, starting with back blows, until the object comes out or the child becomes unresponsive</td></tr>
    <tr><td><strong>Infant (under 1 year)</strong></td><td>Repeated cycles of <strong>5 back blows alternating with 5 chest thrusts</strong> (heel of one hand). <strong>Abdominal thrusts are not used in infants.</strong></td></tr>
  </tbody>
</table>
<h3>If the child or infant becomes unresponsive</h3>
<ul>
  <li>Call for help and start CPR (compressions then breaths). Before each breath look in the mouth and remove an object only if you can <strong>see</strong> it.</li>
  <li><strong>No blind finger sweeps.</strong></li>
  <li>Continue CPR until help arrives or the child recovers; any child who has been given abdominal or chest thrusts needs medical review</li>
</ul>`,
      },
      {
        order: 4,
        title: "Special Points in Pediatric BLS",
        content: `<h2>Practical points</h2>
<ul>
  <li><strong>Witnessed sudden collapse</strong> with no phone: activate help and fetch the AED, then start CPR. <strong>Unwitnessed arrest</strong> in a child: give 2 minutes of CPR first, then activate help.</li>
  <li>Lay rescuers should give breaths if they are able and willing. If not, compressions alone are better than nothing.</li>
  <li><strong>Opioid overdose</strong>: if the child has a pulse but is not breathing, give rescue breaths and naloxone (if available), without delaying CPR with breaths if there is no pulse</li>
  <li>Family presence: offer families the option of being present, and designate a team member to support them</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: Basic Life Support",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "What is the compression-to-ventilation ratio for two healthcare providers performing CPR on a 3-year-old without an advanced airway?",
          options: JSON.stringify(["30:2", "15:2", "5:1", "Continuous compressions only"]),
          correctAnswer: "15:2",
          explanation: "With two rescuers before puberty the ratio is 15:2. A single rescuer uses 30:2 for any age.",
        },
        {
          order: 2,
          questionText: "Which techniques are recommended for chest compressions in an infant in 2025?",
          options: JSON.stringify([
            "Two fingers on the lower sternum only",
            "The two-thumb encircling technique or the heel of one hand; the two-finger technique is removed",
            "Two hands, 5 cm depth",
            "Compress the abdomen",
          ]),
          correctAnswer: "The two-thumb encircling technique or the heel of one hand; the two-finger technique is removed",
          explanation: "The 2025 guidelines specifically eliminate the two-finger technique for infants.",
        },
        {
          order: 3,
          questionText: "A conscious 5-year-old has severe choking and is silent and cyanosed. What is the correct sequence?",
          options: JSON.stringify([
            "Abdominal thrusts only",
            "Blind finger sweeps",
            "Repeated cycles of 5 back blows alternating with 5 abdominal thrusts, starting with back blows",
            "Start CPR at once",
          ]),
          correctAnswer: "Repeated cycles of 5 back blows alternating with 5 abdominal thrusts, starting with back blows",
          explanation: "The 2025 guidelines changed the child sequence from abdominal thrusts alone to alternating back blows and abdominal thrusts.",
        },
        {
          order: 4,
          questionText: "A 6-month-old infant has severe choking. What is the recommended treatment?",
          options: JSON.stringify([
            "5 back blows alternating with 5 abdominal thrusts",
            "5 back blows alternating with 5 chest thrusts; abdominal thrusts are not used in infants",
            "Blind finger sweep",
            "Shake the infant",
          ]),
          correctAnswer: "5 back blows alternating with 5 chest thrusts; abdominal thrusts are not used in infants",
          explanation: "Infants receive back blows and chest thrusts. Abdominal thrusts are not recommended in infants.",
        },
        {
          order: 5,
          questionText: "What depth of compression is recommended for an infant, and for a child?",
          options: JSON.stringify([
            "About 4 cm (1.5 inches) in infants and about 5 cm (2 inches) in children, at least one-third of chest depth",
            "2 cm for both",
            "6 cm for both",
            "Depth does not matter",
          ]),
          correctAnswer: "About 4 cm (1.5 inches) in infants and about 5 cm (2 inches) in children, at least one-third of chest depth",
          explanation: "Compress at least one-third of the anterior-posterior diameter, about 4 cm in infants and 5 cm in children, at 100 to 120 per minute with full recoil.",
        },
        {
          order: 6,
          questionText: "For a child with a pulse and inadequate breathing, the breathing rate is:",
          options: JSON.stringify(["1 breath every 2 to 3 seconds (20 to 30/min)", "1 breath every 6 seconds", "40 to 60 per minute", "As fast as possible"]),
          correctAnswer: "1 breath every 2 to 3 seconds (20 to 30/min)",
          explanation: "A rate of 20 to 30 breaths per minute is recommended for infants and children who have a pulse and need breaths, or who have an advanced airway during CPR.",
        },
      ],
    },
  },
  {
    order: 3,
    title: "Module 3: Airway Management & Oxygen Delivery",
    description:
      "Select oxygen delivery devices, perform airway maneuvers and bag-mask ventilation, and understand advanced airway indications and confirmation.",
    content: "This module focuses on maintaining a patent airway and delivering adequate oxygen to prevent respiratory arrest.",
    duration: 50,
    sections: [
      {
        order: 1,
        title: "Oxygen Delivery Devices and Titration",
        content: `<h2>Oxygen is a drug</h2>
<p>Give oxygen to any child who is hypoxaemic or in significant distress or shock, and <strong>titrate</strong> to the child's condition. Avoid prolonged hyperoxia.</p>
<table>
  <thead><tr><th>Device</th><th>Flow</th><th>Approximate FiO₂</th><th>Use</th></tr></thead>
  <tbody>
    <tr><td>Nasal cannula</td><td>0.25 to 4 L/min</td><td>24 to 40%</td><td>Mild hypoxaemia</td></tr>
    <tr><td>Simple face mask</td><td>6 to 10 L/min</td><td>35 to 60%</td><td>Moderate hypoxaemia</td></tr>
    <tr><td>Non-rebreather mask with reservoir</td><td>10 to 15 L/min</td><td>60 to 95%</td><td>Severe hypoxaemia, shock, arrest</td></tr>
    <tr><td>High-flow nasal cannula</td><td>Weight-based</td><td>Titrated, heated and humidified</td><td>Distress, bronchiolitis, early failure</td></tr>
    <tr><td>Bag-mask with reservoir</td><td>10 to 15 L/min</td><td>Up to 100%</td><td>Assisted ventilation</td></tr>
  </tbody>
</table>
<div class="clinical-note">
  <strong>Targets:</strong> in a deteriorating child give high-flow oxygen first. Once stable, wean to the <strong>lowest oxygen that keeps SpO₂ at 94% to 99%</strong> (after ROSC, a recommended range). Do not leave a child on 100% oxygen without reason.
</div>`,
      },
      {
        order: 2,
        title: "Basic Airway Maneuvers and Bag-Mask Ventilation",
        content: `<h2>Open the airway first</h2>
<ul>
  <li><strong>Head tilt, chin lift</strong> for most patients; <strong>jaw thrust</strong> when cervical spine injury is suspected. In an infant keep the head in the neutral "sniffing" position; avoid hyperextension, and use a small shoulder roll if the head is flexed.</li>
  <li><strong>Suction</strong> the mouth and nose under direct vision if there are secretions or vomit</li>
  <li><strong>Oropharyngeal airway</strong> (OPA) in an unconscious child with no gag reflex; measure from the corner of the mouth to the angle of the jaw. <strong>Nasopharyngeal airway</strong> in a child with an intact gag who needs an adjunct; avoid if there is a base-of-skull fracture.</li>
</ul>
<h3>Bag-mask ventilation (BMV)</h3>
<ul>
  <li>Choose a mask that covers the nose and mouth without pressing on the eyes; use the <strong>E-C clamp</strong> technique; use a two-person technique if the seal or the chest rise is not good</li>
  <li>Squeeze over about <strong>1 second</strong> until the chest rises; avoid over-inflating or ventilating too fast</li>
  <li>Rate in respiratory failure with a pulse: <strong>1 breath every 2 to 3 seconds (20 to 30 per minute)</strong>; ventilate more slowly if the child has asthma (to avoid air trapping)</li>
  <li>Always use a reservoir and 100% oxygen for BMV in an emergency</li>
  <li>Watch for gastric distension; place an orogastric tube if it develops and ventilation is difficult</li>
</ul>
<p>In cardiac arrest outside hospital, bag-mask ventilation is reasonable instead of an advanced airway; in hospital either approach may be reasonable.</p>`,
      },
      {
        order: 3,
        title: "Advanced Airway: Endotracheal Tubes and Laryngeal Mask",
        content: `<h2>When to consider an advanced airway</h2>
<ul>
  <li>Bag-mask ventilation is ineffective, or prolonged ventilation or airway protection is needed (for example coma, severe respiratory failure, ongoing arrest)</li>
  <li><strong>Laryngeal mask airway (LMA)</strong>: an acceptable alternative when intubation is difficult or not available; easy to place and gives a good seal</li>
  <li><strong>Endotracheal tube (ETT)</strong>: definitive airway. <strong>Cuffed tubes</strong> are used in infants and children when expertise is available because they reduce the need for tube changes and give better control of ventilation, with the cuff pressure kept below 20 to 25 cm H₂O.</li>
</ul>
<h3>Tube size (starting estimates)</h3>
<ul>
  <li>Cuffed: internal diameter (mm) = (age in years / 4) + 3.5; infants 3.0 to 3.5</li>
  <li>Uncuffed: (age in years / 4) + 4 (infants 3.5 to 4.0)</li>
  <li>Have one size larger and one size smaller ready; length at the lip about 3 x tube size</li>
</ul>
<h3>Confirm and monitor</h3>
<ul>
  <li><strong>Continuous waveform capnography</strong> is the standard for confirming placement and monitoring; add chest rise, breath sounds, SpO₂ and a chest X-ray</li>
  <li><strong>Sudden deterioration of an intubated child: DOPE</strong>: <strong>D</strong>isplacement, <strong>O</strong>bstruction, <strong>P</strong>neumothorax, <strong>E</strong>quipment failure</li>
  <li>Limit each intubation attempt to about 30 seconds and re-oxygenate between attempts</li>
  <li>With an advanced airway during CPR, do not hyperventilate: <strong>20 to 30 breaths per minute</strong> is reasonable</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: Airway Management & Oxygen Delivery",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "After return of spontaneous circulation, what target oxygen saturation range is recommended?",
          options: JSON.stringify(["90% to 92%", "92% to 94%", "94% to 99%", "Always 100%"]),
          correctAnswer: "94% to 99%",
          explanation: "After ROSC give the lowest supplemental oxygen that maintains SpO₂ at 94% to 99% and avoid hyperoxia.",
        },
        {
          order: 2,
          questionText: "Which airway maneuver is preferred when cervical spine injury is suspected?",
          options: JSON.stringify(["Head tilt, chin lift", "Jaw thrust", "Neck hyperextension", "Blind finger sweep"]),
          correctAnswer: "Jaw thrust",
          explanation: "The jaw thrust moves the jaw forward with minimal neck movement.",
        },
        {
          order: 3,
          questionText: "Which method is the standard for confirming and monitoring endotracheal tube placement in a resuscitation?",
          options: JSON.stringify(["Clinical assessment only", "Chest X-ray only", "Continuous waveform capnography with clinical assessment", "Pulse oximetry only"]),
          correctAnswer: "Continuous waveform capnography with clinical assessment",
          explanation: "Waveform capnography confirms tube position and shows quality of perfusion and ventilation. A chest X-ray confirms the final depth.",
        },
        {
          order: 4,
          questionText: "An intubated child suddenly desaturates. The mnemonic for the first checks is:",
          options: JSON.stringify(["DOPE", "SAMPLE", "FAST", "ABCDE"]),
          correctAnswer: "DOPE",
          explanation: "Displacement, Obstruction, Pneumothorax and Equipment failure are the commonest causes of sudden deterioration of an intubated child.",
        },
        {
          order: 5,
          questionText: "A child with an advanced airway in place during CPR should be ventilated at:",
          options: JSON.stringify(["20 to 30 breaths per minute", "8 per minute", "40 to 60 per minute", "Continuous high pressure"]),
          correctAnswer: "20 to 30 breaths per minute",
          explanation: "A rate of 20 to 30 breaths per minute with an advanced airway is reasonable; hyperventilation can reduce venous return and coronary perfusion.",
        },
      ],
    },
  },
  {
    order: 4,
    title: "Module 4: Management of Respiratory Emergencies",
    description:
      "Recognise and treat upper airway obstruction, lower airway obstruction, lung tissue disease and disordered control of breathing.",
    content: "This module teaches the four types of respiratory problem and the specific treatments for each.",
    duration: 55,
    sections: [
      {
        order: 1,
        title: "Four Types of Respiratory Problems",
        content: `<h2>Classify the problem, then treat it</h2>
<table>
  <thead><tr><th>Type</th><th>Clues</th><th>Common causes</th><th>First treatment</th></tr></thead>
  <tbody>
    <tr><td><strong>Upper airway obstruction</strong></td><td>Stridor (inspiratory), barking cough, hoarse voice, drooling, retractions</td><td>Croup, anaphylaxis, foreign body, epiglottitis, retropharyngeal abscess</td><td>Comfortable position, oxygen, nebulised epinephrine, dexamethasone (croup), IM epinephrine (anaphylaxis)</td></tr>
    <tr><td><strong>Lower airway obstruction</strong></td><td>Wheeze, prolonged expiration, hyperinflation</td><td>Asthma, bronchiolitis</td><td>Oxygen, inhaled bronchodilator, steroids (asthma)</td></tr>
    <tr><td><strong>Lung tissue disease</strong></td><td>Grunting, crackles, tachypnoea, hypoxaemia that responds poorly to oxygen</td><td>Pneumonia, ARDS, pulmonary oedema, aspiration</td><td>Oxygen, CPAP/PEEP, treat cause</td></tr>
    <tr><td><strong>Disordered control of breathing</strong></td><td>Irregular, shallow or slow breathing, apnoea; abnormal mental status</td><td>Seizure, raised ICP, poisoning, opioids, neuromuscular disease</td><td>Support ventilation, treat the cause (naloxone for opioids), protect the airway</td></tr>
  </tbody>
</table>
<div class="clinical-note">
  <strong>Respiratory failure kills by hypoxia and by exhaustion.</strong> A child with a falling respiratory rate, quiet chest, drowsiness or cyanosis is tiring. Do not wait for the oxygen saturation to fall.
</div>`,
      },
      {
        order: 2,
        title: "Upper Airway: Croup, Anaphylaxis, Foreign Body",
        content: `<h2>Upper airway obstruction</h2>
<h3>Croup (laryngotracheitis)</h3>
<ul>
  <li>Barking cough, inspiratory stridor, hoarseness; usually 6 months to 3 years, viral</li>
  <li>Keep the child calm (parent's lap); avoid distressing procedures</li>
  <li><strong>Dexamethasone 0.15 to 0.6 mg/kg</strong> orally (or IM/IV) once for any severity; <strong>nebulised epinephrine</strong> for stridor at rest (for example 0.5 mL/kg of 1:1000, maximum 5 mL, or 0.5 mL of racemic 2.25% solution) with observation for rebound after treatment</li>
  <li>Heliox may be considered in severe disease; intubate with a smaller tube if failing</li>
</ul>
<h3>Anaphylaxis</h3>
<ul>
  <li>Skin or mucosal involvement plus respiratory or circulatory compromise after an exposure</li>
  <li><strong>IM epinephrine 0.01 mg/kg of 1 mg/mL (1:1000) solution</strong> (maximum 0.5 mg per dose) into the anterolateral thigh immediately; repeat every 5 to 15 minutes if needed</li>
  <li>Oxygen, lie flat (legs raised), fluid bolus for hypotension, nebulised bronchodilator for wheeze; refractory shock needs an epinephrine infusion</li>
  <li>Antihistamines and steroids are adjuncts and never replace epinephrine</li>
  <li>Observe after treatment because biphasic reactions occur</li>
</ul>
<h3>Foreign body</h3>
<ul>
  <li>Sudden choking history with stridor or wheeze. Follow the 2025 FBAO sequence in Module 2; if the child is stable and able to cough, allow them to adopt a position of comfort and transfer for expert removal.</li>
</ul>
<div class="warning-note">
  <strong>Epiglottitis and bacterial tracheitis</strong> are rare but dangerous: toxic child, drooling, muffled voice, tripod position. Do not upset the child or examine the throat; call the most experienced airway expert and prepare for a difficult airway.
</div>`,
      },
      {
        order: 3,
        title: "Lower Airway: Asthma and Bronchiolitis",
        content: `<h2>Lower airway obstruction</h2>
<h3>Acute severe asthma</h3>
<ul>
  <li>Oxygen to keep SpO₂ at 94% or more</li>
  <li><strong>Inhaled salbutamol (albuterol)</strong> by spacer or nebuliser, with ipratropium bromide in the first hour for moderate to severe attacks; repeat or give continuously if severe</li>
  <li><strong>Systemic corticosteroid early</strong>: oral prednisolone about 1 to 2 mg/kg (maximum 40 to 60 mg) or dexamethasone; IV methylprednisolone if the child cannot take oral</li>
  <li><strong>Severe or refractory:</strong> IV magnesium sulfate (25 to 50 mg/kg, maximum 2 g, over 20 minutes), consider IV salbutamol or terbutaline, and seek expert help; epinephrine IM may be considered in extremis</li>
  <li><strong>Noninvasive ventilation</strong> may be tried in selected children</li>
  <li><strong>Intubation is a last resort:</strong> worsening mental status, exhaustion or arrest. Use the most experienced operator, ventilate with a <strong>slow rate and long expiratory time</strong> to avoid air trapping, and use permissive hypercapnia. If the child deteriorates suddenly, think of pneumothorax and tube obstruction.</li>
</ul>
<h3>Bronchiolitis</h3>
<ul>
  <li>Infants with viral wheeze, crackles and feeding difficulty; supportive care is the mainstay</li>
  <li>Suction the nose, oxygen if hypoxaemic, adequate hydration (nasogastric feeding if needed); <strong>high-flow nasal cannula or CPAP</strong> for increasing work of breathing</li>
  <li>Routine bronchodilators, steroids and antibiotics are not recommended; watch for apnoea in young infants and in those born prematurely</li>
</ul>`,
      },
      {
        order: 4,
        title: "Lung Tissue Disease and Disordered Control of Breathing",
        content: `<h2>Parenchymal disease</h2>
<ul>
  <li><strong>Pneumonia:</strong> oxygen, antibiotics according to local guidance, fluids with care, drain a large effusion</li>
  <li><strong>ARDS:</strong> lung-protective ventilation with PEEP, lower tidal volumes, permissive hypercapnia, prone positioning in selected cases and expert referral</li>
  <li><strong>Pulmonary oedema:</strong> CPAP/PEEP, diuretic, treat the cause (heart failure, volume overload)</li>
  <li><strong>Pneumothorax:</strong> tension pneumothorax is a clinical diagnosis. Immediate needle decompression (second intercostal space, midclavicular line, or fourth/fifth intercostal space anterior axillary line) then chest drain.</li>
</ul>
<h2>Disordered control of breathing</h2>
<ul>
  <li>Support the airway and ventilation; treat reversible causes: <strong>hypoglycaemia, seizures, poisoning, raised intracranial pressure</strong></li>
  <li><strong>Opioid toxicity:</strong> support breathing with bag-mask ventilation first, then give <strong>naloxone</strong> (IV, IM, or intranasal); give repeated doses or an infusion for long-acting opioids and watch for recurrence of respiratory depression after it wears off</li>
  <li><strong>Raised ICP with herniation signs:</strong> brief hyperventilation only as a bridge, head up, hyperosmolar therapy, expert help</li>
</ul>
<h2>Cuffed versus uncuffed tubes</h2>
<p>In a child needing intubation a cuffed tube is preferred if the right size is chosen (see Module 3); it lowers the chance of a re-intubation for leak and gives better control of ventilation, while cuff pressure must be monitored.</p>`,
      },
    ],
    quiz: {
      title: "Check: Respiratory Emergencies",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "A 2-year-old has barking cough, stridor at rest and moderate retractions. Which treatment is most appropriate?",
          options: JSON.stringify([
            "Oral dexamethasone and nebulised epinephrine",
            "Nebulised salbutamol only",
            "Antibiotics only",
            "IV fluid bolus",
          ]),
          correctAnswer: "Oral dexamethasone and nebulised epinephrine",
          explanation: "Croup is treated with a single dose of corticosteroid and nebulised epinephrine for stridor at rest, with observation for recurrence.",
        },
        {
          order: 2,
          questionText: "What is the first-line drug and route for anaphylaxis?",
          options: JSON.stringify([
            "IM epinephrine 0.01 mg/kg (maximum 0.5 mg) of 1 mg/mL into the anterolateral thigh",
            "IV hydrocortisone",
            "Oral antihistamine",
            "Nebulised salbutamol only",
          ]),
          correctAnswer: "IM epinephrine 0.01 mg/kg (maximum 0.5 mg) of 1 mg/mL into the anterolateral thigh",
          explanation: "IM epinephrine is the first-line treatment, given immediately. Antihistamines and steroids are adjuncts.",
        },
        {
          order: 3,
          questionText: "A child with severe asthma needs mechanical ventilation. What is the key ventilation strategy?",
          options: JSON.stringify([
            "Slow rate with a long expiratory time to avoid air trapping, accepting permissive hypercapnia",
            "High rate with short expiration",
            "High tidal volume at a fast rate",
            "Hyperventilate to a normal CO₂",
          ]),
          correctAnswer: "Slow rate with a long expiratory time to avoid air trapping, accepting permissive hypercapnia",
          explanation: "Air trapping causes hyperinflation, hypotension and barotrauma. Long expiration prevents breath stacking.",
        },
        {
          order: 4,
          questionText: "An infant has bronchiolitis, increasing work of breathing and low SpO₂. Which support is recommended before intubation is considered?",
          options: JSON.stringify([
            "Suction, oxygen, and high-flow nasal cannula or CPAP",
            "Routine nebulised steroids",
            "Routine antibiotics",
            "Routine chest physiotherapy",
          ]),
          correctAnswer: "Suction, oxygen, and high-flow nasal cannula or CPAP",
          explanation: "Bronchiolitis is managed supportively. Routine bronchodilators, steroids and antibiotics are not recommended.",
        },
        {
          order: 5,
          questionText: "A child with suspected opioid toxicity is breathing slowly with a pulse. What is the priority?",
          options: JSON.stringify([
            "Support ventilation with bag-mask ventilation, and give naloxone",
            "Chest compressions only",
            "Wait for the saturation to fall",
            "IV fluids",
          ]),
          correctAnswer: "Support ventilation with bag-mask ventilation, and give naloxone",
          explanation: "The airway and breathing come first; naloxone reverses opioid respiratory depression, and observe because it may wear off sooner than the opioid.",
        },
      ],
    },
  },
  {
    order: 5,
    title: "Module 5: Management of Shock",
    description:
      "Recognise and treat hypovolaemic, distributive (septic, anaphylactic), cardiogenic and obstructive shock in infants and children.",
    content: "This module covers the recognition, classification and early management of paediatric shock.",
    duration: 60,
    sections: [
      {
        order: 1,
        title: "Recognising Shock and Its Types",
        content: `<h2>Shock is inadequate oxygen delivery</h2>
<p>Recognise compensated shock <strong>before</strong> blood pressure falls: tachycardia, delayed capillary refill (over 2 seconds), cool or mottled extremities (or warm "flash" capillary refill in early septic shock), weak peripheral pulses, altered mental state, reduced urine output.</p>
<table>
  <thead><tr><th>Type</th><th>Mechanism</th><th>Clues</th><th>Examples</th></tr></thead>
  <tbody>
    <tr><td><strong>Hypovolaemic</strong></td><td>Low intravascular volume</td><td>Dry mucosa, sunken fontanelle, history of losses</td><td>Gastroenteritis, haemorrhage, burns, DKA</td></tr>
    <tr><td><strong>Distributive</strong></td><td>Vasodilatation, capillary leak</td><td>Warm or cold shock, wide pulse pressure, fever</td><td>Sepsis, anaphylaxis, neurogenic</td></tr>
    <tr><td><strong>Cardiogenic</strong></td><td>Pump failure</td><td>Hepatomegaly, gallop, crackles, poor perfusion, raised JVP</td><td>Myocarditis, cardiomyopathy, duct-dependent lesion, arrhythmia</td></tr>
    <tr><td><strong>Obstructive</strong></td><td>Mechanical obstruction of flow</td><td>Distended neck veins, muffled sounds, unequal breath sounds</td><td>Tension pneumothorax, tamponade, massive PE, duct closure</td></tr>
  </tbody>
</table>
<div class="clinical-note">
  Hypotension is a <strong>late and ominous</strong> sign. Treat shock on clinical grounds without waiting for the blood pressure to fall.
</div>`,
      },
      {
        order: 2,
        title: "Initial Management and Fluid Resuscitation",
        content: `<h2>First steps for every child in shock</h2>
<ol>
  <li>High-flow oxygen; support ventilation if needed</li>
  <li>Establish IV or IO access without delay</li>
  <li>Check glucose and treat hypoglycaemia; take blood tests, culture and lactate where available</li>
  <li>Give fluid for hypovolaemic and distributive shock (below)</li>
  <li>Continuously monitor ECG, SpO₂, BP; reassess after every intervention</li>
</ol>
<h3>Fluid boluses (2025)</h3>
<ul>
  <li>Give <strong>isotonic crystalloid in aliquots of 10 or 20 mL/kg</strong> over 5 to 20 minutes, <strong>reassessing after each aliquot</strong> for improved perfusion and for signs of fluid overload (crackles, increased work of breathing, hepatomegaly, rising oxygen requirement)</li>
  <li>Balanced crystalloids (for example Ringer's lactate) are reasonable; use smaller aliquots (5 to 10 mL/kg) for cardiogenic shock, severe malnutrition, or when overload is a concern</li>
  <li><strong>Use caution with large volumes of fluid in settings without intensive care support</strong>; in children with severe febrile illness and no hypotension in low-resource settings, aggressive fluid boluses have caused harm, so follow local guidelines and reassess often</li>
  <li><strong>Haemorrhagic shock:</strong> control bleeding, give blood products (balanced transfusion) rather than prolonged crystalloid</li>
  <li><strong>DKA:</strong> give fluids cautiously, because cerebral oedema is a risk, according to a DKA protocol</li>
</ul>`,
      },
      {
        order: 3,
        title: "Septic Shock: Antibiotics, Vasoactive Drugs and Steroids",
        content: `<h2>Septic shock</h2>
<ul>
  <li><strong>Antimicrobials within 1 hour</strong> of recognition (after blood culture if it does not delay treatment)</li>
  <li>Source control (drain abscess, remove infected device)</li>
  <li><strong>Fluid-refractory shock:</strong> start a vasoactive infusion: <strong>epinephrine or norepinephrine</strong> are both recommended as first-line; choose according to the clinical picture: epinephrine for cold shock (poor cardiac output), norepinephrine for warm shock (vasodilatation). Dopamine is less preferred. Peripheral administration through a good IV or IO is acceptable while central access is arranged.</li>
  <li><strong>Epinephrine infusion</strong> 0.05 to 0.3 micrograms/kg/min (titrate); <strong>norepinephrine</strong> 0.05 to 0.3 micrograms/kg/min</li>
  <li><strong>Catecholamine-resistant shock:</strong> consider hydrocortisone (for example 1 to 2 mg/kg, up to 50 mg/m²/day in adrenal insufficiency risk), ECMO in experienced centres</li>
  <li>Targets: normal perfusion, mean arterial pressure for age, urine output at least 1 mL/kg/h, falling lactate, normal mental state</li>
</ul>
<h3>Anaphylactic shock</h3>
<p>IM epinephrine first; refractory shock needs an IV epinephrine infusion with fluid.</p>
<h3>Neurogenic shock</h3>
<p>Spinal injury with hypotension and bradycardia or normal heart rate: fluids, then vasopressor (norepinephrine); protect the spine.</p>`,
      },
      {
        order: 4,
        title: "Cardiogenic and Obstructive Shock",
        content: `<h2>Cardiogenic shock</h2>
<ul>
  <li>Do <strong>not</strong> give large fluid boluses: use <strong>5 to 10 mL/kg</strong> over 10 to 20 minutes if there is no sign of overload, and reassess</li>
  <li>Oxygen only as needed, support ventilation (positive pressure reduces afterload), treat arrhythmia, early cardiology help</li>
  <li>Inotropes (epinephrine, dobutamine, milrinone) and ECMO or other mechanical support</li>
  <li><strong>Neonate with shock and a possible duct-dependent lesion:</strong> consider <strong>prostaglandin E1</strong> early (watch for apnoea) and call for cardiology</li>
</ul>
<h2>Obstructive shock</h2>
<ul>
  <li><strong>Tension pneumothorax:</strong> immediate decompression, then chest drain</li>
  <li><strong>Cardiac tamponade:</strong> pericardiocentesis (ideally ultrasound-guided)</li>
  <li><strong>Massive pulmonary embolism:</strong> anticoagulation or thrombolysis according to expert advice</li>
</ul>
<h2>Point-of-care ultrasound</h2>
<p>If trained, use it to look for pericardial effusion, poor contractility, the IVC and lung sliding. Never delay treatment to scan.</p>`,
      },
    ],
    quiz: {
      title: "Check: Shock Management",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "According to the 2025 guidelines, how should fluid resuscitation be given to a child in septic shock?",
          options: JSON.stringify([
            "Fixed 60 mL/kg over 15 minutes regardless of response",
            "Isotonic crystalloid in 10 or 20 mL/kg aliquots with reassessment after each",
            "No fluid at all",
            "Only colloids",
          ]),
          correctAnswer: "Isotonic crystalloid in 10 or 20 mL/kg aliquots with reassessment after each",
          explanation: "Give fluid in aliquots of 10 or 20 mL/kg and reassess for response and for overload after each.",
        },
        {
          order: 2,
          questionText: "Which vasoactive drug(s) are recommended for fluid-refractory septic shock?",
          options: JSON.stringify(["Epinephrine or norepinephrine", "Dopamine only", "Vasopressin only", "Nitroglycerin"]),
          correctAnswer: "Epinephrine or norepinephrine",
          explanation: "Either epinephrine or norepinephrine is recommended; choose according to the clinical picture (cold or warm shock).",
        },
        {
          order: 3,
          questionText: "A 5-year-old has a heart rate of 160, cool hands, capillary refill of 5 seconds, and blood pressure of 100/60. This represents:",
          options: JSON.stringify(["Compensated shock", "Normal values", "Hypotensive shock", "Respiratory failure"]),
          correctAnswer: "Compensated shock",
          explanation: "Compensated shock keeps the blood pressure normal until late. Treat now.",
        },
        {
          order: 4,
          questionText: "A child with cardiogenic shock from myocarditis has crackles and hepatomegaly. How should fluid be given?",
          options: JSON.stringify([
            "Small aliquots (5 to 10 mL/kg) with frequent reassessment, with early inotropic support",
            "40 mL/kg rapidly",
            "No oxygen and large fluids",
            "Diuretic only",
          ]),
          correctAnswer: "Small aliquots (5 to 10 mL/kg) with frequent reassessment, with early inotropic support",
          explanation: "Overload worsens pump failure. Use cautious small aliquots, or none, with inotropes and cardiology help.",
        },
        {
          order: 5,
          questionText: "Within what time should antimicrobials be given to a child with septic shock?",
          options: JSON.stringify(["Within 1 hour of recognition", "Within 6 hours", "After the culture result", "Within 24 hours"]),
          correctAnswer: "Within 1 hour of recognition",
          explanation: "Early antimicrobial therapy is a cornerstone of septic shock care.",
        },
        {
          order: 6,
          questionText: "A child after trauma is in shock from ongoing bleeding. Which approach is best?",
          options: JSON.stringify([
            "Control bleeding and give blood products, avoiding large crystalloid volumes",
            "Repeated 20 mL/kg boluses of crystalloid only",
            "Dopamine infusion first",
            "Observe",
          ]),
          correctAnswer: "Control bleeding and give blood products, avoiding large crystalloid volumes",
          explanation: "Haemorrhagic shock needs source control and blood replacement.",
        },
      ],
    },
  },
  {
    order: 6,
    title: "Module 6: Pediatric Cardiac Arrest Management",
    description:
      "Lead a paediatric resuscitation: rhythm recognition, defibrillation, drug therapy, reversible causes, special circumstances and when to consider ECPR.",
    content: "This module teaches the PALS cardiac arrest algorithm for shockable and non-shockable rhythms and the special circumstances that change it.",
    duration: 65,
    sections: [
      {
        order: 1,
        title: "The Cardiac Arrest Algorithm: Shockable and Non-Shockable",
        content: `<h2>Cardiac arrest algorithm</h2>
<p>Start high-quality CPR, attach a monitor or defibrillator, and check the rhythm every 2 minutes.</p>
<table>
  <thead><tr><th>Shockable (VF / pulseless VT)</th><th>Non-shockable (asystole / PEA)</th></tr></thead>
  <tbody>
    <tr><td>
      <ul>
        <li>Shock <strong>2 J/kg</strong>, then CPR for 2 minutes</li>
        <li>Second shock <strong>4 J/kg</strong>; <strong>epinephrine</strong> after the second shock</li>
        <li>Later shocks <strong>4 J/kg or more</strong>, up to 10 J/kg or the adult dose</li>
        <li><strong>Amiodarone 5 mg/kg</strong> or <strong>lidocaine 1 mg/kg</strong> for shock-refractory VF/pVT (after the third shock)</li>
        <li>Treat reversible causes</li>
      </ul>
    </td><td>
      <ul>
        <li>CPR and give <strong>epinephrine as soon as possible</strong></li>
        <li><strong>Epinephrine 0.01 mg/kg</strong> IV/IO (0.1 mL/kg of 0.1 mg/mL), repeated every 3 to 5 minutes</li>
        <li>Rhythm check every 2 minutes; if organised rhythm, check pulse and use ETCO₂/arterial line to decide</li>
        <li>Treat reversible causes (H's and T's)</li>
      </ul>
    </td></tr>
  </tbody>
</table>
<div class="clinical-note">
  In the 2025 guidelines, <strong>for non-shockable rhythms epinephrine should be given as early as possible</strong>, and for shockable rhythms it is given if defibrillation is not immediately successful (after the second shock). Delay lowers survival.
</div>
<h3>CPR quality: the checklist</h3>
<ul>
  <li>Rate 100 to 120/min; depth at least one-third AP diameter; full recoil; minimal interruptions (under 10 s); change compressors every 2 minutes</li>
  <li>No hyperventilation; with an advanced airway 20 to 30 breaths per minute</li>
  <li><strong>Use physiologic feedback if available:</strong> target arterial diastolic blood pressure of <strong>at least 25 mmHg in infants and at least 30 mmHg in children</strong>; end-tidal CO₂ is a marker of CPR quality (values below 10 to 15 mmHg suggest improving compressions), but <strong>must not be used alone to decide to stop</strong></li>
  <li>Use a team leader, closed-loop communication and a recorder</li>
</ul>`,
      },
      {
        order: 2,
        title: "Reversible Causes: H's and T's",
        content: PALS_MODULE6_PEA_SECTION2_HTML,
      },
      {
        order: 3,
        title: "Drugs, Access and Airway in Cardiac Arrest",
        content: `<h2>Drugs</h2>
<table>
  <thead><tr><th>Drug</th><th>Dose</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><strong>Epinephrine</strong></td><td>0.01 mg/kg (0.1 mL/kg of 0.1 mg/mL) IV/IO every 3 to 5 minutes</td><td>Maximum single dose 1 mg. Give as early as possible in non-shockable rhythms. If no IV/IO, tracheal dosing is less reliable and not preferred.</td></tr>
    <tr><td><strong>Amiodarone</strong></td><td>5 mg/kg IV/IO bolus (maximum 300 mg); may repeat up to 2 more times (maximum 150 mg for later doses)</td><td>For shock-refractory VF/pVT; monitor for hypotension and QT prolongation</td></tr>
    <tr><td><strong>Lidocaine</strong></td><td>1 mg/kg IV/IO bolus</td><td>Alternative to amiodarone</td></tr>
    <tr><td><strong>Magnesium</strong></td><td>25 to 50 mg/kg IV/IO (maximum 2 g)</td><td>Torsades de pointes only</td></tr>
    <tr><td><strong>Calcium</strong></td><td>Calcium chloride 20 mg/kg (0.2 mL/kg of 10%) slowly</td><td>Not routine; use for hyperkalaemia, hypocalcaemia, calcium-channel blocker overdose</td></tr>
    <tr><td><strong>Sodium bicarbonate</strong></td><td>1 mEq/kg</td><td>Not routine; consider for hyperkalaemia, sodium-channel blocker toxicity</td></tr>
    <tr><td><strong>Glucose</strong></td><td>Dextrose 0.5 to 1 g/kg (2 to 5 mL/kg of 20%, or 5 to 10 mL/kg of 10%)</td><td>For documented hypoglycaemia</td></tr>
  </tbody>
</table>
<h3>Vascular access and airway</h3>
<ul>
  <li><strong>IV or IO</strong>: go to IO quickly if IV access is not established within about 1 to 2 attempts; start drugs without delay</li>
  <li>Bag-mask ventilation is acceptable; an advanced airway (ETT or supraglottic) should not interrupt compressions for more than 10 seconds</li>
  <li>Confirm tube position by waveform capnography</li>
</ul>`,
      },
      {
        order: 4,
        title: "Special Circumstances: Drowning, Opioids, Trauma, Hyperkalaemia, Hypothermia, Poisoning",
        content: `<h2>Special circumstances</h2>
<ul>
  <li><strong>Drowning:</strong> hypoxia is the cause; start with <strong>ventilation first (5 initial rescue breaths are reasonable)</strong>, then compressions. Do not delay CPR to drain water. Rewarm if hypothermic.</li>
  <li><strong>Opioid overdose:</strong> arrest is from hypoxia; give CPR with breaths. Naloxone is a reasonable addition but must not delay CPR. In respiratory arrest with a pulse give rescue breaths and naloxone.</li>
  <li><strong>Trauma:</strong> treat reversible causes at once: control haemorrhage, open the airway with jaw thrust, decompress tension pneumothorax, relieve tamponade, and give blood. Do not delay for a prolonged scene or imaging.</li>
  <li><strong>Hyperkalaemia</strong> (renal failure, crush, rhabdomyolysis): <strong>calcium</strong>, bicarbonate, insulin with glucose, salbutamol; dialysis for refractory</li>
  <li><strong>Hypothermia:</strong> rewarm; for severe hypothermia continue CPR and rewarm because "not dead until warm and dead"; consider ECPR; limit defibrillation attempts and drugs until warmed above about 30 °C per local protocol</li>
  <li><strong>Poisoning:</strong> call poison control; antidotes where known (naloxone, calcium, lipid emulsion for local anaesthetic toxicity, sodium bicarbonate for sodium-channel blocker toxicity)</li>
  <li><strong>Pulmonary hypertensive crisis:</strong> oxygen, alkalosis, inhaled nitric oxide, early ECPR</li>
  <li><strong>Single-ventricle or congenital heart disease:</strong> early expert advice and ECPR where available</li>
</ul>`,
      },
      {
        order: 5,
        title: "ECPR, Termination of Resuscitation and Family Presence",
        content: `<h2>Extracorporeal CPR (ECPR)</h2>
<p>ECPR may be considered for infants and children with cardiac disease and in-hospital cardiac arrest in settings with the expertise, equipment and systems to deploy it rapidly. There is not enough evidence to recommend it routinely outside this setting.</p>
<h2>When to stop</h2>
<ul>
  <li>Termination is a team decision led by the most senior clinician, after considering the cause, duration, comorbidity, rhythm, and response to treatment, with the family informed</li>
  <li>No single measure, including ETCO₂, should decide termination</li>
</ul>
<h2>Family presence</h2>
<ul>
  <li>Offer family members the choice to be present during CPR; assign a team member to explain events and support them</li>
  <li>Hold a hot debrief with the team afterwards and offer support to staff</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: Cardiac Arrest Management",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "What are the initial and second energy doses for defibrillation of VF in a child?",
          options: JSON.stringify(["2 J/kg then 4 J/kg", "1 J/kg then 2 J/kg", "4 J/kg then 4 J/kg", "10 J/kg then 10 J/kg"]),
          correctAnswer: "2 J/kg then 4 J/kg",
          explanation: "The first shock is 2 J/kg and the second 4 J/kg; subsequent shocks are 4 J/kg or more, up to 10 J/kg or the adult dose.",
        },
        {
          order: 2,
          questionText: "What is the epinephrine dose for cardiac arrest in a child?",
          options: JSON.stringify([
            "0.01 mg/kg (0.1 mL/kg of 0.1 mg/mL) IV/IO every 3 to 5 minutes",
            "0.1 mg/kg IV every 3 minutes",
            "1 mg regardless of weight",
            "0.001 mg/kg",
          ]),
          correctAnswer: "0.01 mg/kg (0.1 mL/kg of 0.1 mg/mL) IV/IO every 3 to 5 minutes",
          explanation: "The dose is 0.01 mg/kg (0.1 mL/kg of 0.1 mg/mL) every 3 to 5 minutes, maximum 1 mg.",
        },
        {
          order: 3,
          questionText: "When should epinephrine be given in a non-shockable arrest?",
          options: JSON.stringify(["As soon as possible", "After 10 minutes", "Only after the third rhythm check", "Never"]),
          correctAnswer: "As soon as possible",
          explanation: "Early epinephrine is associated with better outcomes in non-shockable rhythms.",
        },
        {
          order: 4,
          questionText: "Which statement about end-tidal CO₂ during paediatric CPR is correct?",
          options: JSON.stringify([
            "It is a marker of CPR quality, but a single value must not be used alone to decide to stop resuscitation",
            "A value under 20 mmHg means stop",
            "It is not useful",
            "It replaces the rhythm check",
          ]),
          correctAnswer: "It is a marker of CPR quality, but a single value must not be used alone to decide to stop resuscitation",
          explanation: "ETCO₂ helps assess quality and detect ROSC, but is not a sole criterion for termination.",
        },
        {
          order: 5,
          questionText: "Which is the preferred blood-pressure feedback target during CPR if an arterial line is in place?",
          options: JSON.stringify([
            "Diastolic pressure of at least 25 mmHg in infants and 30 mmHg in children",
            "Systolic pressure of 200",
            "Mean pressure of 100",
            "None",
          ]),
          correctAnswer: "Diastolic pressure of at least 25 mmHg in infants and 30 mmHg in children",
          explanation: "Diastolic pressure reflects coronary perfusion pressure.",
        },
        {
          order: 6,
          questionText: "A child drowns and is found pulseless. What is the key difference in the approach?",
          options: JSON.stringify([
            "Start with ventilation (initial rescue breaths) because hypoxia caused the arrest",
            "Compressions only",
            "Drain water from the lungs first",
            "Wait for the ambulance",
          ]),
          correctAnswer: "Start with ventilation (initial rescue breaths) because hypoxia caused the arrest",
          explanation: "Asphyxial arrests need ventilation; do not delay CPR to drain water.",
        },
      ],
    },
  },
  {
    order: 7,
    title: "Module 7: Management of Bradycardia and Tachycardia",
    description:
      "Interpret paediatric rhythms and manage bradycardia, supraventricular tachycardia and ventricular tachycardia with a pulse.",
    content: "This module teaches the PALS bradycardia and tachycardia algorithms for the child with a pulse.",
    duration: 55,
    sections: [
      {
        order: 1,
        title: "Bradycardia with a Pulse",
        content: `<h2>Bradycardia algorithm</h2>
<p>Bradycardia in children is most often caused by <strong>hypoxia, hypotension and acidosis</strong>, not by primary heart block.</p>
<ol>
  <li>Support airway, give oxygen, ventilate if needed, attach a monitor</li>
  <li>If <strong>heart rate under 60/min with poor perfusion despite oxygenation and ventilation</strong>, start CPR</li>
  <li>If it persists, give <strong>epinephrine 0.01 mg/kg</strong> IV/IO (0.1 mL/kg of 0.1 mg/mL) every 3 to 5 minutes</li>
  <li><strong>Atropine 0.02 mg/kg</strong> (maximum single dose 0.5 mg) may be considered for increased vagal tone or primary AV block; <strong>it may be repeated once</strong></li>
  <li>For complete heart block or sinus node dysfunction not responding to drugs: <strong>transthoracic or transvenous pacing</strong> by an expert</li>
  <li>Treat causes: hypoxia, hypothermia, raised ICP (Cushing), drugs, heart block</li>
</ol>
<div class="warning-note">
  If the child is cyanosed and bradycardic, <strong>ventilate before giving drugs</strong>. Drugs do not replace oxygenation.
</div>`,
      },
      {
        order: 2,
        title: "Narrow-Complex Tachycardia: Sinus Tachycardia vs SVT",
        content: `<h2>Tachycardia with a pulse</h2>
<table>
  <thead><tr><th>Feature</th><th>Sinus tachycardia</th><th>SVT</th></tr></thead>
  <tbody>
    <tr><td>History</td><td>Fever, pain, dehydration, shock</td><td>Vague, abrupt onset, poor feeding</td></tr>
    <tr><td>P waves</td><td>Present, normal</td><td>Absent or abnormal</td></tr>
    <tr><td>Rate</td><td>Infants under 220, children under 180, varies with state</td><td>Infants over 220, children over 180, fixed</td></tr>
    <tr><td>Variability</td><td>Beat-to-beat variation</td><td>Fixed rate</td></tr>
    <tr><td>R-R</td><td>Variable</td><td>Constant</td></tr>
  </tbody>
</table>
<p>Treat the cause of sinus tachycardia; do not give anti-arrhythmic drugs.</p>
<h2>SVT with adequate perfusion</h2>
<ul>
  <li><strong>Vagal manoeuvres</strong> first, with a 12-lead ECG if it does not delay treatment: ice to the face (infants), modified Valsalva</li>
  <li><strong>Adenosine</strong> if vagal manoeuvres fail: <strong>0.1 mg/kg rapid IV push</strong> (maximum first dose 6 mg), followed immediately by a flush; <strong>second dose 0.2 mg/kg</strong> (maximum 12 mg)</li>
  <li>Use a proximal large vein, a three-way tap or a double-syringe technique</li>
  <li>If adenosine fails or SVT recurs, seek expert help; options include <strong>amiodarone</strong>, <strong>procainamide</strong>, and, when expert help is not available, <strong>IV sotalol</strong> or other agents according to local guidance</li>
</ul>
<h2>SVT with poor perfusion</h2>
<ul>
  <li><strong>Synchronised cardioversion</strong>: start at <strong>0.5 to 1 J/kg</strong>; if unsuccessful increase to <strong>2 J/kg</strong>, and sedate if the child is conscious but do not delay for it</li>
  <li>Adenosine may be tried first only if IV access is immediately available and it does not delay cardioversion</li>
</ul>`,
      },
      {
        order: 3,
        title: "Wide-Complex Tachycardia and Cardioversion Safety",
        content: `<h2>Wide-complex tachycardia (QRS over 0.09 s)</h2>
<p>Treat as <strong>ventricular tachycardia</strong> until proven otherwise. Obtain a 12-lead ECG if stable and ask for expert help.</p>
<ul>
  <li><strong>Pulse present with poor perfusion:</strong> <strong>synchronised cardioversion 0.5 to 1 J/kg, then 2 J/kg</strong> (higher if needed per expert advice)</li>
  <li><strong>Stable VT:</strong> expert help; <strong>amiodarone 5 mg/kg IV over 20 to 60 minutes</strong> or <strong>procainamide 15 mg/kg over 30 to 60 minutes</strong>, but not both together (QT prolongation, hypotension). Adenosine is reasonable only if the rhythm is regular and monomorphic and could be SVT with aberrancy.</li>
  <li><strong>Pulseless VT:</strong> it is cardiac arrest: CPR and defibrillation, not cardioversion</li>
  <li><strong>Torsades de pointes:</strong> magnesium 25 to 50 mg/kg (maximum 2 g); unsynchronised defibrillation if pulseless</li>
</ul>
<h3>Safe cardioversion</h3>
<ol>
  <li>Make sure the machine is in <strong>synchronised mode</strong> and the synchronisation marker falls on the R wave</li>
  <li>Sedate (if conscious); have airway equipment ready</li>
  <li>Clear everyone, including the person with oxygen; shock</li>
  <li>Reassess rhythm and pulse; if VF develops, switch to unsynchronised defibrillation</li>
</ol>`,
      },
    ],
    quiz: {
      title: "Check: Bradycardia and Tachycardia",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "A child has a heart rate of 50/min and poor perfusion despite oxygenation and ventilation. What do you do next?",
          options: JSON.stringify(["Start CPR", "Give atropine only", "Observe", "Cardioversion"]),
          correctAnswer: "Start CPR",
          explanation: "A rate under 60/min with poor perfusion despite oxygen and ventilation is treated with CPR, then epinephrine.",
        },
        {
          order: 2,
          questionText: "What is the first dose of adenosine for SVT in a child?",
          options: JSON.stringify(["0.1 mg/kg (maximum 6 mg) rapid push", "0.5 mg/kg", "1 mg/kg", "0.01 mg/kg"]),
          correctAnswer: "0.1 mg/kg (maximum 6 mg) rapid push",
          explanation: "The first dose is 0.1 mg/kg to a maximum of 6 mg, with a rapid flush. The second is 0.2 mg/kg (maximum 12 mg).",
        },
        {
          order: 3,
          questionText: "What are the synchronised cardioversion energy doses recommended for SVT or VT with a pulse and poor perfusion?",
          options: JSON.stringify(["0.5 to 1 J/kg, then 2 J/kg", "2 J/kg then 4 J/kg", "4 J/kg then 10 J/kg", "10 J/kg"]),
          correctAnswer: "0.5 to 1 J/kg, then 2 J/kg",
          explanation: "Start with 0.5 to 1 J/kg and increase to 2 J/kg if unsuccessful.",
        },
        {
          order: 4,
          questionText: "Which finding favours sinus tachycardia rather than SVT in an infant?",
          options: JSON.stringify([
            "Visible P waves, beat-to-beat variability and a rate below 220/min with a clear cause",
            "A fixed rate of 260/min",
            "Absent P waves",
            "Abrupt onset",
          ]),
          correctAnswer: "Visible P waves, beat-to-beat variability and a rate below 220/min with a clear cause",
          explanation: "Sinus tachycardia has P waves and varies; treat the cause.",
        },
        {
          order: 5,
          questionText: "A child has a wide-complex tachycardia with a pulse and good perfusion. Which statement is correct?",
          options: JSON.stringify([
            "Treat as VT, get expert help; amiodarone or procainamide may be used, but not both together",
            "Give amiodarone and procainamide together",
            "Always give adenosine first",
            "Do nothing",
          ]),
          correctAnswer: "Treat as VT, get expert help; amiodarone or procainamide may be used, but not both together",
          explanation: "Combining the two prolongs the QT and risks hypotension and arrhythmia.",
        },
      ],
    },
  },
  {
    order: 8,
    title: "Module 8: Post-Cardiac Arrest Care",
    description:
      "Deliver post-ROSC care that protects the brain and heart: oxygenation, ventilation, haemodynamics, temperature, seizures, glucose and neuroprognostication.",
    content: "This module covers the care that determines outcome after return of spontaneous circulation.",
    duration: 50,
    sections: [
      {
        order: 1,
        title: "The First Hour after ROSC",
        content: `<h2>Post-ROSC priorities</h2>
<ul>
  <li><strong>Airway and breathing:</strong> secure the airway if needed; titrate oxygen to <strong>SpO₂ 94% to 99%</strong>, avoiding hypoxaemia and hyperoxia; target <strong>normocapnia</strong> (PaCO₂ appropriate for the child, avoid hypo- or hypercapnia)</li>
  <li><strong>Circulation:</strong> keep the <strong>systolic and mean blood pressure above the 5th and 10th percentile for age (at least above the 10th percentile)</strong>; use fluids and vasoactive infusions, with an arterial line if possible</li>
  <li>12-lead ECG, chest X-ray, echocardiography, lactate, glucose, electrolytes, blood gas</li>
  <li>Treat the cause: for example antibiotics for sepsis, drain pneumothorax, correct electrolytes</li>
  <li>Check and correct glucose: avoid both hypoglycaemia and hyperglycaemia</li>
  <li>Seek a paediatric intensive care bed and arrange safe transfer by a retrieval team</li>
</ul>
<h3>Temperature</h3>
<ul>
  <li><strong>Prevent fever</strong> (keep core temperature at or below 37.5 °C) for at least 72 hours; do not allow hyperthermia</li>
  <li><strong>Targeted temperature management</strong> is an option: <strong>either normothermia (36 to 37.5 °C) or hypothermia (32 to 34 °C) for 2 to 5 days</strong> are reasonable, then slow rewarming; avoid shivering and monitor for coagulopathy, infection, and electrolyte disturbance</li>
</ul>`,
      },
      {
        order: 2,
        title: "Neuroprotection, Seizures and Neuroprognostication",
        content: `<h2>Brain-directed care</h2>
<ul>
  <li><strong>Continuous EEG</strong> monitoring is recommended for comatose children after arrest where available, because non-convulsive seizures are common</li>
  <li>Treat clinical and electrographic seizures promptly (benzodiazepine, then levetiracetam, phenobarbital or others per protocol); do not give seizure prophylaxis routinely</li>
  <li>Raise the head of the bed (about 30 degrees) with the neck midline; avoid hypotension, hypoxaemia, hypo- and hypercapnia and hyperthermia</li>
</ul>
<h2>Prognostication (new in 2025)</h2>
<ul>
  <li>Use a <strong>multimodal approach</strong>: clinical examination, EEG, neuroimaging (MRI), somatosensory evoked potentials, and biomarkers, interpreted by experts</li>
  <li>Do <strong>not</strong> use a single factor. The first neurological assessment should not be made until at least about 72 hours after ROSC (and normothermia), and sedatives and paralytics must be accounted for.</li>
  <li>Discussions with the family should be honest, regular, and compassionate</li>
</ul>`,
      },
      {
        order: 3,
        title: "Recovery, Rehabilitation and Follow-Up",
        content: `<h2>Survivorship</h2>
<ul>
  <li>Survivors and families may have physical, cognitive, emotional and social needs that persist for months or years</li>
  <li><strong>Assess survivors for rehabilitation needs</strong> (physical, occupational, speech) and arrange evaluation within the <strong>first year</strong>, with school and neurodevelopmental support</li>
  <li>Offer emotional support and follow-up to <strong>families</strong> as well; ask about post-traumatic stress, anxiety and depression</li>
  <li>Debrief the team and provide support to staff after a death or a difficult resuscitation</li>
  <li>Document the arrest (for example in a registry) and use the data for quality improvement</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: Post-Cardiac Arrest Care",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "What is the temperature goal after ROSC in a comatose child?",
          options: JSON.stringify([
            "Prevent fever: either normothermia (36 to 37.5 °C) or hypothermia (32 to 34 °C) is acceptable",
            "Allow a temperature of 39 °C",
            "Always cool to 30 °C",
            "No monitoring is needed",
          ]),
          correctAnswer: "Prevent fever: either normothermia (36 to 37.5 °C) or hypothermia (32 to 34 °C) is acceptable",
          explanation: "Fever must be prevented. Targeted temperature management with either target for several days is acceptable.",
        },
        {
          order: 2,
          questionText: "What oxygen saturation target is recommended after ROSC?",
          options: JSON.stringify(["94% to 99%", "100% always", "88% to 92%", "80% to 85%"]),
          correctAnswer: "94% to 99%",
          explanation: "Avoid both hypoxaemia and hyperoxia.",
        },
        {
          order: 3,
          questionText: "Which blood pressure target is recommended after ROSC?",
          options: JSON.stringify([
            "Above the 10th percentile for age",
            "Any value",
            "Hypertension to 180 mmHg",
            "Below the 5th percentile",
          ]),
          correctAnswer: "Above the 10th percentile for age",
          explanation: "Hypotension worsens outcome; use fluids and vasoactive drugs to keep pressure at or above the target.",
        },
        {
          order: 4,
          questionText: "Which statement about neuroprognostication after paediatric cardiac arrest is correct?",
          options: JSON.stringify([
            "Use multiple modalities (examination, EEG, imaging, evoked potentials, biomarkers) and delay assessment until sedation and temperature effects are excluded",
            "Use a single pupil exam in the first hour",
            "Use the duration of CPR alone",
            "Decide at ROSC",
          ]),
          correctAnswer: "Use multiple modalities (examination, EEG, imaging, evoked potentials, biomarkers) and delay assessment until sedation and temperature effects are excluded",
          explanation: "Predicting outcome from one factor is unreliable.",
        },
        {
          order: 5,
          questionText: "A comatose child after arrest has subtle twitching. What monitoring should be arranged?",
          options: JSON.stringify(["Continuous EEG", "No monitoring", "Chest X-ray only", "Daily ECG"]),
          correctAnswer: "Continuous EEG",
          explanation: "Non-convulsive seizures are common after arrest and need EEG to detect and treat.",
        },
      ],
    },
  },
  {
    order: 9,
    title: "Module 9: Team Dynamics, Communication & Ethics",
    description:
      "Lead and work in a high-performing resuscitation team, communicate with closed loops, involve families and make ethical decisions.",
    content: "This module covers the human factors that decide whether good knowledge becomes good care.",
    duration: 40,
    sections: [
      {
        order: 1,
        title: "Team Roles and Communication",
        content: `<h2>High-performing resuscitation teams</h2>
<ul>
  <li><strong>Team leader</strong> (hands off, big-picture), <strong>compressor(s)</strong>, <strong>airway</strong>, <strong>IV/IO and drugs</strong>, <strong>monitor/defibrillator</strong>, <strong>recorder/timekeeper</strong></li>
  <li><strong>Closed-loop communication:</strong> order, repeat back, confirm when done</li>
  <li><strong>Clear roles</strong>, mutual respect, <strong>knowledge sharing</strong> and <strong>constructive intervention</strong>: any member may speak up about a safety concern</li>
  <li><strong>Summarise and re-evaluate</strong> often; call for help early</li>
  <li><strong>Psychological safety</strong> is a core team rule: everyone can ask a question or raise a concern without fear</li>
  <li><strong>Cognitive aids</strong>, such as weight-based dose charts or length-based tapes, reduce errors; calculate and double-check drug doses</li>
</ul>
<h3>Debriefing</h3>
<p>Short, structured, non-punitive debriefs after resuscitation improve performance, so schedule a hot debrief and, where possible, a later formal review.</p>`,
      },
      {
        order: 2,
        title: "Family Presence, Ethics and Care Across Settings",
        content: `<h2>Family</h2>
<ul>
  <li>Offer family members the opportunity to be present, with a dedicated support person</li>
  <li>Communicate in plain language; avoid jargon; be honest about uncertainty</li>
</ul>
<h2>Ethics</h2>
<ul>
  <li>Decisions to start, limit or stop resuscitation consider the child's best interests, the family's values, and prognosis, according to law and local policy</li>
  <li>Do-not-attempt-resuscitation orders should be discussed and documented in advance for children with life-limiting illness</li>
  <li>Organ donation conversations should be handled by trained staff according to national law</li>
</ul>
<h2>Low-resource settings</h2>
<p>Resuscitation succeeds where basics are reliable: oxygen, suction, a bag-mask of the right size, weight-based drug charts, trained staff and early referral. Use checklists and daily equipment checks, and practise regularly through drills and simulations.</p>`,
      },
    ],
    quiz: {
      title: "Check: Team Dynamics, Communication & Ethics",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "In closed-loop communication, after receiving an order the team member should:",
          options: JSON.stringify(["Repeat it back and confirm when completed", "Say nothing", "Wait for repeat", "Delegate"]),
          correctAnswer: "Repeat it back and confirm when completed",
          explanation: "Closed-loop communication prevents drug and task errors.",
        },
        {
          order: 2,
          questionText: "Which statement about family presence during resuscitation is correct?",
          options: JSON.stringify([
            "Family members should be offered the option to be present with a designated support person",
            "Families must always be excluded",
            "Families must always be present",
            "It is irrelevant",
          ]),
          correctAnswer: "Family members should be offered the option to be present with a designated support person",
          explanation: "Presence is supported when the family chooses it and a team member supports them.",
        },
        {
          order: 3,
          questionText: "Which is the best use of a debrief after a resuscitation?",
          options: JSON.stringify([
            "A structured, non-punitive review of what went well and what to improve",
            "Assigning blame",
            "Skipping it",
            "Only for deaths",
          ]),
          correctAnswer: "A structured, non-punitive review of what went well and what to improve",
          explanation: "Psychologically safe debriefing improves performance and team wellbeing.",
        },
        {
          order: 4,
          questionText: "A junior nurse notices the drug dose ordered is ten times too high. What should she do?",
          options: JSON.stringify([
            "Speak up clearly and ask to confirm the dose before giving it",
            "Give it, because the doctor ordered it",
            "Stay silent",
            "Change the dose herself without telling",
          ]),
          correctAnswer: "Speak up clearly and ask to confirm the dose before giving it",
          explanation: "Constructive intervention is expected from every team member.",
        },
      ],
    },
  },
] as const;

export type PalsModuleDef = (typeof PALS_MODULES)[number];
