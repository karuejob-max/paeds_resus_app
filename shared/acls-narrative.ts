/**
 * Story voice for the ACLS room. The learner is a team leader at a bedside, so everything is told as it
 * would be heard and seen, not as an exam item: no "correct" labels, no named diagnosis, no green answers.
 * Pure functions (no React) so the wording is testable.
 */
import type { AdultAclsMentalStatus, AdultAclsState } from "./adult-acls-simulation-world";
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
  causes: (w: Who) => `A few minutes have passed. The nurse asks: “What could have caused this for ${w.name}?”`,
} as const;

/** Assessment results as things seen or heard, not as table rows. */
export function assessStory(w: Who, target: string, state: AdultAclsState): string | null {
  const p = state.patient;
  const seen = (state.observations as Record<string, string | number | undefined>)[target];
  if (seen === undefined) return null;
  switch (target) {
    case "breathing": return breathingStory(w, p.breathing, p.respiratoryRate);
    case "pulse": return pulseStory(w, p.pulse);
    case "spo2": return `The probe reads oxygen saturation ${p.spo2} percent.`;
    case "heart_rate": return `The monitor shows a heart rate of ${p.heartRate}.`;
    case "blood_pressure": return `The nurse reads out the pressure: ${p.systolicBp} over ${p.diastolicBp}.`;
    case "rhythm": return typeof seen === "string" ? `On the screen: ${seen}.` : `On the screen you see ${p.rhythm.replaceAll("_", " ")}.`;
    case "mental_status": return `${w.name} is ${p.mentalStatus === "alert" ? "awake and talking" : p.mentalStatus === "confused" ? "awake but confused" : p.mentalStatus === "altered" ? "drowsy, responding only to voice or pain" : "completely unresponsive"}.`;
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

export function treatmentStory(w: Who, label: string, scenarioId = ""): string {
  const known: Record<string, string> = {
    "Start CPR": `You kneel and start compressions, counting out loud. A colleague takes the head and the bag.`,
    "Give oxygen": `A nurse puts the mask on ${w.name} and turns the oxygen up.`,
    "Assist ventilation": `The nurse squeezes the bag in time with your counting. ${w.His} chest rises.`,
    "Support perfusion": `You ask for fluids to run through the line and for ${w.name}'s legs to be raised.`,
    "Defibrillate": `“Charging. Everybody clear.” The shock is delivered and compressions restart at once.`,
    "Epinephrine": `The nurse draws up the epinephrine and gives it through the line, then flushes.`,
    "Antiarrhythmic": `The nurse draws up the antiarrhythmic and gives it through the line, then flushes.`,
    "Vagal manoeuvre": `You coach ${w.name} through a vagal manoeuvre.`,
    "Adenosine 6 mg": `The nurse gives 6 mg of adenosine as a fast push followed by a rapid flush.`,
    "Adenosine 12 mg": `The nurse gives 12 mg of adenosine as a fast push followed by a rapid flush.`,
    "Atropine": `The nurse gives the atropine through the line.`,
    "Pace": `The pacing pads go on and the machine starts pacing.`,
    "Obtain 12-lead ECG": `A 12-lead ECG is run and handed to you. ${ecgFinding(scenarioId)}`,
    "Give aspirin": `${w.name} is given the aspirin to chew.`,
    "Activate reperfusion": `You call the cath lab team and give them the story.`,
    "Prepare synchronized cardioversion": `The defibrillator is switched to synchronised mode and the pads are checked.`,
    "Synchronized cardioversion": `“Charging, everybody clear.” The synchronised shock is delivered.`,
  };
  if (known[label]) return known[label];
  if (/^Treat /.test(label)) return `You tell the team: “${label.replace(/^Treat /, "Let's treat ")}.” They get on with it.`;
  return `You ask for: ${label.toLowerCase()}.`;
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
  if (/already active|repeated/i.test(message)) return `That is already being done. ${message}`;
  return `Your team pauses; that could not be done at this moment. ${message}`;
}

/** What the leader sees when they pause to look at the patient again. Vitals are read out only once the monitor is on. */
export type VitalsSnapshot = { heartRate: number; systolicBp: number; diastolicBp: number; spo2: number };
export function reassessStory(w: Who, arrest: boolean, vitals?: VitalsSnapshot | null, epinephrineGiven = true): string {
  if (arrest) return `You pause compressions for a few seconds and check. ${w.name} still has no pulse and the rhythm has not changed. You restart compressions.${epinephrineGiven ? "" : ` The nurse asks: “Has ${w.he} had any epinephrine yet?”`}`;
  if (vitals) return `You take a moment to look at ${w.name} again. The monitor now reads: heart rate ${Math.round(vitals.heartRate)}, blood pressure ${Math.round(vitals.systolicBp)}/${Math.round(vitals.diastolicBp)}, saturation ${Math.round(vitals.spo2)} percent.`;
  return `You take a moment to look at ${w.name} again. Without the monitor on, you can only judge by how ${w.he} looks and feels.`;
}

/** After a shock that did not bring the pulse back: the next rhythm check comes after two minutes of CPR. */
export function postShockStory(w: Who): string {
  return `Two minutes of compressions go by. You pause for the rhythm check: ${w.name} still has no pulse, and the monitor shows the same rhythm.`;
}
