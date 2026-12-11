/**
 * Story voice for the ACLS room. The learner is a team leader at a bedside, so everything is told as it
 * would be heard and seen, not as an exam item: no "correct" labels, no named diagnosis, no green answers.
 * Pure functions (no React) so the wording is testable.
 */
import { describeAdultAclsOxygen, ADULT_ACLS_OXYGEN_DEVICES, ADULT_ACLS_TARGET_SPO2, type AdultAclsMentalStatus, type AdultAclsOxygenDevice, type AdultAclsState } from "./adult-acls-simulation-world";
import type { AclsPatientProfile } from "./acls-patient-profile";

export type Who = { name: string; he: string; his: string; him: string; He: string; His: string };

export function whoFrom(profile: Pick<AclsPatientProfile, "name" | "sex"> | null): Who {
  const female = profile?.sex !== "male";
  const name = profile?.name ?? "the patient";
  return female
    ? { name, he: "she", his: "her", him: "her", He: "She", His: "Her" }
    : { name, he: "he", his: "his", him: "him", He: "He", His: "His" };
}

export const FIRST_ACTIONS = ["scene", "stimulate", "help", "breathing", "pulse"] as const;
export type FirstAction = (typeof FIRST_ACTIONS)[number];

export function openingStory(w: Who, age?: number): string {
  const who = age ? `${w.name}, ${age}` : w.name;
  return `You are called urgently to the bedside of ${who}. A nurse is already there and looks relieved to see you. “Please look at ${w.name}, I am worried.” You walk up to the bed.`;
}

export function firstActionLabel(a: FirstAction, w: Who): string {
  switch (a) {
    case "scene": return "Look around the area and put on gloves";
    case "stimulate": return `Speak loudly to ${w.name} and tap ${w.his} shoulders`;
    case "help": return "Call out for help";
    case "breathing": return `Watch ${w.his} chest for breathing`;
    default: return "Feel for a pulse at the neck";
  }
}

export function sceneStory(): string {
  return "You scan the area. The floor is dry and nothing is in the way, no loose leads, no sharps. You pull on gloves.";
}
export function rushedStory(): string {
  return "You lean in, but a colleague catches your sleeve. “Careful, there is fluid all over the floor by the bed.” You step back and look around first.";
}
export function stimulateStory(w: Who, mental: AdultAclsMentalStatus): string {
  switch (mental) {
    case "alert": return `${w.name} turns and answers you, but ${w.he} looks frightened and unwell.`;
    case "confused": return `${w.name} mumbles an answer that does not quite make sense.`;
    case "altered": return `${w.name} only groans and barely stirs when you shout and squeeze ${w.his} shoulder.`;
    default: return `${w.name} does not react at all, however loudly you call.`;
  }
}
export function helpStory(): string {
  return "You shout for help. Within seconds the charge nurse arrives with the emergency trolley and the monitor, and two more hands join you at the bed.";
}
export function breathingStory(w: Who, breathing: string, rr: number): string {
  if (breathing === "apnoeic") return `You watch ${w.his} chest for several seconds. Nothing moves, and ${w.he} is not breathing.`;
  if (breathing === "hypoventilating") return `${w.His} chest rises slowly and shallowly, about ${rr} breaths a minute.`;
  return `${w.His} chest rises and falls, about ${rr} breaths a minute.`;
}
export function pulseStory(w: Who, pulse: string): string {
  if (pulse === "absent") return `You press two fingers on ${w.his} neck and count slowly. You cannot feel a pulse.`;
  if (pulse === "severely_reduced") return `The pulse at ${w.his} neck is very faint and hard to find.`;
  if (pulse === "reduced") return `You feel a pulse at ${w.his} neck, but it is weak.`;
  return `You feel a strong pulse at ${w.his} neck.`;
}
export function afterFirstChecks(w: Who, pulse: string): string {
  return pulse === "absent"
    ? `The bay goes quiet. Everyone is looking at you, waiting for your instruction.`
    : `${w.name} is alive but clearly sick. You decide to work through ${w.his} problems one at a time.`;
}

export function airwayStory(w: Who, mental: AdultAclsMentalStatus): string {
  switch (mental) {
    case "alert": return `${w.name} is talking to you, so ${w.his} airway is open. Nothing in ${w.his} mouth needs clearing.`;
    case "confused": return `${w.name} is talking but slowly. ${w.His} airway is open for now. You see nothing in ${w.his} mouth.`;
    case "altered": return `${w.name} is drowsy and snoring with each breath. You see nothing in ${w.his} mouth to clear.`;
    default: return `${w.name} makes no sound and has no gag or cough when you touch ${w.his} lips. You see nothing in ${w.his} mouth to clear.`;
  }
}

/** What the leader does to the airway, as a sentence: "You tilt Akinyi's head back...", never "You nasopharyngeal airway". */
export function airwayActionStory(w: Who, action: string): string {
  switch (action) {
    case "suction": return `You ask for suction and clear ${w.his} mouth.`;
    case "position": return `You tilt ${w.name}'s head back and lift the chin to open the airway.`;
    case "jaw": return `You put your fingers behind the angles of ${w.his} jaw and push it forward to open the airway.`;
    case "opa": return `You measure an oropharyngeal airway against ${w.his} face and slide it in over the tongue.`;
    case "npa": return `You lubricate a nasopharyngeal airway and pass it gently along the floor of ${w.his} nose.`;
    default: return `You leave ${w.his} airway as it is.`;
  }
}

export function perfusionStory(w: Who, pulse: string): string {
  if (pulse === "adequate") return `${w.His} hands are warm and the nail beds refill in under two seconds.`;
  if (pulse === "reduced") return `${w.His} hands and feet are cool. The nail bed takes about three seconds to pink up. ${w.His} wrist pulse is weak but the neck pulse is there.`;
  if (pulse === "severely_reduced") return `${w.He} is cold, clammy and mottled. The nail bed takes over four seconds to refill and there is no pulse at the wrist.`;
  return `${w.He} is cold and grey, with no pulse anywhere.`;
}

export const STORY_STEP_PROMPT = {
  airway: (w: Who) => `You look at ${w.name}'s airway. What do you do?`,
  breathing: (w: Who) => `You turn to ${w.his} breathing. What do you do?`,
  circulation: (w: Who) => `Now ${w.his} circulation. What do you want to know, and what do you do?`,
  disability: (w: Who) => `You check how awake ${w.name} is.`,
  cause: (w: Who) => `The nurse asks quietly: “What do you think brought this on?”`,
  cpr: (w: Who) => `${w.name} is not breathing and has no pulse. The team is waiting. What do you do?`,
  rhythm: () => `A colleague wheels in the defibrillator. “Shall I put the pads on?”`,
  treat: () => `The team stands ready, hands on equipment.`,
  capno: (w: Who, tubed = false) => tubed ? `The anaesthetist has the airway and is watching the monitor with the nurse.` : `Compressions are going. The anaesthetist stands at ${w.name}'s head: “Shall I secure the airway?”`,
  causes: (w: Who) => `A few minutes have passed. The nurse asks: “What could have caused this for ${w.name}?”`,
} as const;

/** What the trace looks like, never what it is called: naming it is the learner's job. */
export function rhythmTrace(rhythm: string, rate: number): string {
  switch (rhythm) {
    case "ventricular_fibrillation": return "a chaotic, wavy line with no recognisable complexes";
    case "asystole": return "a flat line, apart from a little wander of the baseline";
    case "polymorphic_vt": return `wide, fast complexes at about ${rate} a minute that change shape and height from beat to beat, so the tracing seems to twist around the baseline`;
    case "ventricular_tachycardia": return `wide, regular, fast complexes at about ${rate} a minute`;
    case "pulseless_electrical_activity": return `organised complexes on the screen at about ${rate} a minute`;
    case "sinus_rhythm": return `regular narrow complexes, each preceded by a P wave, ${rate > 100 ? "fast, " : rate < 60 ? "slow, " : ""}at about ${rate} a minute`;
    case "sinus_tachycardia": return `regular narrow complexes, each preceded by a P wave, fast, at about ${rate} a minute`;
    case "sinus_bradycardia": return `regular narrow complexes, each preceded by a P wave, slow, at about ${rate} a minute`;
    case "complete_heart_block": return `P waves and QRS complexes marching along independently of each other, with a slow ventricular rate of about ${rate} a minute`;
    case "supraventricular_tachycardia": return `very fast, regular, narrow complexes with no visible P waves at about ${rate} a minute`;
    case "atrial_fibrillation": return `an irregularly irregular rhythm with narrow complexes and no P waves, at about ${rate} a minute`;
    case "atrial_flutter": return `a regular narrow-complex rhythm with sawtooth baseline waves, at about ${rate} a minute`;
    default: return `a trace at about ${rate} a minute`;
  }
}
/** Assessment results as things seen or heard, not as table rows. */
export function assessStory(w: Who, target: string, state: AdultAclsState): string | null {
  const p = state.patient;
  const seen = (state.observations as Record<string, string | number | undefined>)[target];
  if (seen === undefined) return null;
  switch (target) {
    case "breathing": return breathingStory(w, p.breathing, p.respiratoryRate);
    case "pulse": return pulseStory(w, p.pulse);
    case "spo2": { const on = state.environment.oxygen; return `The probe reads oxygen saturation ${p.spo2} percent${on ? `, on ${describeAdultAclsOxygen(on)}` : ", on room air"}.`; }
    case "heart_rate": return `The monitor shows a heart rate of ${p.heartRate}.`;
    case "blood_pressure": return `The nurse reads out the pressure: ${p.systolicBp} over ${p.diastolicBp}.`;
    case "rhythm": return `On the screen: ${rhythmTrace(p.rhythm, p.heartRate)}. What rhythm is it?`;
    case "mental_status": return `${w.name} is ${p.mentalStatus === "alert" ? "awake and talking" : p.mentalStatus === "confused" ? "awake but confused" : p.mentalStatus === "altered" ? "drowsy, responding only to voice or pain" : "completely unresponsive"}.`;
    case "etco2": return `The nurse reads the capnography out loud: “${sentence(seen)}”`;
    case "trachea": return `You feel where the windpipe sits. ${sentence(seen)}`;
    case "neck_veins": return `You look at ${w.his} neck. ${sentence(seen)}`;
    case "bleeding": return `You look over ${w.him} and the bed. ${sentence(seen)}`;
    case "breath_sounds": return `You listen to both sides of the chest. ${sentence(seen)}`;
    case "airway_history": return `The nurse tells you: “${sentence(seen)}”`;
    default: return sentence(seen);
  }
}

/** One sentence from a terse cue: capitalised, one full stop. */
function sentence(v: string | number): string {
  const t = String(v).trim().replace(/[.\s]+$/, "");
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : "";
}

/** What the leader's own treatment looks like in the room. The effect is never described, only the action. */
/** What a 12-lead ECG shows, once the learner has asked for it. */
export function ecgFinding(scenarioId: string): string {
  if (scenarioId === "acs-to-vf") return "It shows ST elevation across the anterior leads, with ST depression in the inferior leads.";
  if (scenarioId.includes("wide-complex")) return "It shows a regular, fast, wide-complex rhythm.";
  if (scenarioId.includes("narrow")) return "It shows a regular, fast, narrow-complex rhythm.";
  return "You read it for ST changes, rate and rhythm.";
}

type OxygenOn = { device: AdultAclsOxygenDevice | "bag_mask"; flowLpm: number };
const DEVICE_PHRASE: Record<AdultAclsOxygenDevice, string> = { nasal_prongs: "nasal prongs", face_mask: "a simple face mask", non_rebreather: "a non-rebreather mask with a reservoir bag" };

/** Oxygen as the instructor would say it: the device and the flow. A change reads as a change, never as the same thing again. */
export function oxygenStory(w: Who, device: AdultAclsOxygenDevice, flowLpm: number, before: OxygenOn | null | undefined): string {
  const flow = `${flowLpm} litres a minute`;
  if (before && before.device === device) return `The nurse turns the oxygen ${flowLpm > before.flowLpm ? "up" : "down"} to ${flow}.`;
  if (before && before.device !== "bag_mask") return `The nurse takes off ${describeAdultAclsOxygen(before).replace(/ at \d+ litres a minute$/, "")} and puts ${DEVICE_PHRASE[device]} on ${w.name} instead, with the oxygen at ${flow}.`;
  return device === "nasal_prongs"
    ? `A nurse fits nasal prongs to ${w.name} and sets the oxygen to ${flow}.`
    : `A nurse places ${DEVICE_PHRASE[device]} over ${w.his} nose and mouth and sets the oxygen to ${flow}.`;
}
export function bagStory(w: Who, ratePerMin: number, arrest = false, ratio?: string, withAirway = false): string {
  if (arrest && ratio === "continuous") return `The compressor keeps pushing without stopping and a colleague squeezes the bag over the top of the compressions, with oxygen running at 15 litres a minute.`;
  if (arrest && ratio) return `The compressor counts out loud. After every ${ratio === "15:2" ? "15" : "30"} compressions they stop, a colleague gives two breaths with the bag-mask over about a second each, and compressions restart at once. Oxygen runs at 15 litres a minute.`;
  const every = ratePerMin === 6 ? "10 seconds" : ratePerMin === 20 ? "3 seconds" : "6 seconds";
  if (arrest && withAirway) return `With the airway in place, a colleague squeezes the bag one breath every ${every} while compressions carry on without stopping, with oxygen running at 15 litres a minute.`;
  return `${arrest ? "At every pause in compressions, a" : "A"} colleague holds the mask sealed on ${w.his} face and squeezes the bag, one breath every ${every}, with oxygen running at 15 litres a minute.`;
}
export function advancedAirwayStory(type: "ett" | "supraglottic"): string {
  return type === "ett"
    ? "The anaesthetist passes a tube between the cords while compressions carry on, inflates the cuff and attaches the bag. The chest seems to rise."
    : "The anaesthetist slides a supraglottic airway into place while compressions carry on and attaches the bag. The chest seems to rise.";
}
export function capnographyAttachedStory(): string {
  return "The nurse clips the waveform capnography sensor onto the airway. A trace appears on the monitor.";
}
export function fixAirwayStory(action: "reposition" | "replace"): string {
  return action === "replace" ? "The anaesthetist takes the tube out and places a fresh one, then reconnects the bag and the capnography." : "The anaesthetist deflates the cuff, pulls the tube back, passes it again and reconnects the bag and the capnography.";
}
export function coachCprStory(): string {
  return "You lean in: “Push hard and fast, five to six centimetres, let the chest come fully back up. Swap compressors now.” The new compressor takes over.";
}

export function fluidStory(w: Who, volumeMl: number): string {
  return `The nurse runs ${volumeMl} millilitres of fluid into ${w.name}'s line as a quick bolus.`;
}
export function pressorStory(w: Who, dose: number, wasDose: number): string {
  if (!wasDose) return `The nurse draws up noradrenaline and starts the infusion at ${dose} micrograms per kilogram per minute.`;
  return `The nurse turns the noradrenaline ${dose > wasDose ? "up" : "down"} to ${dose} micrograms per kilogram per minute.`;
}

/**
 * Guided-mode coaching after the learner looks at the saturation or the pressure. It states what the numbers say and what
 * the next rung is, in plain words, and never names an answer in Standard mode (the caller only shows it when guided).
 */
export function responseCoach(state: AdultAclsState, target: "spo2" | "blood_pressure"): string | null {
  const p = state.patient;
  const on = state.environment.oxygen;
  if (target === "blood_pressure") {
    const slow = p.phase === "post_rosc" && p.heartRate > 0 && p.heartRate < 55 && (state.scenarioId === "hyperkalaemia-arrest" || state.scenarioId === "hypothermia-arrest")
      ? ` The pulse is slow (${p.heartRate}): keep treating the cause (${state.scenarioId === "hyperkalaemia-arrest" ? "calcium, and shifting the potassium" : "active rewarming"}) while you support the pressure; if the slow rate keeps the pressure down, pacing or a chronotropic infusion is the next step.` : "";
    if (p.systolicBp >= 90 && slow) return `Systolic pressure is ${p.systolicBp}: at or above the 90 you want after an arrest.${slow}`;
    if (p.systolicBp >= 90) return `Systolic pressure is ${p.systolicBp}: at or above the 90 you want after an arrest.`;
    const pf = state.environment.perfusion;
    if (!pf || (!pf.fluidMl && !pf.noradrenalineMcgKgMin)) return `Systolic pressure is ${p.systolicBp}, below 90. Support the circulation, then check it again.${slow}`;
    return `Still ${p.systolicBp}, below 90. What you have given is not enough yet: give more fluid, or turn the noradrenaline up, then check again.`;
  }
  if (p.spo2 > 98 && p.phase === "post_rosc") return `Saturation is ${p.spo2}%: a little above the 90 to 98% window. After an arrest, too much oxygen can harm the brain and heart, so turn the oxygen down until it settles inside the window.`;
  if (p.spo2 >= ADULT_ACLS_TARGET_SPO2) return `Saturation is ${p.spo2}%: at or above the ${ADULT_ACLS_TARGET_SPO2} you aim for.`;
  if (!on) return `Saturation is ${p.spo2}%, below ${ADULT_ACLS_TARGET_SPO2}. ${p.breathing === "apnoeic" ? "She is not breathing, so a mask will not help: give breaths with a bag-mask." : "Give oxygen: choose a device and a flow rate, then check the saturation again."}`;
  if (p.breathing === "apnoeic" && on.device !== "bag_mask") return `Still ${p.spo2}%. The chest is not moving, so oxygen on the face is not getting in. Breaths from a bag-mask are what is needed.`;
  if (on.device === "bag_mask") return `Still ${p.spo2}% while being bagged. Check the chest rises with each breath and that the rate is right; look for another cause.`;
  const info = ADULT_ACLS_OXYGEN_DEVICES[on.device];
  const atMaxFlow = on.flowLpm >= info.flows[info.flows.length - 1];
  if (on.device === "non_rebreather" && atMaxFlow) return `Still ${p.spo2}% on ${describeAdultAclsOxygen(on)}: that is the most oxygen a mask can give. ${p.breathing !== "adequate" ? "She is not moving enough air: help her breathe with a bag-mask." : "Look for another reason the oxygen is not getting through."}`;
  return atMaxFlow
    ? `Still ${p.spo2}% on ${describeAdultAclsOxygen(on)}, which is the most this device can give. Change to a device that delivers more.`
    : `Still ${p.spo2}% on ${describeAdultAclsOxygen(on)}. Turn the flow up, or change to a device that delivers more, then check again.`;
}

export function treatmentStory(w: Who, label: string, scenarioId = ""): string {
  const known: Record<string, string> = {
    "Start CPR": `You kneel and start compressions, counting out loud. A colleague takes the head and the bag.`,
    "Give oxygen": `A nurse puts a mask on ${w.name} and turns the oxygen on.`,
    "Assist ventilation": `A colleague holds the mask sealed on ${w.his} face and squeezes the bag in time with your counting.`,
    "Support perfusion": `You ask for fluid to run through the line.`,
    "Defibrillate": `“Charging. Everybody clear.” The shock is delivered and compressions restart at once.`,
    "Epinephrine": `The nurse draws up the epinephrine and gives it through the line, then flushes.`,
    "Antiarrhythmic": `The nurse draws up the antiarrhythmic and gives it through the line, then flushes.`,
    "Vagal manoeuvre": `You coach ${w.name} through a vagal manoeuvre.`,
    "Adenosine 6 mg": `The nurse gives 6 mg of adenosine as a fast push followed by a rapid flush.`,
    "Adenosine 12 mg": `The nurse gives 12 mg of adenosine as a fast push followed by a rapid flush.`,
    "Atropine": `The nurse gives the atropine through the line.`,
    "Pace": `The pacing pads go on and the machine starts pacing.`,
    "Analgesia (fentanyl)": `The nurse draws up a small dose of fentanyl and gives it slowly through the line.`,
    "Sedation (midazolam)": `The nurse gives a small dose of midazolam through the line, slowly, watching the pressure.`,
    "Unsynchronized high-energy shock": `You charge the defibrillator to its full dose, check that everyone is clear and press the shock button.`,
    "Magnesium sulfate": `The nurse draws up 2 g of magnesium sulfate and gives it slowly through the line.`,
    "Naloxone": `The nurse draws up naloxone and gives it, then watches the chest.`,
    "Calcium": `The nurse draws up calcium and gives it slowly through the line, watching the monitor.`,
    "Epinephrine infusion": `The nurse starts an epinephrine infusion through a pump.`,
    "Dopamine infusion": `The nurse starts a dopamine infusion through a pump.`,
    "Obtain 12-lead ECG": `A 12-lead ECG is run and handed to you. ${ecgFinding(scenarioId)}`,
    "Give aspirin": `${w.name} is given the aspirin to chew.`,
    "Activate reperfusion": `You call the cath lab team and give them the story.`,
    "Prepare synchronized cardioversion": `The defibrillator is switched to synchronised mode and the pads are checked.`,
    "Synchronized cardioversion": `“Charging, everybody clear.” The synchronised shock is delivered.`,
    "Treat tension pneumothorax": `You tell the team: “Let's decompress the chest.” They get the needle ready and decompress it.`,
  };
  if (known[label]) return known[label];
  if (/^Treat /.test(label)) return `You tell the team: “${label.replace(/^Treat /, "Let's treat ")}.” They get on with it.`;
  return `You ask the team for ${label.toLowerCase()}.`;
}

export const ASSESS_PHRASES: Record<string, string> = {
  breathing: "Watch the chest and count the breaths",
  pulse: "Feel for a central pulse",
  airway_history: "Ask the nurse what happened just before",
  spo2: "Put the finger probe on",
  breath_sounds: "Listen to both sides of the chest",
  trachea: "Feel where the windpipe sits",
  heart_rate: "Look at the heart rate",
  blood_pressure: "Ask for a blood pressure",
  rhythm: "Put the monitor on and look at the rhythm",
  neck_veins: "Look at the neck veins",
  bleeding: "Look for bleeding or fluid loss",
  mental_status: "Check how awake they are",
};

/** A rejected or unhelpful action told in the team's voice. Never says which answer would have been right. */
export function failureStory(w: Who, message: string): string {
  if (/Assess at least one cue/i.test(message)) return `The nurse hesitates. “Do we know why this happened to ${w.name}? We haven't looked for anything yet.” No one moves until you decide what to check.`;
  if (/does not match/i.test(message)) return `You give the treatment. Nothing about ${w.name} changes, and your team looks at you for what comes next.`;
  if (/only after confirming cardiac arrest/i.test(message)) return `The nurse looks puzzled. “Is that what we should be doing right now?” You wait for the rhythm and pulse to make that clear.`;
  // Refused actions: say plainly what stopped it, so the learner is never left guessing.
  if (/already (responded|recovered)/i.test(message)) return `The monitor already shows ${w.name}'s heart rate has come up, so nobody gives or starts anything more. ${message}`;
  if (/No pacing pads/i.test(message)) return `The nurse checks the trolley. “There is no pacer on this unit; it is being fetched and will be a while.” ${message}`;
  if (/Assess the rhythm before/i.test(message)) return `Nobody has looked at the rhythm yet, so the team waits for you. ${message}`;
  if (/12-lead ECG|ECG before/i.test(message)) return `The nurse shakes her head. “We have not got a 12-lead yet.” ${message}`;
  if (/synchronized mode/i.test(message)) return `The defibrillator is still in its normal, unsynchronised mode, so the shock is not delivered. ${message}`;
  if (/Both antiarrhythmic doses/i.test(message)) return `The IV nurse shows you the empty ampoules. ${message}`;
  if (/antiarrhythmic/i.test(message)) return `The IV nurse holds the syringe ready and waits. ${message}`;
  if (/Rehearsal cannot end/i.test(message)) return `${w.name} is not safe to hand over yet. ${message}`;
  if (/^Already on /i.test(message)) return `The nurse looks at the oxygen, then at you. ${message}`;
  if (/Already bagging/i.test(message)) return `The colleague at the bag keeps squeezing at the same rate. ${message}`;
  if (/Noradrenaline is already/i.test(message)) return `The nurse checks the pump and the number has not changed. ${message}`;
  if (/cannot use a mask|already going in through the bag-mask/i.test(message)) return `The nurse stops with the mask in ${w.his} hand. ${message}`;
  if (/already active|repeated/i.test(message)) return `That is already being done. ${message}`;
  return `Your team pauses; that could not be done at this moment. ${message}`;
}

/** What the leader sees when they pause to look at the patient again. Vitals are read out only once the monitor is on. */
export type VitalsSnapshot = { heartRate?: number; systolicBp?: number; diastolicBp?: number; spo2?: number; mentalStatus?: string };
export function reassessStory(w: Who, arrest: boolean, vitals?: VitalsSnapshot | null, epinephrineGiven = true): string {
  if (arrest) return `You pause compressions for a few seconds and check. ${w.name} still has no pulse and the rhythm has not changed. You restart compressions.${epinephrineGiven ? "" : ` The nurse asks: “Has ${w.he} had any epinephrine yet?”`}`;
  const mind = !vitals?.mentalStatus ? "" : ` ${w.name} is ${vitals.mentalStatus === "alert" ? "awake and talking" : vitals.mentalStatus === "confused" ? "awake but confused" : vitals.mentalStatus === "altered" ? "drowsy, responding only to voice or pain" : "not responding"}.`;
  if (vitals && vitals.heartRate !== undefined && vitals.systolicBp !== undefined && vitals.diastolicBp !== undefined && vitals.spo2 !== undefined) return `You take a moment to look at ${w.name} again. The monitor now reads: heart rate ${Math.round(vitals.heartRate)}, blood pressure ${Math.round(vitals.systolicBp)}/${Math.round(vitals.diastolicBp)}, saturation ${Math.round(vitals.spo2)} percent.${mind}`;
  // Only some instruments are on: read out just those, never claim there is no monitor when a probe or cuff is already on.
  const parts: string[] = [];
  if (vitals?.heartRate !== undefined) parts.push(`heart rate ${Math.round(vitals.heartRate)}`);
  if (vitals?.systolicBp !== undefined && vitals.diastolicBp !== undefined) parts.push(`blood pressure ${Math.round(vitals.systolicBp)}/${Math.round(vitals.diastolicBp)}`);
  if (vitals?.spo2 !== undefined) parts.push(`saturation ${Math.round(vitals.spo2)} percent`);
  if (parts.length) return `You take a moment to look at ${w.name} again. What you have on ${w.him} now reads: ${parts.join(", ")}.${mind}`;
  return `You take a moment to look at ${w.name} again. Without the monitor on, you can only judge by how ${w.he} looks and feels.`;
}

/** After a shock that did not bring the pulse back: the next rhythm check comes after two minutes of CPR. */
export function postShockStory(w: Who): string {
  return `Two minutes of compressions go by. You pause for the rhythm check: ${w.name} still has no pulse, and the monitor shows the same rhythm.`;
}
