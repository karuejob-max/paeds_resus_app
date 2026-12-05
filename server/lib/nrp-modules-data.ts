/**
 * NRP (Neonatal Resuscitation Program) module catalog, aligned with the
 * 2025 American Heart Association / American Academy of Pediatrics Guidelines for CPR and ECC
 * (Part 5: Neonatal Resuscitation; Circulation 2025;152(16_suppl_2):S385-S423).
 *
 * Shared by seed-nrp.ts and runtime ensure-nrp-catalog.ts.
 *
 * Content version 2: audited 2025-12-05 against the 2025 guideline text. Corrections made to the earlier text:
 *   - cord clamping is deferred at least 60 s (term and preterm), with milking limited to defined groups
 *   - preterm starting oxygen follows gestation (21% / 21-30% / 30-100%), not "21-30% below 35 weeks"
 *   - ventilation rate is 30-60 inflations/min; "4-5 initial inflations" and "40-60/min" removed
 *   - the 1-minute SpO2 row is removed (the 2025 table starts at 2 minutes)
 *   - epinephrine is followed by a 3 mL saline flush (not 0.5-1 mL)
 *   - redirection of care is discussed at 20 minutes without a detectable heart rate (not 10 minutes)
 *   - routine tracheal suction for meconium is not recommended
 *   - ECG during compressions (Class 1), laryngeal mask from 34 weeks, video laryngoscopy and CPAP added
 * Clinical review: the clinical reviewer is the course owner. Learners can flag errors from the player.
 */
export const NRP_COURSE_TITLE =
  "Neonatal Resuscitation Program (NRP) — AHA/AAP 2025 Guidelines";

/** Bump when module text changes; ensure-nrp-catalog upgrades existing rows in place when it differs. */
export const NRP_CONTENT_VERSION = "2025-aha-aap-v2";

export const NRP_MODULES = [
  {
    order: 1,
    title: "Module 1: Newborn Chain of Care & Anticipation",
    description:
      "Understand the 2025 Newborn Chain of Care, assess risk before every birth, brief the team and check the equipment.",
    content:
      "Successful neonatal resuscitation begins before birth with risk assessment, a team, a briefing and an equipment check.",
    duration: 45,
    sections: [
      {
        order: 1,
        title: "The Newborn Chain of Care (2025)",
        content: `<h2>Newborn Chain of Care</h2>
<p>The 2025 AHA/AAP guidelines introduce the <strong>Newborn Chain of Care</strong>, a seven-link continuum from prenatal care to recovery and follow-up. Resuscitation is one link in a wider system, and the outcome of the newborn and of the parent are linked.</p>
<ol>
  <li><strong>Prevention:</strong> good antenatal and intrapartum care, and risk assessment that identifies the babies most likely to need help</li>
  <li><strong>Recognition and activation:</strong> anticipating the need, calling the right team and equipment before the birth</li>
  <li><strong>Initial steps:</strong> warmth, drying, stimulation, positioning, clearing the airway only when obstructed, and cord management</li>
  <li><strong>Ventilation:</strong> effective positive-pressure ventilation, the single most important step</li>
  <li><strong>Advanced resuscitation:</strong> secure airway, compressions, vascular access, epinephrine and volume</li>
  <li><strong>Postnatal care:</strong> monitoring and stabilisation after resuscitation, temperature, glucose, family communication</li>
  <li><strong>Recovery:</strong> follow-up for the baby and support for the family and the team</li>
</ol>
<div class="clinical-note">
  <strong>Key principle:</strong> About 5-10% of newborns need help to begin breathing and about 1% need advanced resuscitation. For those who need help, <em>effective ventilation of the lungs</em>, shown by a rising heart rate, is the priority. Most newborn compromise is respiratory, not primary cardiac.
</div>
<h3>Why the chain matters in our setting</h3>
<p>In many hospitals the baby is received by the same nurse who is looking after the mother. Every link is stronger when one trained person is assigned to the baby and nothing else, equipment is checked before the shift, and escalation routes are known in advance.</p>`,
      },
      {
        order: 2,
        title: "Risk Assessment: the Questions to Ask Before Every Birth",
        content: `<h2>Anticipate</h2>
<p>Every birth should have at least one person whose only responsibility is the newborn, trained to start ventilation and with equipment ready. A standard risk assessment is done before every birth. Ask:</p>
<ol>
  <li><strong>What is the gestational age?</strong> (Preterm babies lose heat faster, have weaker lungs and need different oxygen and cord plans.)</li>
  <li><strong>Is the amniotic fluid clear?</strong> (Meconium or infection raises the chance of respiratory depression.)</li>
  <li><strong>How many babies are expected?</strong></li>
  <li><strong>Are there other risk factors?</strong> maternal fever, diabetes, hypertensive disease, bleeding or abruption, non-reassuring fetal heart rate, breech or instrumental delivery, known fetal anomaly, no antenatal care, maternal sedation.</li>
  <li><strong>What is the plan for the cord?</strong> Agree it before the birth.</li>
</ol>
<p>If risk is high, call additional skilled help <em>before</em> delivery: someone who can intubate and place a line, and a second person for drugs and documentation.</p>
<h3>Antenatal counselling</h3>
<p>When time allows, speak with the parents about what might happen and who will be in the room. For extremely preterm babies and for babies with known anomalies, discuss the plan and the parents' values <em>before</em> birth.</p>`,
      },
      {
        order: 3,
        title: "Team Briefing & Equipment Check",
        content: `<h2>Brief, assign roles, check</h2>
<p>Team briefing and equipment checklists improve performance. For a high-risk birth, hold a short briefing:</p>
<ul>
  <li>Name the <strong>team leader</strong>, the <strong>airway</strong> person, the person who will <strong>monitor and time</strong>, and the person for <strong>medications and access</strong></li>
  <li>State the expected gestational age and likely problems</li>
  <li>Agree the cord plan, the first-minute plan, and what happens if the heart rate does not rise</li>
  <li>Assign someone to <strong>speak with the family</strong>. Do not let the briefing or the resuscitation delay communication with them.</li>
</ul>
<h3>Equipment (check before every birth)</h3>
<ul>
  <li>Radiant warmer on and warm; warm dry towels, hat, and a plastic bag or wrap for babies under 32 weeks</li>
  <li>Suction with correct catheter sizes, and a mucus extractor or bulb</li>
  <li>Self-inflating bag, flow-inflating bag or T-piece resuscitator with correct masks (preterm and term sizes); check it holds pressure and the pressure-relief valve or manometer works</li>
  <li>Oxygen source and blender if available; a <strong>pulse oximeter</strong> with a neonatal probe</li>
  <li>Stethoscope and a cardiac monitor with leads (ECG)</li>
  <li>Laryngoscope with the correct blade (straight, size 00, 0 and 1), endotracheal tubes 2.5, 3.0, 3.5, a stylet, an exhaled CO₂ detector, a laryngeal mask (size 1) and tape</li>
  <li>Umbilical venous catheter set (3.5 or 5 Fr), 0.1 mg/mL epinephrine (1:10,000), normal saline flushes and fluid for volume, glucose</li>
  <li>A clock or timer</li>
</ul>
<div class="clinical-note">
  <strong>Practical tip:</strong> Check the equipment at the start of every shift, not when the baby arrives. A bag that leaks or a warmer that is off is found in two minutes when you look, and is found too late when you do not.
</div>`,
      },
      {
        order: 4,
        title: "Terminology & Communication",
        content: `<h2>Words that help</h2>
<ul>
  <li>Use <strong>ventilations</strong> or <strong>inflations</strong> for assisted breaths from a bag, mask or T-piece, and <strong>compressions</strong> for chest compressions.</li>
  <li>Use <strong>closed-loop communication</strong>: the leader gives a clear instruction, the team member repeats it back, then reports when done ("Epinephrine 0.02 mg/kg through the umbilical vein: given").</li>
  <li>Say the heart rate, saturation and time aloud at each check so everyone has the same picture.</li>
  <li>Any team member may speak up when something looks wrong. Psychological safety is the first team rule.</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: Newborn Chain of Care",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText:
            "What is the most effective intervention for the great majority of newborns who need help after birth?",
          options: JSON.stringify([
            "Immediate chest compressions",
            "Effective ventilation of the lungs",
            "Epinephrine within the first minute",
            "100% oxygen for all newborns",
          ]),
          correctAnswer: "Effective ventilation of the lungs",
          explanation:
            "Newborn compromise is usually respiratory. Effective positive-pressure ventilation, shown by a rising heart rate, resolves most cases before compressions or drugs are ever needed.",
        },
        {
          order: 2,
          questionText: "The 2025 Newborn Chain of Care begins with which link?",
          options: JSON.stringify([
            "Chest compressions",
            "Prevention, including antenatal and intrapartum care",
            "Epinephrine administration",
            "Therapeutic hypothermia",
          ]),
          correctAnswer: "Prevention, including antenatal and intrapartum care",
          explanation:
            "The seven links run from prevention through recognition and activation, initial steps, ventilation, advanced resuscitation, postnatal care and recovery.",
        },
        {
          order: 3,
          questionText:
            "Which of the following should be done before every birth, not only before high-risk births?",
          options: JSON.stringify([
            "A standard risk assessment and an equipment check, with at least one person assigned only to the newborn",
            "Intubation of the baby",
            "Placement of an umbilical venous catheter",
            "Cord milking",
          ]),
          correctAnswer:
            "A standard risk assessment and an equipment check, with at least one person assigned only to the newborn",
          explanation:
            "Every birth needs a trained person whose only job is the baby, a risk assessment and a checked equipment set. A full team briefing is added for high-risk births.",
        },
        {
          order: 4,
          questionText: "Which statement about the team briefing before a high-risk birth is correct?",
          options: JSON.stringify([
            "It should include roles, the expected problems, the cord plan and who will talk to the family",
            "It is unnecessary if the team has worked together before",
            "It should be skipped when the baby is preterm because there is no time",
            "It should only name the leader",
          ]),
          correctAnswer:
            "It should include roles, the expected problems, the cord plan and who will talk to the family",
          explanation:
            "Briefings improve performance. Someone must also be assigned to speak with the family so communication is not delayed by the resuscitation.",
        },
      ],
    },
  },
  {
    order: 2,
    title: "Module 2: Initial Steps, Temperature & Cord Management",
    description:
      "Perform the initial steps, protect the baby from cold and heat, and manage the umbilical cord according to the 2025 guidelines.",
    content: "Initial steps within the first minute establish warmth, an open airway and breathing.",
    duration: 50,
    sections: [
      {
        order: 1,
        title: "The First Minute: Decide",
        content: `<h2>Three questions at birth</h2>
<p><strong>Term gestation? Good tone? Breathing or crying?</strong></p>
<ul>
  <li><strong>Yes to all three:</strong> the baby stays with the mother. Dry, place skin to skin, cover both, keep the temperature normal and keep watching the baby. This is routine care.</li>
  <li><strong>No to any:</strong> move the baby to the radiant warmer for the initial steps. Preterm babies and babies who are floppy or not breathing go to the warmer.</li>
</ul>
<h3>Initial steps (at the warmer)</h3>
<ol>
  <li><strong>Warm:</strong> place under the radiant warmer; keep the head in a neutral or slightly extended ("sniffing") position</li>
  <li><strong>Dry</strong> and remove wet linen (not for babies under 32 weeks who go into plastic)</li>
  <li><strong>Stimulate</strong> by gently rubbing the back or flicking the soles of the feet, for no more than a few seconds. Prolonged stimulation must not delay ventilation.</li>
  <li><strong>Clear the airway only if it appears obstructed.</strong> Routine suction is not recommended, including for meconium-stained fluid.</li>
</ol>
<p>Then assess <strong>breathing</strong> and <strong>heart rate</strong>. If the baby is apnoeic or gasping, or the heart rate is under 100/min, <strong>start positive-pressure ventilation within 60 seconds of birth</strong> and place the pulse oximeter.</p>
<h3>Labored breathing or persistent cyanosis</h3>
<p>If the heart rate is 100/min or more but breathing is laboured or the baby stays blue, position and clear the airway, place a pulse oximeter, give oxygen as needed and consider CPAP.</p>`,
      },
      {
        order: 2,
        title: "Thermoregulation (2025)",
        content: `<h2>Keep the baby normothermic</h2>
<p>Both cold and heat harm babies. The 2025 guidelines support keeping the temperature at <strong>36.5 to 37.5 °C</strong>, avoiding hypothermia (under 36 °C) and hyperthermia (over 38 °C). Check the temperature during and after resuscitation.</p>
<ul>
  <li>Dry and remove wet linen, use a pre-warmed radiant warmer and warm blankets</li>
  <li><strong>Preterm infants under 32 weeks:</strong> without drying, put the baby up to the neck in a plastic bag or wrap under the radiant warmer and put on a hat. Warm the room (about 23 to 25 °C).</li>
  <li>An exothermic (chemical) warming mattress may be considered for preterm babies but can cause hyperthermia, so monitor the temperature</li>
  <li><strong>Healthy babies:</strong> skin-to-skin contact with the mother, dried and covered, keeps the baby warm and helps with feeding and bonding</li>
  <li>Where radiant warmers are not available, use skin-to-skin (kangaroo) care, a warm room, dry towels and a hat</li>
</ul>
<div class="warning-note">
  Overheating is as important as chilling. Do not leave a plastic-wrapped preterm baby under a high-output warmer without checking the temperature.
</div>`,
      },
      {
        order: 3,
        title: "Umbilical Cord Management (2025)",
        content: `<h2>Cord management plan</h2>
<p>Agree the cord plan before the birth (it is one of the pre-birth questions).</p>
<table>
  <thead><tr><th>Baby</th><th>2025 recommendation</th></tr></thead>
  <tbody>
    <tr><td>Term and not needing immediate resuscitation</td><td>Defer clamping for <strong>at least 60 seconds</strong> (COR 2a)</td></tr>
    <tr><td>Preterm (under 37 weeks) and not needing immediate resuscitation</td><td>Defer clamping for <strong>at least 60 seconds</strong> (COR 1, LOE A)</td></tr>
    <tr><td>Non-vigorous term or late preterm (35 weeks or more)</td><td>Intact cord milking may be reasonable (COR 2b)</td></tr>
    <tr><td>Preterm 28 to 36 weeks when deferred clamping is not possible</td><td>Cord milking may be reasonable (COR 2b)</td></tr>
    <tr><td>Under 28 weeks</td><td><strong>Do not</strong> milk the cord (potential for harm)</td></tr>
    <tr><td>Vigorous term baby</td><td>Evidence does not support milking over deferred clamping</td></tr>
  </tbody>
</table>
<p>During deferred clamping, keep the baby warm and watch breathing, tone and colour. If the baby needs resuscitation and the cord is intact, effective ventilation takes priority, and a protocol with the cord intact can be used where the team is trained and equipment is available. Never delay ventilation of a baby who is not breathing while waiting for a clamp time.</p>`,
      },
      {
        order: 4,
        title: "Suction and Meconium",
        content: `<h2>Do not suction routinely</h2>
<p>Routine suctioning of the mouth, nose and trachea is <strong>not recommended</strong>, including for babies born through meconium-stained fluid, because it has no benefit and can delay ventilation or cause harm.</p>
<ul>
  <li>If the baby is breathing, no suction is needed. Wipe the face with a cloth if needed.</li>
  <li>If the airway appears obstructed by secretions during ventilation, suction the mouth and then the nose with a bulb or catheter. This is one of the corrective steps (MR SOPA).</li>
  <li>If ventilation is not effective after corrective steps and you suspect obstruction of the trachea (for example thick meconium), intubate and suction the trachea using the endotracheal tube and a meconium aspirator.</li>
  <li>A non-vigorous baby born through meconium follows the same initial steps and ventilation pathway. Do not delay ventilation to look for meconium.</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: Initial steps & cord management",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText:
            "A term newborn is limp and apnoeic, and has a heart rate of 80/min after the initial steps at the warmer. What is the next action?",
          options: JSON.stringify([
            "Chest compressions immediately",
            "Positive-pressure ventilation",
            "Epinephrine through the umbilical vein",
            "Skin-to-skin and observation only",
          ]),
          correctAnswer: "Positive-pressure ventilation",
          explanation:
            "A baby who is apnoeic or gasping, or whose heart rate is under 100/min, needs positive-pressure ventilation, started within 60 seconds of birth, before compressions or drugs are considered.",
        },
        {
          order: 2,
          questionText:
            "For a term or preterm newborn who does not need immediate resuscitation, umbilical cord clamping should be deferred for at least:",
          options: JSON.stringify(["10 seconds", "30 seconds", "60 seconds", "5 minutes"]),
          correctAnswer: "60 seconds",
          explanation:
            "The 2025 guidelines raised the recommended delay from 30 seconds to at least 60 seconds for term and preterm infants who do not need immediate resuscitation.",
        },
        {
          order: 3,
          questionText: "What is the temperature target for a newborn during and after resuscitation?",
          options: JSON.stringify([
            "32 to 34 °C",
            "36.5 to 37.5 °C",
            "38 to 39 °C",
            "There is no target",
          ]),
          correctAnswer: "36.5 to 37.5 °C",
          explanation:
            "Keep the temperature normal. Avoid hypothermia (under 36 °C) and hyperthermia (over 38 °C), both of which are associated with worse outcomes.",
        },
        {
          order: 4,
          questionText: "A baby born at 29 weeks needs help at the warmer. Which statement is correct?",
          options: JSON.stringify([
            "Dry and rub the baby vigorously before wrapping",
            "Place the baby in a plastic bag or wrap up to the neck without drying first, under the radiant warmer, and put on a hat",
            "Place the baby in a cold room so the baby will breathe",
            "Skip temperature monitoring to save time",
          ]),
          correctAnswer:
            "Place the baby in a plastic bag or wrap up to the neck without drying first, under the radiant warmer, and put on a hat",
          explanation:
            "For babies under 32 weeks, plastic wrap or a bag with a hat under a radiant warmer reduces heat loss. Monitor the temperature to avoid overheating.",
        },
        {
          order: 5,
          questionText:
            "A non-vigorous term baby is born through meconium-stained fluid. What is the recommended approach?",
          options: JSON.stringify([
            "Intubate and suction the trachea routinely before any other step",
            "Perform the initial steps and give positive-pressure ventilation if the baby is apnoeic or the heart rate is under 100/min, and suction the trachea only if the airway appears obstructed",
            "Give epinephrine before ventilation",
            "Withhold ventilation until the meconium is cleared",
          ]),
          correctAnswer:
            "Perform the initial steps and give positive-pressure ventilation if the baby is apnoeic or the heart rate is under 100/min, and suction the trachea only if the airway appears obstructed",
          explanation:
            "Routine suction, including tracheal suction for meconium, is not recommended. Ventilation is the priority; suction only for obstruction.",
        },
      ],
    },
  },
  {
    order: 3,
    title: "Module 3: Positive-Pressure Ventilation & MR SOPA",
    description:
      "Deliver effective positive-pressure ventilation, use oxygen and pulse oximetry correctly, apply the corrective steps, and know when CPAP and an alternative airway are needed.",
    content: "Ventilation technique and troubleshooting determine the outcome in most resuscitations.",
    duration: 60,
    sections: [
      {
        order: 1,
        title: "Positive-Pressure Ventilation (PPV)",
        content: `<h2>When and how</h2>
<p><strong>Start PPV within 60 seconds of birth</strong> for a baby who is apnoeic, gasping, or has a heart rate under 100/min despite the initial steps (COR 1).</p>
<ul>
  <li><strong>Rate:</strong> 30 to 60 inflations per minute (COR 2a)</li>
  <li><strong>Inflation time:</strong> 0.5 to 1 second per inflation</li>
  <li><strong>Pressure:</strong> an initial peak inflation pressure of 20 to 30 cm H₂O is reasonable, adjusted to the pressure that gives a gentle chest rise and a rising heart rate. Excessive pressure can injure the lungs.</li>
  <li><strong>PEEP</strong> (usually about 5 cm H₂O) may be reasonable, using a T-piece or a bag with a PEEP valve</li>
  <li>Sustained inflations of more than 5 seconds are <strong>not</strong> recommended for infants under 28 weeks (harm)</li>
  <li>Use a mask of the correct size, with a good seal; watch the chest rise, not just the dial</li>
  <li>A pulse oximeter is placed as soon as possible on the right hand or wrist, and an ECG may be added for a more accurate heart rate</li>
</ul>
<p>Assess the heart rate after 15 seconds of effective ventilation. Reassess after 30 seconds. Rising heart rate is the best sign of effective ventilation.</p>
<div class="warning-note">
  Do not use a flow-inflating bag or T-piece without checking that it delivers pressure. A self-inflating bag has no pressure reading unless a manometer is attached; use one if you have it.
</div>`,
      },
      {
        order: 2,
        title: "Oxygen: Starting Concentration and Pulse Oximetry",
        content: `<h2>Oxygen is a drug</h2>
<p>A <strong>pulse oximeter should be placed as soon as possible</strong> for any newborn receiving respiratory support or supplemental oxygen (COR 1). Use the right hand or wrist (preductal).</p>
<h3>Starting oxygen concentration when respiratory support is needed (2025)</h3>
<table>
  <thead><tr><th>Gestation</th><th>Starting oxygen</th></tr></thead>
  <tbody>
    <tr><td>35 weeks or more</td><td><strong>21%</strong> (room air)</td></tr>
    <tr><td>32 to 34 weeks and 6 days</td><td><strong>21% to 30%</strong></td></tr>
    <tr><td>Under 32 weeks</td><td><strong>30% to 100%</strong> may be reasonable (updated in 2025), then titrate down</td></tr>
  </tbody>
</table>
<p>Then <strong>titrate</strong> the oxygen up or down to meet the target saturation for the minutes of life. If no blender or oximeter is available, ventilate with room air and add oxygen only as available, and move the baby to a facility that can titrate oxygen.</p>
<h3>Target preductal SpO₂ (2025 algorithm)</h3>
<table>
  <thead><tr><th>Minutes after birth</th><th>Target SpO₂</th></tr></thead>
  <tbody>
    <tr><td>2 min</td><td>65% to 70%</td></tr>
    <tr><td>3 min</td><td>70% to 75%</td></tr>
    <tr><td>4 min</td><td>75% to 80%</td></tr>
    <tr><td>5 min</td><td>80% to 85%</td></tr>
    <tr><td>10 min</td><td>85% to 95%</td></tr>
  </tbody>
</table>
<p>Both hypoxaemia and hyperoxaemia are harmful, especially in preterm infants. In very preterm infants, a saturation that has not reached 80% by 5 minutes has been associated with death, which is a reason to check the airway and ventilation again.</p>
<p><strong>During compressions</strong>, use 100% oxygen (COR 2b), then wean once the heart rate recovers.</p>`,
      },
      {
        order: 3,
        title: "MR SOPA: Ventilation Corrective Steps",
        content: `<h2>If the heart rate is not rising or the chest is not moving</h2>
<ol>
  <li><strong>M</strong>: <strong>Mask</strong> adjustment (size, seal, correct hold)</li>
  <li><strong>R</strong>: <strong>Reposition</strong> the head (neutral or slightly extended)</li>
  <li><strong>S</strong>: <strong>Suction</strong> the mouth and nose if the airway is obstructed</li>
  <li><strong>O</strong>: <strong>Open</strong> the mouth slightly</li>
  <li><strong>P</strong>: <strong>Pressure</strong> increase, in steps, until there is a gentle chest rise</li>
  <li><strong>A</strong>: <strong>Alternative airway</strong>: laryngeal mask or endotracheal tube</li>
</ol>
<p>Take the steps in order, and check chest movement after each. The same steps apply when you are using a T-piece or a bag.</p>
<ul>
  <li>Alternative airway is needed when MR SOPA has not produced chest rise and a rising heart rate</li>
  <li>If the heart rate is under 60/min after 30 seconds of <em>effective</em> ventilation (visible chest rise), continue to the compressions pathway (Module 4). Do not start compressions until ventilation is effective.</li>
  <li>If the heart rate is 100/min or more and the baby is breathing spontaneously, reduce and stop PPV and provide postnatal support</li>
</ul>`,
      },
      {
        order: 4,
        title: "CPAP and the Spontaneously Breathing Preterm Baby",
        content: `<h2>CPAP</h2>
<p>For preterm infants who are breathing spontaneously but need respiratory support, <strong>CPAP is reasonable instead of routine intubation</strong> (COR 2a, LOE A). Evidence for high-flow nasal cannula versus CPAP is not established. The value of CPAP for term and late preterm babies is not as well established.</p>
<ul>
  <li>Use a T-piece with a mask, or a nasal CPAP device, with the starting pressure about 5 cm H₂O, and the lowest oxygen needed to reach the target saturation</li>
  <li>If the baby needs ongoing ventilation, apnoea, or the heart rate stays under 100/min, move to positive-pressure ventilation</li>
  <li>Plan early transfer for any preterm baby needing sustained support</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: PPV and MR SOPA",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "In MR SOPA, what does the letter 'P' stand for?",
          options: JSON.stringify([
            "Pulse oximeter placement",
            "Pressure increase",
            "Parental consent",
            "Placental delivery",
          ]),
          correctAnswer: "Pressure increase",
          explanation:
            "After mask adjustment, repositioning, suction and opening the mouth, increase the pressure in steps while watching for chest rise, before moving to an alternative airway.",
        },
        {
          order: 2,
          questionText: "Which ventilation rate is recommended for positive-pressure ventilation of a newborn?",
          options: JSON.stringify([
            "10 to 20 per minute",
            "30 to 60 per minute",
            "80 to 100 per minute",
            "As fast as possible",
          ]),
          correctAnswer: "30 to 60 per minute",
          explanation:
            "The 2025 guidelines state that a rate of 30 to 60 inflations per minute is reasonable, with an inflation time of 0.5 to 1 second and an initial peak pressure of 20 to 30 cm H₂O adjusted for effective ventilation.",
        },
        {
          order: 3,
          questionText:
            "A baby born at 38 weeks needs positive-pressure ventilation. What is the recommended starting oxygen concentration?",
          options: JSON.stringify(["21% (room air)", "40%", "60%", "100%"]),
          correctAnswer: "21% (room air)",
          explanation:
            "For babies 35 weeks or more, start with 21% oxygen and titrate to the saturation target using a pulse oximeter on the right hand or wrist.",
        },
        {
          order: 4,
          questionText:
            "A baby born at 28 weeks needs positive-pressure ventilation. Which statement matches the 2025 guideline?",
          options: JSON.stringify([
            "Start at 21% only; any higher oxygen is harmful",
            "Starting oxygen of 30% to 100% may be reasonable, followed by titration down to the saturation target",
            "Start at exactly 60% for 10 minutes",
            "Do not use oxygen for preterm babies",
          ]),
          correctAnswer:
            "Starting oxygen of 30% to 100% may be reasonable, followed by titration down to the saturation target",
          explanation:
            "For babies under 32 weeks the 2025 update states that starting at 30% to 100% oxygen may be reasonable, then titrating to the target saturation.",
        },
        {
          order: 5,
          questionText: "What is the target preductal SpO₂ at 5 minutes after birth?",
          options: JSON.stringify(["65% to 70%", "70% to 75%", "80% to 85%", "95% to 100%"]),
          correctAnswer: "80% to 85%",
          explanation:
            "The 2025 table runs 2 min 65-70%, 3 min 70-75%, 4 min 75-80%, 5 min 80-85% and 10 min 85-95%.",
        },
        {
          order: 6,
          questionText:
            "Chest compressions should be started when the heart rate remains below 60/min after:",
          options: JSON.stringify([
            "10 seconds of any ventilation attempt",
            "30 seconds of effective positive-pressure ventilation with chest rise",
            "3 minutes of skin-to-skin care",
            "The first dose of epinephrine only",
          ]),
          correctAnswer: "30 seconds of effective positive-pressure ventilation with chest rise",
          explanation:
            "Compressions are indicated for a heart rate under 60/min despite 30 seconds of effective ventilation. If the chest is not moving, correct the ventilation first.",
        },
      ],
    },
  },
  {
    order: 4,
    title: "Module 4: Chest Compressions & Advanced Airway",
    description:
      "Integrate 3:1 compressions with ventilations, use the ECG, and secure the airway with a laryngeal mask or an endotracheal tube.",
    content: "Compressions are coordinated with ventilations at 120 events per minute.",
    duration: 50,
    sections: [
      {
        order: 1,
        title: "Chest Compressions in the Newborn",
        content: `<h2>When and how</h2>
<ul>
  <li><strong>Indication:</strong> heart rate under 60/min after 30 seconds of effective ventilation through a secure airway (COR 1)</li>
  <li><strong>Monitoring:</strong> use an <strong>ECG</strong> during compressions (COR 1). Pulse oximetry and auscultation are acceptable alternatives only when ECG is not available, and pulse oximetry does not replace ECG for heart rate.</li>
  <li><strong>Ratio:</strong> 3 compressions to 1 ventilation (COR 2b). A pause is made for the ventilation, so the cycle is 3 compressions and 1 ventilation in about 2 seconds: 90 compressions and 30 ventilations per minute (120 events).</li>
  <li><strong>Technique:</strong> two-thumb encircling-hands technique is preferred (COR 2b)</li>
  <li><strong>Site:</strong> lower third of the sternum, above the xiphoid</li>
  <li><strong>Depth:</strong> about one third of the anterior-posterior diameter of the chest (COR 2b)</li>
  <li><strong>Oxygen:</strong> use 100% during compressions (COR 2b); wean once the heart rate recovers</li>
  <li><strong>Teamwork:</strong> rotate the compressor every 2 to 5 minutes to avoid fatigue and a fall in quality (COR 2b); say "one-and-two-and-three-and-breathe"</li>
  <li><strong>Reassess</strong> the heart rate after 60 seconds of coordinated compressions and ventilation. Keep pauses short.</li>
  <li>Stop compressions when the heart rate is 60/min or more; continue ventilation until the baby is breathing and the heart rate is over 100/min</li>
</ul>
<div class="warning-note">
  Compressions are not a rescue for poor ventilation. Most babies who do not respond to chest compressions have an airway or ventilation problem. Keep ventilating effectively.
</div>`,
      },
      {
        order: 2,
        title: "Endotracheal Intubation, Laryngeal Mask and Video Laryngoscopy",
        content: `<h2>Alternative airway</h2>
<p><strong>Intubation is recommended during chest compressions</strong> (COR 1), and an alternative airway is needed when face-mask ventilation has failed despite corrective steps.</p>
<ul>
  <li><strong>Laryngeal mask:</strong> reasonable as an alternative to intubation after failed face-mask ventilation in babies of <strong>34 0/7 weeks or more</strong> (COR 2a), and may be reasonable as the primary interface at that gestation (COR 2b). Check the manufacturer's weight limit (the usual size 1 mask is for babies about 2000 g or more).</li>
  <li><strong>Video laryngoscopy</strong> is a useful tool for intubation (COR 2a). Traditional laryngoscopy remains reasonable.</li>
  <li>Limit each intubation attempt to about 30 seconds; if unsuccessful, return to mask ventilation and try again.</li>
</ul>
<h3>Endotracheal tube size and depth</h3>
<table>
  <thead><tr><th>Weight</th><th>Gestation</th><th>Tube size (mm)</th></tr></thead>
  <tbody>
    <tr><td>Under 1 kg</td><td>Under 28 weeks</td><td>2.5</td></tr>
    <tr><td>1 to 2 kg</td><td>28 to 34 weeks</td><td>3.0</td></tr>
    <tr><td>Over 2 kg</td><td>Over 34 weeks</td><td>3.5</td></tr>
  </tbody>
</table>
<p><strong>Depth of insertion (tip to lip)</strong> is about weight in kg + 6 cm for a starting estimate; confirm by an <strong>exhaled CO₂ detector</strong>, rising heart rate, chest rise, equal breath sounds and misting in the tube. Chest X-ray confirms the final position.</p>
<p>Other indications to intubate: tracheal suction for suspected airway obstruction, prolonged ventilation, surfactant, and suspected diaphragmatic hernia.</p>`,
      },
      {
        order: 3,
        title: "Heart Rate Assessment: ECG, Oximetry, Stethoscope",
        content: `<h2>Know the heart rate accurately</h2>
<ul>
  <li><strong>ECG</strong> is useful for assessing the heart rate (COR 2a) and should be used during compressions (COR 1)</li>
  <li>Auscultation of the chest and pulse oximetry are reasonable when ECG is not available</li>
  <li>Feeling the umbilical cord pulse is quick but may under-count; do not rely on it alone when the rate is low</li>
  <li>Say the rate aloud after every assessment</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: Compressions & airway",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "What is the compression-to-ventilation ratio in neonatal resuscitation?",
          options: JSON.stringify(["30:2", "15:2", "3:1", "5:1"]),
          correctAnswer: "3:1",
          explanation:
            "Neonatal resuscitation uses 3 compressions to 1 ventilation, giving 90 compressions and 30 ventilations (120 events) per minute.",
        },
        {
          order: 2,
          questionText: "Which technique and site are recommended for chest compressions in a newborn?",
          options: JSON.stringify([
            "Two fingers on the upper sternum",
            "Two thumbs with encircling hands over the lower third of the sternum, above the xiphoid",
            "Heel of one hand over the xiphoid",
            "One thumb over the nipple line",
          ]),
          correctAnswer:
            "Two thumbs with encircling hands over the lower third of the sternum, above the xiphoid",
          explanation:
            "The two-thumb encircling technique over the lower third of the sternum, compressing about one third of the AP diameter, is recommended.",
        },
        {
          order: 3,
          questionText: "Which monitor should be used during newborn chest compressions?",
          options: JSON.stringify([
            "Blood pressure cuff only",
            "ECG",
            "No monitor",
            "Temperature probe",
          ]),
          correctAnswer: "ECG",
          explanation:
            "ECG monitoring during compressions is a Class 1 recommendation. Auscultation and oximetry are alternatives only when ECG is not available.",
        },
        {
          order: 4,
          questionText: "What should happen to the oxygen concentration when chest compressions begin?",
          options: JSON.stringify([
            "It is lowered to 21%",
            "It is increased to 100%, then weaned when the heart rate recovers",
            "It is switched off",
            "It does not change",
          ]),
          correctAnswer: "It is increased to 100%, then weaned when the heart rate recovers",
          explanation:
            "100% oxygen during compressions may be reasonable, then titrate to the saturation target once compressions stop.",
        },
        {
          order: 5,
          questionText:
            "A laryngeal mask is an acceptable alternative to intubation after failed face-mask ventilation in babies of at least:",
          options: JSON.stringify(["28 weeks", "30 weeks", "34 weeks", "Only after 40 weeks"]),
          correctAnswer: "34 weeks",
          explanation:
            "The 2025 guidelines state that a laryngeal mask is reasonable as an alternative to intubation after failed face-mask ventilation at 34 0/7 weeks or more (and may be reasonable as a primary interface at that gestation).",
        },
      ],
    },
  },
  {
    order: 5,
    title: "Module 5: Medications, Volume & Vascular Access",
    description:
      "Gain access through the umbilical vein or intraosseous route, and give epinephrine and volume correctly.",
    content: "Medications are rarely needed when ventilation is effective.",
    duration: 45,
    sections: [
      {
        order: 1,
        title: "Vascular Access",
        content: `<h2>Access during resuscitation</h2>
<ul>
  <li><strong>Umbilical venous catheter (UVC)</strong> is the recommended route of access (COR 1). Use a 3.5 or 5 Fr catheter, flushed with saline, inserted just far enough to get free blood return, usually about 2 to 4 cm in a term baby (low-lying), then secured.</li>
  <li><strong>Intraosseous (IO)</strong> access is useful if intravenous access fails or is not feasible (COR 2a)</li>
  <li>Never give drugs through a catheter that is not confirmed in the vein (free blood return, flushes easily)</li>
  <li>Use sterile technique as far as possible; do not delay resuscitation for a full sterile set-up</li>
</ul>`,
      },
      {
        order: 2,
        title: "Epinephrine",
        content: `<h2>Indication</h2>
<p>Give epinephrine if the heart rate remains <strong>under 60/min</strong> after at least 60 seconds of <em>effective</em> ventilation through a secure airway and coordinated compressions with 100% oxygen. The baby needs ventilation first: epinephrine does not substitute for it.</p>
<h3>Dose and route</h3>
<ul>
  <li><strong>Intravenous (UVC or IO), preferred:</strong> 0.01 to 0.03 mg/kg (0.1 to 0.3 mL/kg of the 0.1 mg/mL, 1:10,000, solution), followed by a <strong>3 mL normal saline flush</strong> (COR 1)</li>
  <li><strong>Endotracheal, while access is being obtained:</strong> 0.05 to 0.1 mg/kg (0.5 to 1 mL/kg of 0.1 mg/mL) (COR 2a), followed by a few positive-pressure breaths. Do not delay the IV route for this.</li>
  <li><strong>Repeat every 3 to 5 minutes</strong> if the heart rate stays under 60/min, preferably by the intravenous route (COR 2b)</li>
</ul>
<div class="warning-note">
  <strong>Check the concentration.</strong> Neonatal epinephrine is 0.1 mg/mL (1:10,000). A 1 mg/mL (1:1000) ampoule must be diluted. Write the dose in mg and in mL, say both aloud and double-check with a second person. Do not use the higher endotracheal dose by the intravenous route.
</div>
<p>Example: a 3 kg baby: 0.01 to 0.03 mg/kg is 0.03 to 0.09 mg, which is 0.3 to 0.9 mL of 0.1 mg/mL; flush with 3 mL.</p>`,
      },
      {
        order: 3,
        title: "Volume Expansion",
        content: `<h2>When to give volume</h2>
<p>Volume is indicated when there is known or suspected blood loss <em>and</em> the baby has not responded to ventilation, compressions and epinephrine. If the heart rate stays under 60/min, <strong>consider hypovolaemia and pneumothorax</strong>.</p>
<ul>
  <li><strong>Dose:</strong> 10 mL/kg of isotonic crystalloid (normal saline) or blood (O-negative, cross-matched where possible), given over 5 to 10 minutes and repeated if needed</li>
  <li>Signs of blood loss: pallor persisting despite oxygenation, weak pulses, poor response to resuscitation; history of placental abruption, cord rupture, vasa praevia, fetomaternal haemorrhage or a tight nuchal cord</li>
  <li>Give blood in the delivery room only when it is ready and a plan exists; otherwise give crystalloid and arrange transfusion</li>
  <li>Preterm infants: give volume slowly (over 5 to 10 minutes or longer) because of the risk of intraventricular haemorrhage</li>
</ul>`,
      },
      {
        order: 4,
        title: "If the Heart Rate Still Does Not Respond",
        content: `<h2>Systematic checklist</h2>
<ol>
  <li><strong>Is ventilation truly effective?</strong> Chest rise, tube position and depth, CO₂ detector, equipment (leaks, disconnected oxygen)</li>
  <li><strong>Are compressions good?</strong> Technique, depth, rate and coordination; rotate compressors</li>
  <li><strong>Is 100% oxygen being given?</strong></li>
  <li><strong>Did the epinephrine reach the vein?</strong> Catheter position, the right concentration and dose, flush</li>
  <li><strong>Consider hypovolaemia</strong> and give volume</li>
  <li><strong>Consider pneumothorax</strong> (unequal breath sounds, transillumination) or a congenital problem such as a diaphragmatic hernia, airway obstruction or severe anomalies</li>
</ol>`,
      },
    ],
    quiz: {
      title: "Check: Medications & access",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText:
            "What is the recommended intravenous epinephrine dose for neonatal resuscitation, using 0.1 mg/mL (1:10,000)?",
          options: JSON.stringify([
            "0.1 mg/kg",
            "0.01 to 0.03 mg/kg (0.1 to 0.3 mL/kg)",
            "0.5 mg/kg",
            "1 mg regardless of weight",
          ]),
          correctAnswer: "0.01 to 0.03 mg/kg (0.1 to 0.3 mL/kg)",
          explanation:
            "IV or IO epinephrine is 0.01 to 0.03 mg/kg (0.1 to 0.3 mL/kg of 0.1 mg/mL), followed by a 3 mL saline flush, repeated every 3 to 5 minutes if the heart rate stays under 60/min.",
        },
        {
          order: 2,
          questionText: "How should an intravenous dose of epinephrine be followed?",
          options: JSON.stringify([
            "With a 3 mL normal saline flush",
            "With nothing",
            "With a 10 mL dextrose flush",
            "With a bolus of 20 mL/kg",
          ]),
          correctAnswer: "With a 3 mL normal saline flush",
          explanation:
            "The 2025 guidelines recommend a 3 mL saline flush after intravenous epinephrine so the drug reaches the circulation.",
        },
        {
          order: 3,
          questionText:
            "If epinephrine must be given through the endotracheal tube before intravenous access is ready, the dose is:",
          options: JSON.stringify([
            "The same as the IV dose",
            "0.05 to 0.1 mg/kg (0.5 to 1 mL/kg of 0.1 mg/mL), while access is being obtained",
            "Half the IV dose",
            "Not permitted in neonates",
          ]),
          correctAnswer:
            "0.05 to 0.1 mg/kg (0.5 to 1 mL/kg of 0.1 mg/mL), while access is being obtained",
          explanation:
            "The endotracheal dose is higher because absorption is poor and less reliable. The intravenous route is preferred, so place access quickly.",
        },
        {
          order: 4,
          questionText: "Volume expansion in a newborn with suspected blood loss is typically given as:",
          options: JSON.stringify([
            "1 mL/kg over 1 second",
            "10 mL/kg of normal saline or blood over 5 to 10 minutes",
            "50 mL/kg over 30 minutes",
            "200 mL regardless of weight",
          ]),
          correctAnswer: "10 mL/kg of normal saline or blood over 5 to 10 minutes",
          explanation:
            "Give 10 mL/kg over 5 to 10 minutes when blood loss is known or suspected and there is no response to epinephrine.",
        },
        {
          order: 5,
          questionText:
            "The heart rate remains under 60/min after effective ventilation, compressions and epinephrine. Which causes should be considered?",
          options: JSON.stringify([
            "Hypovolaemia and pneumothorax",
            "Hypertension and hyperglycaemia",
            "Over-ventilation only",
            "None; continue the same steps",
          ]),
          correctAnswer: "Hypovolaemia and pneumothorax",
          explanation:
            "The algorithm says to consider hypovolaemia and pneumothorax if the heart rate remains under 60/min, along with rechecking ventilation and access.",
        },
        {
          order: 6,
          questionText: "Which access route is recommended during newborn resuscitation?",
          options: JSON.stringify([
            "An umbilical venous catheter, with intraosseous access if IV access fails",
            "A peripheral scalp vein only",
            "A femoral arterial line",
            "No access is ever needed",
          ]),
          correctAnswer: "An umbilical venous catheter, with intraosseous access if IV access fails",
          explanation:
            "UVC is the recommended route (COR 1). Intraosseous access is useful if intravenous access fails or is not feasible.",
        },
      ],
    },
  },
  {
    order: 6,
    title: "Module 6: Special Circumstances & Low-Resource Practice",
    description:
      "Apply the algorithm to preterm babies, meconium, diaphragmatic hernia, airway anomalies and settings with limited equipment.",
    content: "Common situations that change the approach, and how to adapt safely when equipment is limited.",
    duration: 40,
    sections: [
      {
        order: 1,
        title: "Preterm Infants",
        content: `<h2>Under 32 weeks (and all preterm babies)</h2>
<ul>
  <li><strong>Heat:</strong> plastic bag or wrap without drying, hat, warm room, check the temperature</li>
  <li><strong>Cord:</strong> defer clamping at least 60 seconds when not needing resuscitation; milking only in the groups listed in Module 2 and never under 28 weeks</li>
  <li><strong>Respiratory support:</strong> CPAP for breathing babies who need support; gentle PPV (peak pressure 20 to 30 cm H₂O adjusted) with PEEP; avoid sustained inflations over 5 seconds at under 28 weeks</li>
  <li><strong>Oxygen:</strong> under 32 weeks, 30% to 100% may be reasonable, then titrate to the saturation target (65 to 70% at 2 minutes, 85 to 95% at 10 minutes). 32 to 34 weeks: 21% to 30%.</li>
  <li><strong>Surfactant</strong> by trained staff according to local protocol when intubated and needing support</li>
  <li><strong>Transport</strong> early to a unit that can provide neonatal intensive care; keep warm throughout</li>
  <li>Handle gently; give volume slowly (risk of intraventricular haemorrhage)</li>
</ul>`,
      },
      {
        order: 2,
        title: "Meconium and the Non-Vigorous Baby",
        content: `<h2>Meconium-stained fluid</h2>
<ul>
  <li>Routine suction before or after birth is <strong>not recommended</strong>, including tracheal suction</li>
  <li>A vigorous baby stays with the mother. A non-vigorous baby is brought to the warmer for initial steps, and positive-pressure ventilation is started if the baby is apnoeic or gasping or the heart rate is under 100/min</li>
  <li>If ventilation does not move the chest and you suspect the trachea is blocked, intubate and suction the trachea through the tube</li>
  <li>Watch for respiratory distress, pneumothorax and persistent pulmonary hypertension in the hours after birth</li>
</ul>`,
      },
      {
        order: 3,
        title: "Congenital Problems",
        content: `<h2>Selected conditions</h2>
<ul>
  <li><strong>Congenital diaphragmatic hernia (scaphoid abdomen, bowel sounds in the chest):</strong> avoid prolonged bag-mask ventilation (it distends the bowel); intubate early; place an orogastric tube to decompress the stomach</li>
  <li><strong>Airway malformations (for example Pierre Robin sequence, choanal atresia):</strong> a prone position, an oral airway or a nasopharyngeal airway; a laryngeal mask may help if it fits; call for senior help early</li>
  <li><strong>Pneumothorax:</strong> unequal breath sounds, poor response to ventilation; transilluminate and decompress with a needle then a drain if needed</li>
  <li><strong>Hydrops, large effusions:</strong> prepare early for intubation, drainage and a team with extra skills</li>
  <li><strong>Abdominal wall defects (gastroschisis, omphalocele):</strong> keep the bowel moist and warm in a plastic bag with the baby on their side, avoid traction on the bowel</li>
  <li><strong>Neural tube defects:</strong> cover the defect with a sterile, warm, moist, non-adherent dressing; keep the baby prone or on the side</li>
</ul>`,
      },
      {
        order: 4,
        title: "Low-Resource Practice",
        content: `<h2>Doing the essentials well with what you have</h2>
<p>Many hospitals have no radiant warmer in every room, no oxygen blender or no pulse oximeter. The principles remain the same:</p>
<ul>
  <li><strong>Warmth:</strong> a warm room, dry towels, hats, skin-to-skin (kangaroo) contact, plastic bags for small babies</li>
  <li><strong>Ventilation first:</strong> a self-inflating bag and a correctly fitted mask are the most important equipment; practise the corrective steps until they are automatic</li>
  <li><strong>Oxygen:</strong> without a blender or oximeter, start with air; add oxygen only if the baby remains blue or the heart rate stays low despite effective ventilation, and escalate early for transfer</li>
  <li><strong>Suction:</strong> a bulb or a mucus extractor; do not use high suction pressure</li>
  <li><strong>Referral:</strong> know the route and phone numbers for transfer to a neonatal unit, and keep a transport kit ready</li>
  <li><strong>Practice:</strong> short regular drills, checked equipment, and a debrief after every resuscitation</li>
</ul>
<p>Always follow local, national and facility protocols alongside this course.</p>`,
      },
    ],
    quiz: {
      title: "Check: Special circumstances",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText:
            "In a newborn with a suspected congenital diaphragmatic hernia who needs ventilation, the approach is:",
          options: JSON.stringify([
            "Prolonged bag-mask ventilation at high pressure",
            "Intubate early, avoid prolonged bag-mask ventilation, and decompress the stomach with an orogastric tube",
            "Withhold ventilation",
            "Give epinephrine first",
          ]),
          correctAnswer:
            "Intubate early, avoid prolonged bag-mask ventilation, and decompress the stomach with an orogastric tube",
          explanation:
            "Bag-mask ventilation fills the bowel with gas and worsens lung compression, so intubate early and decompress the stomach.",
        },
        {
          order: 2,
          questionText:
            "Which statement about cord milking is consistent with the 2025 guidelines?",
          options: JSON.stringify([
            "It should never be used in any baby",
            "It is not recommended in babies under 28 weeks (potential for harm)",
            "It is preferred over deferred clamping for every vigorous term baby",
            "It should be done for every baby under 28 weeks",
          ]),
          correctAnswer: "It is not recommended in babies under 28 weeks (potential for harm)",
          explanation:
            "Milking is not recommended below 28 weeks; it may be reasonable in specific groups when deferred clamping is not possible, and it is not preferred over deferred clamping in vigorous term babies.",
        },
        {
          order: 3,
          questionText:
            "A hospital has no oxygen blender or pulse oximeter. A term newborn needs ventilation. What is the best approach?",
          options: JSON.stringify([
            "Do not ventilate until equipment arrives",
            "Ventilate with room air using a correctly fitted self-inflating bag and mask, add oxygen only if the baby stays blue or the heart rate stays low despite effective ventilation, and call for transfer",
            "Give epinephrine first",
            "Use 100% oxygen for 10 minutes then stop",
          ]),
          correctAnswer:
            "Ventilate with room air using a correctly fitted self-inflating bag and mask, add oxygen only if the baby stays blue or the heart rate stays low despite effective ventilation, and call for transfer",
          explanation:
            "Effective ventilation is the priority. Use air, escalate to oxygen only as needed, and plan transfer to a facility that can monitor and titrate.",
        },
      ],
    },
  },
  {
    order: 7,
    title: "Module 7: Post-Resuscitation Care, Family & Ethics",
    description:
      "Stabilise the baby after resuscitation, communicate with parents, and apply the 2025 guidance on redirecting care.",
    content: "Post-resuscitation care and shared decision-making complete the chain.",
    duration: 45,
    sections: [
      {
        order: 1,
        title: "Post-Resuscitation Care",
        content: `<h2>After the heart rate recovers</h2>
<p>A baby who has needed resuscitation remains at risk. Monitor <strong>respiratory effort, oxygenation, heart rate, temperature and blood glucose</strong>, and plan where the baby will be cared for.</p>
<ul>
  <li><strong>Airway and breathing:</strong> continue the lowest respiratory support needed; titrate oxygen to the saturation target; watch for pneumothorax, aspiration and apnoea</li>
  <li><strong>Temperature:</strong> keep 36.5 to 37.5 °C. Avoid hyperthermia.</li>
  <li><strong>Glucose:</strong> check early and treat hypoglycaemia according to the local neonatal protocol (commonly below 2.6 mmol/L); provide early feeding or IV dextrose as needed</li>
  <li><strong>Circulation:</strong> check heart rate, perfusion and blood pressure; give volume if hypovolaemic</li>
  <li><strong>Neurological status:</strong> watch for encephalopathy and seizures; the Sarnat or local scoring system can guide referral</li>
  <li><strong>Therapeutic hypothermia:</strong> for term and late preterm babies (usually 36 weeks or more) with moderate or severe hypoxic-ischaemic encephalopathy, controlled cooling to about 33 to 34 °C for 72 hours, started within 6 hours of birth, reduces death and disability. It must be done in a setting with intensive care capability and monitoring. If cooling is not available, keep the baby normothermic, avoid warming devices, and arrange urgent transfer.</li>
  <li><strong>Documentation:</strong> record the times, interventions, drugs and responses, Apgar scores, cord gases if available</li>
  <li>Hand over clearly to the neonatal or postnatal team</li>
</ul>`,
      },
      {
        order: 2,
        title: "Communicating with the Family",
        content: `<h2>Family</h2>
<ul>
  <li>Include <strong>family communication</strong> when you assign roles. One person (not the airway person) tells the parents what is happening, as early and honestly as the situation allows.</li>
  <li>Use plain language; avoid jargon; allow the parents to ask questions and to see and hold the baby when safe</li>
  <li>After the event, explain what happened, what was done, and what the next steps are; give a contact for questions</li>
  <li>Support for the team: acknowledge the stress of a difficult resuscitation and offer a debrief</li>
</ul>`,
      },
      {
        order: 3,
        title: "Redirection of Care and Ethical Decisions (2025)",
        content: `<h2>Shared decision-making</h2>
<p>Decisions about starting, withholding or stopping resuscitation require shared decision-making with the parents whenever possible, taking account of gestational age, known anomalies, regional outcomes data and parental values.</p>
<div class="warning-note">
  <strong>Updated in the 2025 guidelines:</strong> if all the steps of resuscitation have been effectively completed and no heart rate is detected by <strong>20 minutes</strong>, redirection of care should be discussed with the team and the family. (Earlier teaching used 10 minutes.)
</div>
<ul>
  <li>The 20-minute point is a time to <em>discuss</em>, not an automatic stopping point. Consider the quality of resuscitation, the response, the gestation and the family's wishes.</li>
  <li>For extremely preterm births and babies with serious anomalies, discuss the plan with the parents before birth where possible and agree who will lead the discussion</li>
  <li>Cultural, religious and legal frameworks differ; follow your institution's policy and the law</li>
  <li>Keep caring for the baby and the family with dignity if care is redirected: comfort, warmth, being held by the parents</li>
</ul>
<div class="clinical-note">
  Paeds Resus training supports clinical judgement. Learners must follow local law, hospital policy and licensing requirements.
</div>`,
      },
      {
        order: 4,
        title: "Debriefing and Quality Improvement",
        content: `<h2>Learn from every resuscitation</h2>
<ul>
  <li>Hold a short, blame-free debrief: what went well, what was difficult, what will we do differently</li>
  <li>Review the timeline: time to warmth, time to ventilation, time to oximeter and ECG, time to access and epinephrine</li>
  <li>Record events and report equipment problems</li>
  <li>Use drills with the real equipment, in the real place, at least every few months</li>
  <li>Paeds Resus <strong>ResusGPS</strong> provides bedside neonatal decision support. This course provides the cognitive foundation; hands-on simulation and instructor sign-off complete certification.</li>
</ul>`,
      },
    ],
    quiz: {
      title: "Check: Post-resuscitation & ethics",
      passingScore: 80,
      questions: [
        {
          order: 1,
          questionText: "After a baby is successfully resuscitated, which is a priority?",
          options: JSON.stringify([
            "Immediate discharge home",
            "Monitoring of breathing, oxygenation, heart rate, temperature and glucose",
            "100% oxygen for 24 hours",
            "Withholding all respiratory support",
          ]),
          correctAnswer: "Monitoring of breathing, oxygenation, heart rate, temperature and glucose",
          explanation:
            "Post-resuscitation care includes monitoring respiratory effort, oxygenation, heart rate, temperature and glucose, with a plan for ongoing care.",
        },
        {
          order: 2,
          questionText:
            "According to the 2025 guidelines, when should redirection of care be discussed if no heart rate is detected despite effective resuscitation?",
          options: JSON.stringify([
            "At 5 minutes",
            "At 10 minutes",
            "By 20 minutes, with the team and the family",
            "Never",
          ]),
          correctAnswer: "By 20 minutes, with the team and the family",
          explanation:
            "If all steps are effectively completed and no heart rate is detected by 20 minutes, redirection of care should be discussed with the team and the family.",
        },
        {
          order: 3,
          questionText:
            "For a term baby with moderate to severe hypoxic-ischaemic encephalopathy, which is correct?",
          options: JSON.stringify([
            "Active warming to 38 °C",
            "Therapeutic hypothermia, started within 6 hours in a setting with intensive care capability, or if not available keep the baby normothermic and arrange transfer",
            "No temperature management",
            "Immediate discharge",
          ]),
          correctAnswer:
            "Therapeutic hypothermia, started within 6 hours in a setting with intensive care capability, or if not available keep the baby normothermic and arrange transfer",
          explanation:
            "Controlled hypothermia improves outcome in eligible babies but requires monitoring and intensive care; without it, avoid hyperthermia and transfer.",
        },
        {
          order: 4,
          questionText: "What should be done about communication with the family during a resuscitation?",
          options: JSON.stringify([
            "Nothing until the end",
            "Assign a team member to communicate with the parents so it is not delayed",
            "Ask the airway person to explain while ventilating",
            "Only communicate if the baby dies",
          ]),
          correctAnswer: "Assign a team member to communicate with the parents so it is not delayed",
          explanation:
            "Include family communication in role assignment. The person who is managing the airway should not be the one explaining to the parents.",
        },
      ],
    },
  },
] as const;

export type NrpModuleDef = (typeof NRP_MODULES)[number];
