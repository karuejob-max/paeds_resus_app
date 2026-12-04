import { ADULT_ACLS_SCENARIOS, createAdultAclsSimulation, getAdultAclsNextAction, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsScenarioId } from "./adult-acls-simulation-world";
import { ACLS_DRILL_ROLES, type AclsDrillRole } from "./acls-role-drills";

/**
 * Live role runs: the learner plays one code-team role inside a running case. A simulated leader
 * (the engine's own guided path, condensed) calls orders; the learner answers for THEIR role.
 * Content follows the AHA adult cardiac arrest algorithm and is flagged for clinical review.
 */
export const ACLS_ROLE_RUN_VERSION = "1.0.0";
export const ACLS_ROLE_RUN_MIN_QUESTIONS = 3;
export const ACLS_ROLE_RUN_PASS_RATIO = 0.8;

export type RoleCall = { prompt: string; options: readonly string[]; correct: number; why: string; /** Only offered in these scenarios (for prompts that describe a specific rhythm or cause). */ only?: readonly string[] };
const c = (prompt: string, options: string[], correct: number, why: string, only?: readonly string[]): RoleCall => ({ prompt, options, correct, why, only });
const ARREST = ["vf-pulseless-vt", "pea", "asystole", "reversible-cause-arrest", "tamponade-arrest", "hyperkalaemia-arrest", "hypothermia-arrest", "pulmonary-embolism-arrest"] as const;

/** Responses by role, keyed by the leader's command. Roles without an entry stand by. */
export const ROLE_CALLS: Record<AclsDrillRole, Record<string, RoleCall>> = {
  compressor_1: {
    start_cpr: c("Leader: 'Start compressions.' What do you do?", ["Start at once: lower half of the sternum, 100 to 120 per minute, at least 5 cm, full recoil", "Wait for the monitor to be attached first", "Start slowly and speed up after a minute"], 0, "Do not delay compressions. Start straight away with good rate, depth and recoil."),
    defibrillate: c("Leader: 'Charging, everyone clear.' You are compressing.", ["Keep compressing until the defibrillator is charged, then hands off on 'clear' for the shortest possible time", "Stop as soon as charging starts", "Keep compressing through the shock"], 0, "Compress while it charges (pre-shock pause as short as possible), hands off for the shock, then resume at once."),
    give_epinephrine: c("Leader: 'Epinephrine 1 mg IV.' Your job:", ["Keep compressing without a pause; the drug is given during compressions", "Stop to let the drug circulate", "Switch with Compressor 2 now"], 0, "Drugs are given during compressions. Do not pause."),
    reassess: c("Leader: 'Pause for rhythm check.'", ["Stop on the call, hands just above the chest, ready to resume immediately", "Stay on the chest and check a pulse yourself", "Walk away"], 0, "Pause only on the leader's call, stay ready, and resume the moment the leader says continue."),
    treat_reversible_cause: c("Leader is treating a reversible cause. You:", ["Keep compressions going unchanged", "Stop CPR until the cause is fixed", "Compress at a reduced depth"], 0, "CPR continues while causes are treated."),
  },
  compressor_2: {
    start_cpr: c("Compressor 1 has started CPR. Your job:", ["Get into position, watch rate and depth, and be ready to swap at 2 minutes", "Take over immediately", "Stand back and wait to be told"], 0, "Prepare to swap and give feedback."),
    reassess: c("Rhythm check is called. During the pause you:", ["Swap in and resume the moment the leader says continue", "Check a pulse", "Delay the swap to the next cycle"], 0, "Swap during the check so no extra pause is added."),
    defibrillate: c("A shock is about to be given. You are waiting to swap.", ["Stay clear of the patient and bed on 'clear', and be ready to start compressions straight after the shock", "Touch the patient to keep them steady", "Leave the room"], 0, "Nobody touches the patient during the shock. Resume immediately after."),
    give_epinephrine: c("Epinephrine was just given. Compressor 1's depth has dropped.", ["Tell the leader you are ready to swap at the next safe moment", "Say nothing", "Take over mid-compression"], 0, "Fatigue lowers quality quickly. Call for the swap early."),
    treat_reversible_cause: c("During cause treatment you see the chest is very soft under compressions.", ["Tell the leader, and check depth and hand position", "Compress harder than 6 cm", "Stop compressing"], 0, "Report what you see; keep to 5 to 6 cm."),
  },
  airway_ventilation: {
    start_cpr: c("Leader: 'Start CPR.' Before an advanced airway you give:", ["2 breaths after each 30 compressions, each about 1 second with visible chest rise", "A breath every 6 seconds", "Rapid breaths during compressions"], 0, "30:2 until an advanced airway is placed."),
    give_oxygen: c("Leader: 'Oxygen on.' You:", ["Connect high-flow oxygen to the bag-valve-mask and check the seal", "Wait for a blood gas", "Give oxygen only after ROSC"], 0, "Give high-flow oxygen during resuscitation; titrate after ROSC."),
    assist_ventilation: c("Leader: 'Support ventilation.' Chest rise is poor.", ["Reopen the airway, reseal the mask (two-person technique), then ventilate", "Squeeze harder", "Stop"], 0, "Fix the airway and seal first."),
    defibrillate: c("Leader: 'Everyone clear.' You are holding the mask with oxygen.", ["Hands off the patient, oxygen source moved away from the pads", "Keep squeezing the bag", "Hold the patient's head"], 0, "Clear the patient and move oxygen away from the shock."),
    reassess: c("Rhythm check pause. You notice end-tidal CO2 jumped to 40.", ["Tell the leader: 'ETCO2 has risen to 40, possible ROSC'", "Ignore it", "Hyperventilate"], 0, "A sudden sustained rise can signal ROSC; tell the leader."),
    treat_reversible_cause: c("Leader suspects hypoxia as the cause. You:", ["Confirm airway patency, a good seal, oxygen flow and chest rise", "Reduce oxygen", "Wait"], 0, "Check the airway and breathing basics first.", ["asystole"]),
  },
  monitor_defib_coach: {
    "assess:rhythm": c("Leader: 'What is the rhythm?' The trace is a chaotic wave with no complexes, and the patient is pulseless.", ["Ventricular fibrillation: shockable", "Asystole: not shockable", "Sinus rhythm"], 0, "Chaotic, no organised complexes plus no pulse is VF.", ["vf-pulseless-vt"]),
    start_cpr: c("CPR has started. As coach you:", ["Give real-time feedback on rate, depth, recoil and pauses", "Stay silent", "Only count the minutes"], 0, "Real-time feedback improves CPR quality.", ARREST),
    defibrillate: c("Leader: 'Shock now.' Pads are on, VF on the monitor.", ["Charge, say 'clear', check that no one touches the patient or bed, deliver, then say 'resume compressions'", "Deliver without a check", "Shock, then wait 30 seconds"], 0, "Safe shock procedure, then CPR immediately.", ["vf-pulseless-vt"]),
    reassess: c("2 minutes of CPR are up. You:", ["Say 'rhythm check' and read the rhythm on the pause", "Skip the check", "Shock without looking"], 0, "Read the rhythm in the pause, then the leader decides.", ARREST),
    pace: c("Leader: 'Start pacing.'", ["Pads on, pacing mode, set the rate and increase current until capture, then confirm a pulse", "Use defibrillation mode", "Start at the maximum rate"], 0, "Confirm electrical and mechanical capture; check the pulse."),
    prepare_synchronized_cardioversion: c("Leader: 'Prepare to cardiovert.'", ["Switch to SYNC and check the marker sits on each R wave", "Leave in defibrillation mode", "Skip the check"], 0, "Synchronised mode must be confirmed before the shock."),
    synchronized_cardioversion: c("Leader: 'Shock now' (synchronised).", ["Clear, then hold the shock button until the shock delivers on the next R wave; re-select SYNC if needed afterwards", "Release at once", "Use unsynchronised mode"], 0, "Synchronised shocks delay slightly to the R wave. Re-check sync before any repeat."),
    give_adenosine: c("Leader: 'Giving adenosine.'", ["Record a continuous rhythm strip during the push", "Turn the monitor off", "Pace the patient"], 0, "A strip during adenosine shows the effect on the rhythm."),
  },
  iv_io_meds: {
    give_epinephrine: c("Leader: 'Epinephrine 1 mg IV.'", ["Repeat back 'epinephrine 1 mg IV', push, flush with 20 mL, raise the arm, and call 'given'", "Give it silently", "Give 10 mg"], 0, "Closed-loop communication and a flush."),
    give_antiarrhythmic: c("Leader: 'Amiodarone.' First dose in shock-refractory VF:", ["300 mg IV/IO, repeat back, push, flush", "150 mg first", "1 g"], 0, "First dose 300 mg; second 150 mg."),
    start_cpr: c("CPR has started and there is no access.", ["Place an IV; if it fails quickly, go IO", "Wait for a central line", "Give drugs by mouth"], 0, "Establish vascular access without interrupting CPR."),
    pace: c("Pacing starts. The patient is conscious and in pain.", ["Tell the leader and prepare analgesia/sedation as ordered", "Do nothing", "Give atropine"], 0, "Transcutaneous pacing is painful; prepare what the leader orders."),
    give_atropine: c("Leader: 'Atropine.' Bradycardia dose:", ["1 mg IV every 3 to 5 minutes, maximum 3 mg", "10 mg", "0.1 mg"], 0, "Atropine 1 mg every 3 to 5 minutes up to 3 mg."),
    give_adenosine: c("Leader: 'Adenosine 6 mg.'", ["Rapid IV push in a large proximal vein, immediately followed by a flush; 12 mg if the first dose fails", "Slow infusion over 5 minutes", "Give 50 mg"], 0, "Adenosine has a very short half-life: rapid push and flush."),
    treat_reversible_cause: c("Leader suspects hypovolaemia and orders fluid.", ["Confirm the order, start a rapid bolus, and tell the leader when it is running", "Wait for a pump", "Ignore"], 0, "Closed-loop confirmation and a timely bolus.", ["pea"]),
    "treat_reversible_cause:hyperkalaemia": c("Leader suspects hyperkalaemia in a dialysis patient who missed sessions. You:", ["Confirm the order, give IV calcium (chloride or gluconate) slowly, tell the leader when it is in, and have insulin with glucose ready next", "Start a potassium infusion", "Wait for the laboratory potassium before giving anything"], 0, "Calcium protects the heart muscle within minutes. Insulin with glucose, sodium bicarbonate and nebulised salbutamol then move potassium into cells, and dialysis removes it (AHA 2025 special circumstances)."),
    "treat_reversible_cause:pulmonary_embolism": c("Leader suspects massive pulmonary embolism as the cause. You:", ["Prepare the thrombolytic as ordered, read the drug and dose back to the leader, and note the time", "Give repeated fluid boluses and nothing else", "Give nothing, because pulmonary embolism cannot be treated in arrest"], 0, "For confirmed or highly suspected pulmonary embolism, thrombolysis or embolectomy is reasonable, with prolonged CPR (AHA 2025 special circumstances)."),
    "treat_reversible_cause:hypothermia": c("The patient is very cold and the leader is rewarming while CPR continues. You:", ["Run warmed IV fluid and give drugs on the leader's order, following the standard algorithm", "Stop CPR until the patient is warm", "Give cold fluid to protect the brain"], 0, "In severe hypothermia CPR continues while the patient is rewarmed, and the AHA follows the standard ACLS algorithm alongside rewarming."),
    "treat_reversible_cause:cardiac_tamponade": c("Leader orders emergency pericardial decompression after a chest stab wound. You:", ["Keep IV access working, ready the equipment and fluids, and tell the leader when you are set", "Give a diuretic", "Remove the IV so the team can focus"], 0, "Decompression is the definitive treatment and CPR continues around it. Your job is working access and equipment, with closed-loop confirmation."),
  },
  scribe: {
    start_cpr: c("CPR starts. You:", ["Record the start time and call the 2-minute mark", "Wait until later", "Only record drugs"], 0, "Time every event, starting with CPR."),
    defibrillate: c("A shock is delivered. You record:", ["Time, shock number, energy, and the rhythm before it", "Nothing", "Only the energy"], 0, "A shock record needs time, number, energy and rhythm."),
    give_epinephrine: c("Epinephrine is given at 10:04. You announce:", ["'Epinephrine at 10:04; next due between 10:07 and 10:09'", "'Epinephrine at 10:04, next at 10:30'", "Nothing"], 0, "Every 3 to 5 minutes."),
    give_antiarrhythmic: c("Amiodarone 300 mg is given. You:", ["Record dose and time and note that 150 mg is the only repeat dose", "Record only the name", "Assume it can be repeated at 300 mg"], 0, "Track the cumulative dose."),
    reassess: c("Rhythm check pause. You:", ["Announce the time since the last check and record the rhythm", "Skip", "Stop the clock"], 0, "Record every check."),
    treat_reversible_cause: c("Leader is treating a reversible cause. You:", ["Record the cause and the action and tick it off the H's and T's list", "Stop recording", "Guess"], 0, "Document causes considered and treated."),
    pace: c("Pacing starts. You record:", ["Rate, current, and when capture is confirmed", "Nothing", "Only the start time"], 0, "Settings and capture are part of the record."),
  },
};

export const roleCallItemId = (role: string, key: string) => `role-call:${role}:${key}`;
export function callKey(cmd: AdultAclsCommand): string { return cmd.type === "assess" ? `assess:${cmd.target}` : cmd.type; }

/**
 * The key a role's call is stored under for this command. A cause-specific call
 * ("treat_reversible_cause:hyperkalaemia") wins over the general one for that command.
 */
export function resolveCallKey(role: AclsDrillRole, cmd: AdultAclsCommand): string {
  if (cmd.type === "treat_reversible_cause") { const specific = `treat_reversible_cause:${cmd.cause}`; if (ROLE_CALLS[role][specific]) return specific; }
  return callKey(cmd);
}

export type PathStep = { index: number; command: AdultAclsCommand; leaderLine: string };

const LEADER_LINES: Record<string, string> = {
  "assess:rhythm": "Leader: 'Check the rhythm and a pulse.'", start_cpr: "Leader: 'Start compressions.'", defibrillate: "Leader: 'Charging. Everyone clear. Shock.'", give_epinephrine: "Leader: 'Epinephrine 1 milligram IV.'",
  give_antiarrhythmic: "Leader: 'Give the antiarrhythmic.'", treat_reversible_cause: "Leader: 'Treat the reversible cause.'", give_oxygen: "Leader: 'Oxygen on.'", assist_ventilation: "Leader: 'Support ventilation.'", reassess: "Leader: 'Pause. Rhythm and pulse check.'",
  support_perfusion: "Leader: 'Support the blood pressure.'", pace: "Leader: 'Start pacing.'", prepare_synchronized_cardioversion: "Leader: 'Prepare to cardiovert.'", synchronized_cardioversion: "Leader: 'Shock now, synchronised.'",
  give_adenosine: "Leader: 'Adenosine, rapid push.'", vagal_manoeuvre: "Leader: 'Try a vagal manoeuvre.'", give_atropine: "Leader: 'Atropine.'", obtain_ecg: "Leader: 'Get a 12-lead.'", give_aspirin: "Leader: 'Aspirin.'", activate_reperfusion: "Leader: 'Activate the cath lab.'",
};
export const leaderLine = (cmd: AdultAclsCommand) => LEADER_LINES[callKey(cmd)] ?? (cmd.type === "assess" ? `Leader: 'Check ${cmd.target.replace(/_/g, " ")}.'` : "Leader: 'Continue.'");

/** The simulated leader's script: the engine's guided path, condensed (repeats collapsed, reassessment only after a treatment). */
const PATH_CACHE = new Map<string, PathStep[]>();
/** The script is deterministic, so it is computed once per scenario. Callers must not mutate the result. */
export function buildLeaderPath(scenarioId: AdultAclsScenarioId, maxSteps = 12): PathStep[] {
  const key = `${scenarioId}:${maxSteps}`; const hit = PATH_CACHE.get(key);
  if (hit) return hit;
  const built = computeLeaderPath(scenarioId, maxSteps); PATH_CACHE.set(key, built); return built;
}
function computeLeaderPath(scenarioId: AdultAclsScenarioId, maxSteps: number): PathStep[] {
  let s = createAdultAclsSimulation(scenarioId, "team_leader", "guided");
  const steps: PathStep[] = []; let lastKey = ""; let sinceTreatment = false; let prevApplied = "";
  for (let i = 0; i < 60 && steps.length < maxSteps; i++) {
    const n = getAdultAclsNextAction(s); if (!n) break;
    const k = callKey(n.command);
    // Two reassessments in a row means the engine is waiting on the clock, not on the team: the case is resolved.
    if (k === "reassess" && prevApplied === "reassess") break;
    prevApplied = k;
    const isReassess = k === "reassess"; const treat = !k.startsWith("assess") && !isReassess;
    const keep = k !== lastKey && (!isReassess || sinceTreatment);
    if (keep) { steps.push({ index: steps.length, command: n.command, leaderLine: leaderLine(n.command) }); lastKey = k; if (treat) sinceTreatment = true; if (isReassess) sinceTreatment = false; }
    s = reduceAdultAclsSimulation(s, n.command);
    if (s.patient.phase === "ended" || s.patient.phase === "failed") break;
  }
  return steps;
}

export type RoleRunStep = PathStep & { call: RoleCall | null; key: string };

export function buildRoleRun(role: AclsDrillRole, scenarioId: AdultAclsScenarioId): RoleRunStep[] {
  return buildLeaderPath(scenarioId).map((step) => { const key = resolveCallKey(role, step.command); const call = ROLE_CALLS[role][key] ?? null; return { ...step, key, call: call && (!call.only || call.only.includes(scenarioId)) ? call : null }; });
}
export function roleRunScenarios(role: AclsDrillRole): AdultAclsScenarioId[] {
  return ADULT_ACLS_SCENARIOS.map((x) => x.id as AdultAclsScenarioId).filter((id) => buildRoleRun(role, id).filter((s) => s.call).length >= ACLS_ROLE_RUN_MIN_QUESTIONS);
}

function seeded(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
/** Questions for a run, with options shuffled by seed. Index = step index. */
export function roleRunQuestions(role: AclsDrillRole, scenarioId: AdultAclsScenarioId, seed: number) {
  const rand = seeded(seed);
  return buildRoleRun(role, scenarioId).filter((s) => s.call).map((s) => {
    const call = s.call!; const order = call.options.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    return { step: s.index, itemId: roleCallItemId(role, s.key), prompt: call.prompt, options: order.map((i) => call.options[i]), correct: order.indexOf(call.correct), why: call.why };
  });
}
export function scoreRoleRun(questions: ReturnType<typeof roleRunQuestions>, answers: Record<string, number>) {
  const results = questions.map((q) => ({ step: q.step, correct: answers[String(q.step)] === q.correct, chosen: answers[String(q.step)] ?? null, answer: q.correct, why: q.why }));
  const correct = results.filter((r) => r.correct).length;
  return { correct, total: questions.length, passed: questions.length > 0 && correct / questions.length >= ACLS_ROLE_RUN_PASS_RATIO, results };
}
export { ACLS_DRILL_ROLES };
