/**
 * Canonical NRP 2025 summative question bank (25 unique stems).
 * AHA/AAP 2025 neonatal resuscitation (Part 5); disjoint from the diagnostic baseline and the module knowledge checks.
 *
 * Content version 2 (audited 2025-12-05): replaced items that taught superseded numbers (ventilation rate 40-60/min,
 * "21-30% below 35 weeks", the 1-minute SpO2 row, ETT formula, "tracheal suction for meconium") and added scenario items
 * for cord management at 60 seconds, ECG during compressions, the 3 mL flush, laryngeal mask and the 20-minute discussion.
 */
import type { AhaSummativeQuestionSeed } from "./aha-summative-types";

export const NRP_SUMMATIVE_QUESTIONS: AhaSummativeQuestionSeed[] = [
  {
    question: "How many links does the 2025 Newborn Chain of Care contain?",
    options: ["Three", "Five", "Seven", "Ten"],
    correctAnswer: 2,
    explanation:
      "The seven links are prevention, recognition and activation, initial steps, ventilation, advanced resuscitation, postnatal care and recovery.",
  },
  {
    question:
      "A mother at 31 weeks with chorioamnionitis is about to deliver. Which pre-birth preparation is most appropriate?",
    options: [
      "No preparation; wait to see how the baby is",
      "A team briefing with assigned roles, a checked equipment set including a plastic bag and hat, a cord plan, and skilled help called before birth",
      "Intubate the baby before the cord is clamped",
      "Draw up epinephrine and place a catheter before the baby is born",
    ],
    correctAnswer: 1,
    explanation:
      "High-risk births need anticipation: a briefing, roles, equipment check, thermal plan, cord plan and extra skilled help present before delivery.",
  },
  {
    question:
      "A term baby is breathing, has good tone and cries immediately. She is vigorous and no resuscitation is needed. What is the cord clamping recommendation?",
    options: [
      "Clamp within 10 seconds",
      "Defer clamping for at least 60 seconds",
      "Always clamp after 5 minutes",
      "Clamp only after placental delivery",
    ],
    correctAnswer: 1,
    explanation:
      "The 2025 guidelines recommend deferring cord clamping for at least 60 seconds for term and preterm babies who do not need immediate resuscitation.",
  },
  {
    question: "Which statement about umbilical cord milking in 2025 is correct?",
    options: [
      "It is recommended for all babies under 28 weeks",
      "It should not be performed in babies under 28 weeks because of potential harm",
      "It is better than deferred clamping for every vigorous term baby",
      "It is required before any resuscitation",
    ],
    correctAnswer: 1,
    explanation:
      "Milking is not recommended under 28 weeks (potential for harm). It may be reasonable for non-vigorous babies of 35 weeks or more, or at 28 to 36 weeks when deferred clamping is not possible.",
  },
  {
    question:
      "What temperature range should be maintained for a newborn during and after resuscitation?",
    options: ["32 to 34 °C", "35 to 36 °C", "36.5 to 37.5 °C", "38 to 39 °C"],
    correctAnswer: 2,
    explanation:
      "Aim for normothermia. Both hypothermia (under 36 °C) and hyperthermia (over 38 °C) are associated with adverse outcomes.",
  },
  {
    question:
      "A baby born through meconium-stained fluid is non-vigorous. What is the recommended approach?",
    options: [
      "Intubate and suction the trachea before any ventilation, routinely",
      "Perform the initial steps and ventilate if apnoeic or heart rate is under 100/min; suction the trachea only if obstruction is suspected",
      "Withhold ventilation until the meconium has been cleared",
      "Give epinephrine first",
    ],
    correctAnswer: 1,
    explanation:
      "Routine tracheal suction is not recommended and delays ventilation. Intubate and suction only for suspected tracheal obstruction.",
  },
  {
    question:
      "By when should positive-pressure ventilation be started for a baby who is apnoeic, gasping, or has a heart rate under 100/min after the initial steps?",
    options: [
      "Within 60 seconds of birth",
      "After 3 minutes",
      "After the first dose of epinephrine",
      "Only after intubation",
    ],
    correctAnswer: 0,
    explanation: "PPV should be started within the first 60 seconds of birth (COR 1) when these criteria are met.",
  },
  {
    question: "Which initial peak inflation pressure and ventilation rate are reasonable for newborn PPV?",
    options: [
      "40 to 50 cm H₂O at 10 per minute",
      "20 to 30 cm H₂O at 30 to 60 per minute, adjusted for effective chest rise",
      "10 cm H₂O at 90 per minute",
      "As high as needed to see the chest rise at 100 per minute",
    ],
    correctAnswer: 1,
    explanation:
      "The 2025 guideline: an initial peak inflation pressure of 20 to 30 cm H₂O adjusted to give effective ventilation, at 30 to 60 inflations per minute, inflation time 0.5 to 1 second.",
  },
  {
    question: "A baby born at 33 weeks needs PPV. Which starting oxygen concentration is recommended?",
    options: ["21%", "21% to 30%", "30% to 100%", "100%"],
    correctAnswer: 1,
    explanation:
      "Starting oxygen is by gestation: 35 weeks or more 21%; 32 to 34 weeks and 6 days 21% to 30%; under 32 weeks 30% to 100% may be reasonable. Then titrate to the saturation target.",
  },
  {
    question:
      "A baby born at 27 weeks needs PPV. Which statement reflects the 2025 guideline for the starting oxygen concentration?",
    options: [
      "Start at 21% only",
      "Starting at 30% to 100% may be reasonable, followed by titration to the target saturation",
      "Never use oxygen",
      "Start at 100% and stay there for 10 minutes",
    ],
    correctAnswer: 1,
    explanation:
      "For infants under 32 weeks receiving respiratory support at birth, starting at 30% to 100% oxygen may be reasonable, then titrate.",
  },
  {
    question: "Where should the pulse oximeter probe be placed in a newborn?",
    options: [
      "On the left foot",
      "On the right hand or wrist (preductal)",
      "On the ear lobe",
      "On the abdomen",
    ],
    correctAnswer: 1,
    explanation:
      "The preductal right hand or wrist is used so that the reading reflects oxygenation of blood to the upper body. Place it as soon as possible when support or oxygen is given.",
  },
  {
    question: "What is the target preductal SpO₂ at 3 minutes after birth?",
    options: ["50% to 60%", "70% to 75%", "85% to 95%", "95% to 100%"],
    correctAnswer: 1,
    explanation:
      "The 2025 table: 2 min 65 to 70%, 3 min 70 to 75%, 4 min 75 to 80%, 5 min 80 to 85%, 10 min 85 to 95%.",
  },
  {
    question:
      "During bag-mask ventilation the chest is not moving and the heart rate is not rising. After adjusting the mask and repositioning the head, what is the next corrective step in MR SOPA?",
    options: [
      "Start chest compressions",
      "Suction the mouth and nose if there is obstruction",
      "Give epinephrine",
      "Stop ventilation",
    ],
    correctAnswer: 1,
    explanation: "The order is Mask, Reposition, Suction, Open the mouth, Pressure increase, Alternative airway.",
  },
  {
    question: "For a spontaneously breathing preterm baby who needs respiratory support, which is reasonable?",
    options: [
      "Routine intubation for all",
      "CPAP instead of routine intubation",
      "Sustained inflations of 15 seconds in all babies under 28 weeks",
      "No support",
    ],
    correctAnswer: 1,
    explanation:
      "CPAP is reasonable instead of intubation (COR 2a, LOE A). Sustained inflations over 5 seconds in infants under 28 weeks are not recommended (harm).",
  },
  {
    question:
      "After 30 seconds of effective ventilation with visible chest rise the heart rate is 45/min. Which monitor should be used for the next steps?",
    options: [
      "Palpation of the umbilical cord only",
      "ECG, along with the pulse oximeter",
      "Blood pressure cuff",
      "None",
    ],
    correctAnswer: 1,
    explanation:
      "ECG is a Class 1 recommendation during compressions for the most reliable heart rate. Oximetry and auscultation are alternatives when ECG is not available.",
  },
  {
    question: "When chest compressions begin, the recommended oxygen concentration is:",
    options: ["21%", "40%", "100%, then weaned when the heart rate recovers", "0%"],
    correctAnswer: 2,
    explanation:
      "100% oxygen may be reasonable during compressions, then titrate to the saturation target.",
  },
  {
    question:
      "Which description of newborn chest compressions matches the 2025 recommendations?",
    options: [
      "Two fingers, 5 cm depth, ratio 15:2",
      "Two thumbs with encircling hands over the lower third of the sternum above the xiphoid, about one-third AP depth, 3:1 with ventilation",
      "One hand over the xiphoid, 30:2",
      "Two thumbs over the nipple line, 5:1",
    ],
    correctAnswer: 1,
    explanation:
      "Use the two-thumb encircling technique over the lower third of the sternum, compress about one third of the AP diameter, 3:1 with ventilation, rotating compressors every 2 to 5 minutes.",
  },
  {
    question:
      "A baby of 36 weeks fails face-mask ventilation after the corrective steps. Which airway option is reasonable?",
    options: [
      "A laryngeal mask, or intubation (video laryngoscopy is a useful tool)",
      "A nasopharyngeal airway only",
      "A tracheostomy",
      "Continue the same face mask indefinitely",
    ],
    correctAnswer: 0,
    explanation:
      "At 34 0/7 weeks or more a laryngeal mask is reasonable after failed face-mask ventilation, and intubation (traditional or video laryngoscopy) is also appropriate.",
  },
  {
    question:
      "The heart rate remains 40/min after coordinated compressions with an endotracheal tube and 100% oxygen. What is the recommended next medication step?",
    options: [
      "Epinephrine intravenously (umbilical vein or intraosseous) 0.01 to 0.03 mg/kg, flushed with 3 mL saline",
      "Epinephrine 1 mg regardless of weight",
      "Atropine 0.02 mg/kg",
      "Sodium bicarbonate bolus",
    ],
    correctAnswer: 0,
    explanation:
      "Epinephrine is given intravenously at 0.01 to 0.03 mg/kg of 0.1 mg/mL followed by a 3 mL flush, repeated every 3 to 5 minutes if the heart rate stays under 60/min.",
  },
  {
    question:
      "Epinephrine is needed but intravenous access is not yet in place. What is a reasonable bridging option?",
    options: [
      "Give epinephrine 0.05 to 0.1 mg/kg (0.5 to 1 mL/kg of 0.1 mg/mL) through the endotracheal tube while access is obtained",
      "Wait without giving a drug until the line is in",
      "Give the IV dose by mouth",
      "Give 1 mg intramuscularly",
    ],
    correctAnswer: 0,
    explanation:
      "An endotracheal dose of 0.05 to 0.1 mg/kg may be given while access is obtained, but the intravenous route is preferred and should not be delayed.",
  },
  {
    question:
      "A baby who was pale at birth after a placental abruption has a heart rate of 40/min despite effective ventilation, compressions and epinephrine. What should be given?",
    options: [
      "Volume 10 mL/kg of normal saline or blood over 5 to 10 minutes",
      "50 mL/kg normal saline rapidly",
      "Atropine",
      "Stop all treatment",
    ],
    correctAnswer: 0,
    explanation:
      "When blood loss is known or suspected and there is no response to epinephrine, give 10 mL/kg of crystalloid or blood over 5 to 10 minutes, and consider pneumothorax.",
  },
  {
    question:
      "A newborn with a suspected diaphragmatic hernia needs ventilation. Which is best?",
    options: [
      "Prolonged high-pressure bag-mask ventilation",
      "Early intubation, avoid prolonged bag-mask ventilation, and decompress the stomach with an orogastric tube",
      "Delay ventilation",
      "Give volume first",
    ],
    correctAnswer: 1,
    explanation:
      "Mask ventilation insufflates the bowel in the chest and worsens lung compression. Intubate early and decompress the stomach.",
  },
  {
    question:
      "After a baby has been resuscitated and is stable, which blood test should be checked early?",
    options: ["Glucose", "Cholesterol", "Thyroid antibodies", "HbA1c"],
    correctAnswer: 0,
    explanation:
      "Hypoglycaemia is common after resuscitation. Check the glucose and treat it according to the local neonatal protocol, alongside the temperature and breathing.",
  },
  {
    question:
      "A term baby has moderate to severe encephalopathy after a perinatal asphyxial event. Which is correct about cooling?",
    options: [
      "Cooling should be done within 6 hours in a unit with intensive care capability; if not available, avoid hyperthermia and arrange transfer",
      "Cooling is harmful and never recommended",
      "Warm the baby to 38 °C to improve outcome",
      "Cooling should start after 24 hours",
    ],
    correctAnswer: 0,
    explanation:
      "Therapeutic hypothermia improves outcomes in eligible babies when started within about 6 hours with monitoring. Without it, keep the baby normothermic and transfer.",
  },
  {
    question:
      "All resuscitation steps have been effectively completed and no heart rate has been detected by 20 minutes. What does the 2025 guideline recommend?",
    options: [
      "Automatically stop and leave the room",
      "Discuss redirection of care with the team and the family",
      "Continue for another 60 minutes regardless",
      "Never discuss it",
    ],
    correctAnswer: 1,
    explanation:
      "Redirection of care should be discussed with the team and family at 20 minutes in this situation. It is a shared decision, not an automatic stop.",
  },
];
