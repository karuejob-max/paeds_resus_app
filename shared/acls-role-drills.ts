/**
 * ACLS role drills: short situational drills for each non-leader code-team role.
 * Content follows the 2025 AHA adult cardiac arrest algorithm and is flagged for clinical review
 * (ACLS_ROLE_DRILL_STATUS). Answers live on the server only; the client receives questions without the key.
 */
export const ACLS_ROLE_DRILL_VERSION = "1.1.0";
export const ACLS_ROLE_DRILL_STATUS = "clinical_review" as const;
export const ACLS_DRILL_QUESTIONS_PER_RUN = 6;
export const ACLS_DRILL_PASS_CORRECT = 5;

export const ACLS_DRILL_ROLES = ["airway_ventilation", "compressor_1", "compressor_2", "monitor_defib_coach", "iv_io_meds", "scribe"] as const;
export type AclsDrillRole = (typeof ACLS_DRILL_ROLES)[number];

export const ACLS_ROLE_INFO: Record<AclsDrillRole, { title: string; job: string }> = {
  airway_ventilation: { title: "Airway and breathing", job: "Open the airway, give effective breaths, confirm the tube, protect against over-ventilation." },
  compressor_1: { title: "Compressor 1", job: "High-quality chest compressions, minimal pauses, swap on time." },
  compressor_2: { title: "Compressor 2", job: "Take over compressions on time and keep quality the same as Compressor 1." },
  monitor_defib_coach: { title: "Monitor, defibrillator and CPR coach", job: "Pads on, rhythm read, safe shock, and real-time feedback on CPR quality." },
  iv_io_meds: { title: "IV/IO and medications", job: "Secure access, prepare the right drug at the right dose and time, only on the leader's order." },
  scribe: { title: "Scribe and timekeeper", job: "Record every shock, drug and rhythm check, and call out when the next one is due." },
};

export type AclsDrillQuestion = { id: string; role: AclsDrillRole; situation: string; options: readonly string[]; correct: number; why: string };

const q = (role: AclsDrillRole, n: number, situation: string, options: string[], correct: number, why: string): AclsDrillQuestion => ({ id: `${role}-${n}`, role, situation, options, correct, why });

export const ACLS_DRILL_BANK: readonly AclsDrillQuestion[] = [
  q("compressor_1", 1, "You are starting compressions on an adult in cardiac arrest. What rate and depth?", ["80 to 100 per minute, 3 cm", "100 to 120 per minute, at least 5 cm and not more than 6 cm", "120 to 140 per minute, as deep as possible"], 1, "Adult CPR: 100 to 120 per minute, at least 5 cm and no more than 6 cm, with full recoil."),
  q("compressor_1", 2, "Where do you place your hands?", ["Upper sternum", "Lower half of the sternum", "Over the xiphoid process"], 1, "Heel of the hand on the lower half of the sternum, second hand on top."),
  q("compressor_1", 3, "Between compressions you should:", ["Rest your hands lightly on the chest", "Allow full chest recoil without leaning", "Lift your hands off to let the chest rise"], 1, "Leaning prevents recoil and reduces venous return. Keep hands in place but do not lean."),
  q("compressor_1", 4, "The defibrillator charges. How long may you pause compressions for the rhythm check and shock?", ["As short as possible, ideally under 10 seconds", "About 30 seconds", "Until the leader says continue"], 0, "Minimise interruptions: pre-shock and post-shock pauses should be as short as possible, ideally under 10 seconds."),
  q("compressor_1", 5, "How often should compressors swap?", ["Every 2 minutes, or sooner if tired", "Every 10 minutes", "Only when the leader notices fatigue"], 0, "Rotate about every 2 minutes (at the rhythm check) or sooner if quality drops."),
  q("compressor_1", 6, "A shock has just been delivered. What do you do?", ["Wait for a pulse check", "Resume compressions immediately", "Wait for the next rhythm check"], 1, "Resume CPR straight after the shock; the pulse check comes after the next 2 minutes unless there are signs of life."),
  q("compressor_1", 7, "An advanced airway is in place. Compressions continue at:", ["30:2 with pauses", "Continuous 100 to 120 per minute, breaths given asynchronously", "Pause every 10 compressions"], 1, "With an advanced airway, compress continuously and ventilate about once every 6 seconds."),
  q("compressor_1", 8, "You are tiring and your depth is dropping. You should:", ["Keep going until the 2 minutes end", "Say 'I am tiring' and swap at the next safe moment", "Slow down to save energy"], 1, "Fatigue lowers quality within a minute. Call for a swap early."),
  q("compressor_2", 1, "You are next to compress. When do you get ready?", ["Only after the leader calls you", "Position yourself at the end of the current cycle so the swap takes under 5 seconds", "Wait until Compressor 1 stops"], 1, "Be positioned and swap during the rhythm check to keep the pause short."),
  q("compressor_2", 2, "While Compressor 1 works, a useful job for you is:", ["Check their rate and depth and tell them if it drifts", "Take a break", "Hold the airway"], 0, "Watching quality and giving feedback is how teams keep compressions high quality."),
  q("compressor_2", 3, "Compressions on a bed: what do you add?", ["Nothing; the mattress is fine", "A firm backboard or move the patient to the floor", "A pillow under the shoulders"], 1, "A soft surface absorbs depth. Use a backboard or put the patient on the floor."),
  q("compressor_2", 4, "The compression-to-ventilation ratio before an advanced airway is:", ["15:2", "30:2", "5:1"], 1, "30 compressions to 2 breaths for adults without an advanced airway."),
  q("compressor_2", 5, "The monitor shows a rhythm check is due. Your role is to:", ["Stop compressions early", "Compress until the leader says 'stop' for the check", "Check a pulse yourself"], 1, "Keep compressing until the leader calls the pause."),
  q("compressor_2", 6, "A good swap looks like:", ["Both pause, then change", "Compressor 2 takes over immediately as Compressor 1 steps away", "Wait for the next shock"], 1, "A swap should add almost no pause."),
  q("compressor_2", 7, "You see the coach's feedback: rate 135 per minute. You:", ["Continue", "Slow to 100 to 120 per minute", "Speed up"], 1, "Too fast shortens filling time and depth. Aim for 100 to 120."),
  q("compressor_2", 8, "Compressions are done correctly when the chest is pushed down by:", ["2 cm", "At least 5 cm, not more than 6 cm", "8 cm"], 1, "The adult target depth is at least 5 cm and up to 6 cm."),
  q("airway_ventilation", 1, "Before an advanced airway, you give:", ["1 breath every 6 seconds", "2 breaths after every 30 compressions, each over about 1 second", "Rapid breaths as fast as possible"], 1, "30:2, each breath about 1 second with visible chest rise."),
  q("airway_ventilation", 2, "With an advanced airway in place, you ventilate:", ["Once every 6 seconds (about 10 per minute)", "Once every 2 seconds", "Only during pauses"], 0, "One breath every 6 seconds, without pausing compressions."),
  q("airway_ventilation", 3, "The best confirmation that the tube is in the trachea is:", ["Hearing air over the stomach", "Continuous waveform capnography", "The patient's colour"], 1, "Waveform capnography is the most reliable confirmation and monitor."),
  q("airway_ventilation", 4, "Chest rise is poor with a bag-mask. First action:", ["Squeeze harder and faster", "Re-open the airway (head tilt chin lift or jaw thrust) and reseal the mask", "Stop ventilation"], 1, "Reposition the airway and mask seal first. Two-person technique helps."),
  q("airway_ventilation", 5, "Why avoid hyperventilation in arrest?", ["It raises blood sugar", "It increases chest pressure, lowers venous return and coronary perfusion, and risks gastric inflation", "It cools the patient"], 1, "Over-ventilation reduces cardiac filling and perfusion."),
  q("airway_ventilation", 6, "The capnography reading suddenly rises to about 40 mmHg during CPR. This suggests:", ["The tube has moved", "Possible return of spontaneous circulation; tell the leader", "Hyperventilation"], 1, "A sudden sustained rise in end-tidal CO2 can signal ROSC. Tell the leader to check a pulse."),
  q("airway_ventilation", 7, "After ROSC, oxygen saturation should be targeted at:", ["100% always", "94 to 98%, avoiding both hypoxia and hyperoxia", "Below 85%"], 1, "2025 AHA and ILCOR: use 100% oxygen until saturation can be measured reliably, then target 94 to 98% and avoid hypoxia and hyperoxia."),
  q("airway_ventilation", 8, "You suspect a stomach filling with air. You:", ["Ventilate faster", "Reduce volume and rate to just visible chest rise", "Press on the abdomen"], 1, "Smaller, slower breaths reduce gastric inflation."),
  q("monitor_defib_coach", 1, "Pads are on and the rhythm is VF. The leader orders a shock. Before pressing the button you:", ["Say 'clear', and check that nobody, including you, touches the patient or bed, and oxygen is moved away", "Press immediately", "Ask compressors to keep going"], 0, "A clear safety check protects the team. Then shock."),
  q("monitor_defib_coach", 2, "After the shock you:", ["Check the rhythm again at once", "Tell the team to resume compressions immediately", "Wait 30 seconds"], 1, "Resume CPR straight away; rhythm is checked after 2 minutes."),
  q("monitor_defib_coach", 3, "Pad placement for an adult is:", ["Both on the front of the chest", "Right of the upper sternum below the clavicle, and left of the nipple on the mid-axillary line", "On the back only"], 1, "Anterolateral placement, or anteroposterior if preferred."),
  q("monitor_defib_coach", 4, "A patient with a pulse has unstable tachycardia. You prepare:", ["An unsynchronised shock", "Synchronised cardioversion: confirm sync mode and that the marker follows the R wave", "Compressions"], 1, "Unstable tachycardia with a pulse gets synchronised cardioversion."),
  q("monitor_defib_coach", 5, "The monitor shows organised rhythm during a check. You:", ["Shock it", "Ask the leader to check for a pulse", "Continue CPR without checking"], 1, "An organised rhythm needs a pulse check to separate PEA from ROSC."),
  q("monitor_defib_coach", 6, "As CPR coach you call out:", ["Nothing during CPR", "Rate, depth, recoil and pauses, and the capnography value", "Only the time"], 1, "Real-time feedback improves CPR quality."),
  q("monitor_defib_coach", 7, "The rhythm is asystole. Is it shockable?", ["Yes, 200 J", "No. Continue CPR, give epinephrine and look for causes", "Yes, once"], 1, "Asystole and PEA are non-shockable."),
  q("monitor_defib_coach", 8, "Shock energy for a biphasic defibrillator:", ["Use the manufacturer's recommended dose, usually 120 to 200 J; if unknown, use the maximum", "Always 50 J", "Always 360 J"], 0, "Follow the device. If unsure, use the maximum available."),
  q("iv_io_meds", 1, "IV access is difficult. Next route:", ["Wait for a central line", "Intraosseous access", "Give the drug by mouth"], 1, "IO is the immediate alternative if IV access fails."),
  q("iv_io_meds", 2, "Epinephrine in adult cardiac arrest is:", ["1 mg every 3 to 5 minutes", "10 mg once", "0.1 mg every minute"], 0, "1 mg IV/IO every 3 to 5 minutes."),
  q("iv_io_meds", 3, "In VF/pVT, amiodarone is first given after:", ["The first shock", "The third shock, 300 mg, then 150 mg for a second dose", "Never"], 1, "Amiodarone 300 mg is given for shock-refractory VF/pVT; the second dose is 150 mg. Lidocaine is an alternative."),
  q("iv_io_meds", 4, "After a peripheral IV drug push you:", ["Walk away", "Flush with 20 mL fluid and raise the limb", "Remove the line"], 1, "A flush and limb elevation help the drug reach the central circulation."),
  q("iv_io_meds", 5, "The leader says 'give epinephrine'. You say:", ["Nothing, and give it", "'Epinephrine 1 mg IV, given at (time)', and confirm back", "Wait to be asked again"], 1, "Closed-loop communication: repeat back, then confirm when given."),
  q("iv_io_meds", 6, "Adenosine for stable regular narrow-complex tachycardia: first dose is:", ["6 mg rapid IV push followed by a flush; 12 mg if needed", "50 mg slowly", "1 mg"], 0, "Adenosine 6 mg, then 12 mg, rapid push with flush, ideally via a proximal vein."),
  q("iv_io_meds", 7, "Atropine for symptomatic bradycardia:", ["1 mg every 3 to 5 minutes, maximum 3 mg", "10 mg once", "0.1 mg every 30 seconds"], 0, "Atropine 1 mg every 3 to 5 minutes, up to 3 mg; pacing or infusion if ineffective."),
  q("iv_io_meds", 8, "You are not sure of the dose the leader asked for. You:", ["Give your best guess", "Ask the leader to repeat and confirm the dose before drawing up", "Give half"], 1, "Never guess. Clarify and confirm."),
  q("scribe", 1, "You record each event with:", ["A description only", "The exact time", "The patient's name only"], 1, "Time every shock, drug and rhythm check."),
  q("scribe", 2, "Epinephrine was given at 10:04. The next dose is due between:", ["10:05 and 10:06", "10:07 and 10:09", "10:20 and 10:25"], 1, "Every 3 to 5 minutes, so 10:07 to 10:09."),
  q("scribe", 3, "How often is the rhythm check?", ["Every 2 minutes", "Every 10 minutes", "After every compression"], 0, "Every 2 minutes (about 5 cycles of 30:2)."),
  q("scribe", 4, "You track amiodarone because:", ["Doses are cumulative; 300 mg then 150 mg", "It is cheap", "It is not recorded"], 0, "Record the cumulative dose and prevent a repeat of the first dose."),
  q("scribe", 5, "At 2 minutes since the last rhythm check you:", ["Wait to be asked", "Announce 'two minutes, rhythm check due'", "Record silently"], 1, "Timekeeping is announced aloud."),
  q("scribe", 6, "Which belong in the record?", ["Shocks with energy, drugs with dose and route, rhythm at each check, ROSC time", "Only the final outcome", "Only the drugs"], 0, "The record must reconstruct the code."),
  q("scribe", 7, "You notice a drug was given twice by mistake. You:", ["Hide it", "Tell the leader straight away and record it", "Wait until the debrief"], 1, "Safety first: report immediately. Psychological safety is the first team rule."),
  q("scribe", 8, "Reversible causes (H's and T's) in your record are used to:", ["Remind the leader to consider and tick off causes", "Decorate", "Replace the algorithm"], 0, "Prompting cause review at each cycle supports the leader."),
];

export function drillBankByRole(role: AclsDrillRole) { return ACLS_DRILL_BANK.filter((item) => item.role === role); }

function seeded(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

/** Pick a deterministic set of questions for a seed, with options shuffled so the key is not guessable by position. */
export function pickDrillQuestions(role: AclsDrillRole, seed: number): AclsDrillQuestion[] {
  const rand = seeded(seed);
  const shuffle = <T,>(items: T[]) => { const a = [...items]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return shuffle([...drillBankByRole(role)]).slice(0, ACLS_DRILL_QUESTIONS_PER_RUN).map((item) => {
    const order = shuffle(item.options.map((_, i) => i));
    return { ...item, options: order.map((i) => item.options[i]), correct: order.indexOf(item.correct) };
  });
}

export function scoreDrill(questions: readonly AclsDrillQuestion[], answers: Record<string, number>) {
  const results = questions.map((item) => ({ id: item.id, correct: answers[item.id] === item.correct, chosen: answers[item.id] ?? null, answer: item.correct, why: item.why }));
  const correct = results.filter((r) => r.correct).length;
  return { correct, total: questions.length, passed: correct >= ACLS_DRILL_PASS_CORRECT, results };
}
