import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AclsSbarHandover, SbarScript } from "@/components/AclsSbarHandover";
import { ADULT_ACLS_CARE_ITEMS, ADULT_ACLS_CARDIOVERSION_ENERGIES, ADULT_ACLS_SHOCK_ENERGIES, adultAclsComatose, adultAclsPostRoscMissing, ADULT_ACLS_CARE_LABEL, type AdultAclsCareItem, type AdultAclsCommand, type AdultAclsRhythm, type AdultAclsState } from "@shared/adult-acls-simulation-world";
import { AirwayCapnoPanel, BagPicker, CirculationPicker, OxygenPicker, PacerPanel, Pill, Step } from "@/components/AclsCarePickers";
import type { AclsPatientProfile } from "@shared/acls-patient-profile";
import {
  AIRWAY_ACTIONS, APPROACH_LABEL, APPROACH_STEPS, ARREST_ACTIONS, ARREST_ASSESSMENTS, ARREST_LABEL, ARREST_STEPS, STEP_ASSESSMENTS,
  airwayFeedback, nextArrestStep, nextStep, visibleActions, visibleArrestActions,
  type AirwayAction, type ApproachAssess, type ApproachStep, type ArrestStep,
} from "@shared/acls-systematic-approach";
import {
  ASSESS_PHRASES, FIRST_ACTIONS, STORY_STEP_PROMPT, afterFirstChecks, airwayStory, assessStory, failureStory, firstActionLabel,
  advancedAirwayStory, airwayActionStory, bagStory, capnographyAttachedStory, coachCprStory, fixAirwayStory, fluidStory, helpStory, openingStory, oxygenStory, perfusionStory, postShockStory, pressorStory, reassessStory, responseCoach, rushedStory, sceneStory, stimulateStory, treatmentStory, whoFrom, type FirstAction,
} from "@shared/acls-narrative";
import { pendingVoice } from "@shared/acls-team-voices";
import { airwayOfferedFromCycle, arrestCycle, causeFocus, checkBeatStory, cprBeatStory, cycleRibbon, epinephrineTiming, isShockable, resumeStory } from "@shared/acls-code-cycle";

type Stage = "first" | ApproachStep | ArrestStep;
const ABCDE: readonly ApproachStep[] = ["airway", "breathing", "circulation", "disability", "cause"];

type Props = {
  state: AdultAclsState;
  mode: "guided" | "standard" | null;
  busy: boolean;
  act: (command: AdultAclsCommand) => Promise<AdultAclsState | undefined | unknown>;
  commands: ReadonlyMap<string, AdultAclsCommand>;
  /** The bedside monitor; it shows the rhythm, so it appears only once the learner has put it on. */
  monitor: ReactNode;
  profile: AclsPatientProfile | null;
  /** Stable per run; picks which team member speaks up. */
  seed?: string;
  /** Tells the debrief how the leader treated each team member who spoke up. */
  onVoice?: (id: string, outcome: "heard" | "declined") => void;
};

const Story = ({ children, innerRef, latest, older }: { children: ReactNode; innerRef?: React.Ref<HTMLParagraphElement>; latest?: boolean; older?: boolean }) => (
  <p ref={innerRef} data-latest={latest ? "true" : undefined} data-older={older ? "true" : undefined}
    className={`border-l-4 px-3 py-2 text-sm leading-relaxed ${latest ? "border-sky-600 bg-sky-50 font-semibold not-italic text-slate-900" : older ? "border-slate-200 bg-slate-50 italic text-slate-500" : "border-slate-300 bg-slate-50 italic text-slate-800"}`}>
    {latest && <span className="mr-2 rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold uppercase not-italic tracking-wide text-white">Latest</span>}
    {older && <span className="mr-2 text-[10px] font-semibold uppercase not-italic tracking-wide text-slate-500">Earlier reading, now updated</span>}
    {children}
  </p>
);
/** Which reading a team call-out is about, so a newer reading of the same thing replaces the older one in the learner's eye. */
function calloutKey(text: string): string | undefined {
  const t = text.toLowerCase();
  if (/sat|oxygen|spo/.test(t)) return "spo2";
  if (/pressure|bp\b/.test(t)) return "blood_pressure";
  if (/heart rate|pulse/.test(t)) return "heart_rate";
  return undefined;
}
/** Numbers a nurse reads out stand out, so the learner can find the value without rereading the whole story. */
function boldValues(text: string): ReactNode {
  return text.split(/(\d+(?:\/\d+|\.\d+)?(?:\s?(?:percent|%|mmHg|millimetres of mercury))?)/).map((t, i) => (i % 2 ? <strong key={i} className="font-bold">{t}</strong> : t));
}
const Choice = ({ children, onClick, disabled, done }: { children: ReactNode; onClick: () => void; disabled?: boolean; done?: boolean }) =>
  <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onClick} className={`h-auto min-w-0 max-w-full justify-start whitespace-normal break-words py-2 text-left ${done ? "text-slate-500" : ""}`}>{done ? "✓ " : ""}{children}</Button>;

export function AclsSystematicGuide({ state, mode, busy, act, commands, monitor, profile, seed = "0", onVoice }: Props) {
  const w = whoFrom(profile);
  const guided = mode === "guided";
  const obs = state.observations as Record<string, unknown>;
  const [resumed] = useState(() => state.events.some((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert"));
  const arrestNow = state.patient.phase === "cardiac_arrest";
  const afterRosc = state.patient.phase === "post_rosc" || state.patient.phase === "rosc";
  const [stage, setStage] = useState<Stage>(resumed ? (arrestNow ? "cpr" : "airway") : "first");
  const [furthest, setFurthest] = useState(0);
  const [stageStart, setStageStart] = useState(state.events.length);
  const [lines, setLines] = useState<{ text: string; key?: string }[]>([]);
  const [coach, setCoach] = useState<string | null>(null);
  const [sceneDone, setSceneDone] = useState(resumed);
  const [stimDone, setStimDone] = useState(resumed);
  const [helpDone, setHelpDone] = useState(resumed);
  const [heard, setHeard] = useState<string[]>([]);
  const [heartDeclined, setHeartDeclined] = useState(false);
  /** In an arrest the case runs in beats: compressions running, then a rhythm check, then hands back on the chest. */
  const [beat, setBeat] = useState<"cpr" | "check">("cpr");
  const cycle = arrestCycle(state.events);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const lastLineRef = useRef<HTMLParagraphElement | null>(null);
  const refusalRef = useRef<HTMLParagraphElement | null>(null);
  // Open at the top of the page, and start each new step at the top of the card.
  useEffect(() => { try { window.scrollTo({ top: 0 }); } catch { /* not available in tests */ } }, []);
  useEffect(() => { cardRef.current?.scrollIntoView?.({ block: "start" }); }, [stage]);
  // Whatever the learner just did, bring the reply into view once the page has settled (collapsing boxes change the height).
  const bump = useRef(0);
  const scrollToReply = () => { const n = ++bump.current; setTimeout(() => { if (n === bump.current) (lastLineRef.current ?? refusalRef.current)?.scrollIntoView?.({ behavior: "smooth", block: "center" }); }, 120); };
  const say = (text: string, key?: string) => { if (text.trim()) setLines((l) => [...l, { text, key }]); };
  // The team calls out every meaningful change in the patient (sats, pressure, responsiveness) in the same stream as every other reply.
  const callouts = useRef(state.events.length);
  useEffect(() => {
    const fresh = state.events.slice(callouts.current).filter((e) => e.type === "deterioration_alert").map((e) => e.description);
    callouts.current = state.events.length;
    if (fresh.length) setLines((l) => [...l, ...fresh.map((text) => ({ text, key: calloutKey(text) }))]);
  }, [state.events.length]);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(t);
  }, [busy]);
  const pendingReassess = useRef(false);
  const checkResponse = () => { pendingReassess.current = true; void act({ type: "reassess" }); };
  useEffect(() => {
    if (!pendingReassess.current) return;
    const last = [...state.events].reverse().find((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert");
    if (last?.type !== "reassessment") return;
    pendingReassess.current = false;
    setLines((l) => [...l, { text: reassessStory(w, state.patient.phase === "cardiac_arrest", obs.rhythm !== undefined ? { ...state.patient, mentalStatus: state.patient.mentalStatus } : { heartRate: obs.heart_rate !== undefined ? state.patient.heartRate : undefined, systolicBp: obs.blood_pressure !== undefined ? state.patient.systolicBp : undefined, diastolicBp: obs.blood_pressure !== undefined ? state.patient.diastolicBp : undefined, spo2: obs.spo2 !== undefined ? state.patient.spo2 : undefined, mentalStatus: obs.mental_status !== undefined ? state.patient.mentalStatus : undefined }, state.events.some((e) => e.code === "medication.epinephrine")) }]);
  }, [state.events.length]);
  const goStage = (to: Stage) => { setStage(to); setLines([]); setCoach(null); setStageStart(state.events.length); if (ABCDE.includes(to as ApproachStep)) setFurthest((f) => Math.max(f, APPROACH_STEPS.indexOf(to as ApproachStep))); };

  // The patient can deteriorate into arrest while the learner is working through the assessment.
  const inArrestStages = (ARREST_STEPS as readonly string[]).includes(stage);
  if (arrestNow && !inArrestStages && stage !== "first") goStage("cpr");
  // A pulse came back: the arrest steps no longer apply. Return to the ABCDE assessment for the post-ROSC patient.
  if (!arrestNow && inArrestStages && state.patient.pulse !== "absent") {
    goStage("airway");
    setBeat("cpr");
    setLines([{ text: `${w.name} gasps, and you feel a pulse return at ${w.his} neck. The room breathes out, but ${w.he} is far from safe. The next minutes decide whether ${w.he} stays alive: oxygen and ventilation, blood pressure, then look again. Check the rhythm and pulse afresh, because the earlier readings were taken during the arrest. You go back to ${w.his} airway.` }]);
  }

  const rhythmSeen = obs.rhythm !== undefined;
  const chestExamined = obs.breath_sounds !== undefined || obs.trachea !== undefined;
  const firstChecksDone = obs.breathing !== undefined && obs.pulse !== undefined;
  const lastEvent = [...state.events].reverse().find((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert");
  const newEvents = state.events.length - stageStart;
  const lastWasRefused = lastEvent?.type === "critical_failure" || lastEvent?.type === "not_done";
  const refusal = newEvents > 0 && lastWasRefused && lastEvent ? failureStory(w, lastEvent.description) : null;
  useEffect(() => { if (lines.length || refusal || coach) scrollToReply(); }, [lines.length, refusal, coach, state.events.length]);
  const coachLine = guided && newEvents > 0 && lastEvent && !lastWasRefused && lastEvent.type !== "assessment" && lastEvent.type !== "cause_assessment" ? lastEvent.description : null;

  const assess = async (a: ApproachAssess) => {
    const next = await act({ type: "assess", target: a.target }) as AdultAclsState | undefined;
    if (next) say(assessStory(w, a.target, next) ?? "", a.target);
    // Guided practice: say plainly what the number means and what the next rung is. Standard mode is left to the learner.
    if (next && guided && (a.target === "spo2" || a.target === "blood_pressure")) setCoach(responseCoach(next, a.target));
  };
  /** Oxygen, breaths and circulation support: the dose is part of the action, and the story says what was done. */
  const give = async (command: AdultAclsCommand, story: (before: AdultAclsState) => string) => {
    const before = state;
    const next = await act(command) as AdultAclsState | undefined;
    if (!next) return;
    const last = [...next.events].reverse().find((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert");
    if (last?.type === "critical_failure" || last?.type === "not_done") return;
    setCoach(null);
    say(story(before));
  };
  const giveOxygen = (c: AdultAclsCommand) => c.type === "give_oxygen" && void give(c, (b) => oxygenStory(w, c.device ?? "non_rebreather", c.flowLpm ?? 15, b.environment.oxygen));
  const reduceOxygen = () => void give({ type: "reduce_oxygen" }, () => `The nurse turns the oxygen down, and a minute later the numbers settle back inside the window.`);
  const pacerAct = async (c: AdultAclsCommand) => { const next = await act(c) as AdultAclsState | undefined; if (!next) return; const last = [...next.events].reverse().find((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert"); if (!last || last.type === "critical_failure" || last.type === "not_done") return; setCoach(null); say(last.description); };
  const giveBreaths = (c: AdultAclsCommand, arrest = false) => c.type === "assist_ventilation" && void give(c, (b) => bagStory(w, c.ratePerMin ?? 10, arrest, c.ratio, !!b.environment.airway));
  const giveCirculation = (c: AdultAclsCommand) => c.type === "support_perfusion" && void give(c, (b) => c.method === "vasopressor" ? pressorStory(w, c.doseMcgKgMin ?? 0.1, b.environment.perfusion?.noradrenalineMcgKgMin ?? 0) : fluidStory(w, c.volumeMl ?? 500));
  /** Advanced airway and capnography: each step is its own decision, and the trace is read and interpreted by the learner. */
  const giveCapno = async (c: AdultAclsCommand) => {
    if (c.type === "assess") return void assess({ label: "", target: "etco2" });
    if (c.type === "interpret_capnography") {
      const next = await act(c) as AdultAclsState | undefined;
      const last = next && [...next.events].reverse().find((e) => e.type !== "time_advanced");
      if (last) say(last.description, "interpret");
      return;
    }
    void give(c, () => c.type === "place_advanced_airway" ? advancedAirwayStory(c.airway ?? "ett") : c.type === "attach_capnography" ? capnographyAttachedStory() : c.type === "fix_airway" ? fixAirwayStory(c.action ?? "reposition") : c.type === "coach_cpr" ? coachCprStory() : "");
  };
  /** The team will not change a treatment until the leader has looked: assess first, then treat. */
  const askToLookFirst = (what: string) => say(`The nurse waits with the equipment in ${w.his} hands. “Before I change anything: ${what}”`);
  const [joules, setJoules] = useState<number>(200);
  const [cvJoules, setCvJoules] = useState<number>(100);
  const treat = async (label: string) => { let c = commands.get(label); if (!c) return; if (c.type === "defibrillate") c = { type: "defibrillate", joules }; if (c.type === "synchronized_cardioversion") c = { type: "synchronized_cardioversion", joules: cvJoules }; const next = await act(c) as AdultAclsState | undefined; if (!next) return; const last = [...next.events].reverse().find((e) => e.type !== "time_advanced"); if (last?.type === "critical_failure" || last?.type === "not_done") return; say(treatmentStory(w, label, state.scenarioId)); };

  const onFirst = async (a: FirstAction) => {
    setCoach(null);
    if (a === "scene") { setSceneDone(true); say(sceneStory()); return; }
    if (!sceneDone) { say(rushedStory()); return; }
    if (a === "stimulate") { setStimDone(true); say(stimulateStory(w, state.patient.mentalStatus)); return; }
    if (a === "help") { setHelpDone(true); say(helpStory()); return; }
    await assess({ label: "", target: a });
  };
  const firstDone = (a: FirstAction) => a === "scene" ? sceneDone : a === "stimulate" ? stimDone : a === "help" ? helpDone : obs[a] !== undefined;

  // A reading is only "done" until the patient has been treated: after that it is out of date, and the button says so.
  const lastIndex = (pred: (e: AdultAclsState["events"][number]) => boolean) => { for (let i = state.events.length - 1; i >= 0; i--) if (pred(state.events[i])) return i; return -1; };
  const QUIET = new Set(["time_advanced", "deterioration_alert", "assessment", "cause_assessment", "reassessment", "not_done", "critical_failure", "repeated_action"]);
  const lastTreated = lastIndex((e) => !QUIET.has(e.type));
  const VITALS = new Set(["spo2", "heart_rate", "blood_pressure", "breathing", "mental_status", "pulse", "rhythm"]);
  // One "check the response" reads every bedside vital together, so it counts as a fresh reading of each of them.
  const lastCheck = lastIndex((e) => e.type === "reassessment");
  const stale = (target: string) => VITALS.has(target) && obs[target] !== undefined && Math.max(lastIndex((e) => e.code === `assessment.${target}`), target === "rhythm" ? -1 : lastCheck) < Math.max(lastTreated, lastIndex((e) => e.type === "rosc"));
  // What is already checked folds away, so the screen shows only what is still open.
  const assessChoices = (items: readonly ApproachAssess[]) => {
    const isDone = (a: ApproachAssess) => obs[a.target] !== undefined && !stale(a.target);
    const open = items.filter((a) => !isDone(a));
    const done = items.filter(isDone);
    return <>
      {open.map((a) => <Choice key={a.target + a.label} disabled={busy} onClick={() => void assess(a)}>{`${ASSESS_PHRASES[a.target] ?? a.label}${stale(a.target) ? " again" : ""}`}</Choice>)}
      {done.length > 0 && <details className="w-full text-xs text-slate-500" data-testid="checked-already"><summary className="cursor-pointer">Already checked ({done.length})</summary><div className="mt-1 flex flex-wrap gap-2">{done.map((a) => <Choice key={a.target + a.label} disabled={busy} done onClick={() => void assess(a)}>{ASSESS_PHRASES[a.target] ?? a.label}</Choice>)}</div></details>}
    </>;
  };
  const causeDone = state.events.some((e) => e.type === "cause_treatment");
  const rhythmNow = state.patient.rhythm;
  const recovered = rhythmNow === "sinus_rhythm" || (rhythmNow === "sinus_bradycardia" && state.patient.phase !== "unstable");
  const noPacer = !state.environment.pacingAvailable;
  const treatChoices = (labels: readonly string[]) => labels.filter((l) => commands.has(l) && !(causeDone && l.startsWith("Treat ")) && l !== "Pace" && !(l === "Pace" && (noPacer || recovered)) && !((l === "Atropine" || l === "Epinephrine infusion" || l === "Dopamine infusion") && recovered && state.patient.phase !== "cardiac_arrest")).map((l) => <Choice key={l} disabled={busy} onClick={() => void treat(l)}>{l}</Choice>);

  const actionsInStage = state.events.slice(stageStart).filter((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert").length;
  const voiceStages: readonly Stage[] = ["breathing", "circulation", "cause", "causes"];
  const voiceStage: Stage = arrestNow && stage !== "first" ? (beat === "cpr" && cycle >= 2 ? "causes" : "cpr") : stage;
  const voice = !afterRosc && voiceStages.includes(voiceStage)
    ? pendingVoice({ scenarioId: state.scenarioId, seed, observed: new Set(Object.keys(obs)), handled: new Set(heard), actionsInStage, who: w })
    : null;
  const voiceBlock = voice ? <div className="space-y-2 rounded-md border border-slate-300 bg-white p-3">
    <p className="text-sm italic text-slate-800"><span className="font-semibold not-italic">{voice.speaker}</span> speaks up. {voice.text}</p>
    <div className="flex flex-wrap gap-2">
      <Choice disabled={busy} onClick={() => { setHeard((h) => [...h, voice.id]); onVoice?.(voice.id, "heard"); say("You turn to them: “Good point. Let's check.”"); void assess({ label: "", target: voice.target as ApproachAssess["target"] }); if (guided) setCoach("Listening to the quietest voice in the room is part of leading a team."); }}>“Good point, let's check that.”</Choice>
      <Choice disabled={busy} onClick={() => { setHeard((h) => [...h, voice.id]); onVoice?.(voice.id, "declined"); }}>“Not now, I'm busy.”</Choice>
    </div>
  </div> : null;

  // Every reply to what the learner just did lands in ONE place, in the order it happened, directly above the next question:
  // the story, the team's reason for refusing, the coach's note, and a teammate speaking up. Nothing arrives below the buttons.
  const KEEP = 4;
  const rhythmAskedAt = lastIndex((e) => e.code === "assessment.rhythm");
  // The rhythm is named once, and again only when it has changed: re-checking the same rhythm after each treatment is not a new question.
  const namedNow = state.events.some((e) => e.type === "rhythm_identified" && e.correct && e.codes.includes(`rhythm.${state.patient.rhythm}`));
  const askRhythm = rhythmAskedAt >= 0 && rhythmSeen && !namedNow && lastIndex((e) => e.type === "rhythm_identified") < rhythmAskedAt;
  const arrestOptions: [AdultAclsRhythm, string][] = [["sinus_rhythm", "Normal sinus rhythm"], ["ventricular_tachycardia", "Ventricular tachycardia"], ["polymorphic_vt", "Polymorphic VT (torsades de pointes)"], ["ventricular_fibrillation", "Ventricular fibrillation"], ["pulseless_electrical_activity", "Pulseless electrical activity (PEA)"], ["asystole", "Asystole"]];
  const pulseOptions: [AdultAclsRhythm, string][] = [["sinus_rhythm", "Normal sinus rhythm"], ["sinus_tachycardia", "Sinus tachycardia"], ["sinus_bradycardia", "Sinus bradycardia"], ["complete_heart_block", "Complete heart block"], ["supraventricular_tachycardia", "Supraventricular tachycardia"], ["atrial_fibrillation", "Atrial fibrillation"], ["atrial_flutter", "Atrial flutter"], ["ventricular_tachycardia", "Ventricular tachycardia"], ["polymorphic_vt", "Polymorphic VT (torsades de pointes)"]];
  const rhythmQuestion = askRhythm && <Step question="What rhythm is this?">
    {(arrestNow ? arrestOptions : pulseOptions).map(([r, label]) => <Pill key={r} disabled={busy} onClick={async () => { const next = await act({ type: "identify_rhythm", rhythm: r }) as AdultAclsState | undefined; const last = next && [...next.events].reverse().find((e) => e.type === "rhythm_identified"); if (last) say(last.description); }}>{label}</Pill>)}
  </Step>;
  const justChecked = state.events.length > stageStart && !refusal && state.patient.phase !== "cardiac_arrest" && lastEvent?.type === "reassessment" && state.events.slice(0, -1).some((e) => ["oxygen", "ventilation", "perfusion_support"].includes(e.type));
  const decisionStep = justChecked && <Step question={`What now for ${w.name}?`}>
    <Pill disabled={busy} onClick={() => goStage("breathing")}>Change the breathing support</Pill>
    <Pill disabled={busy} onClick={() => goStage("circulation")}>Change the circulation support</Pill>
    <Pill disabled={busy} onClick={() => goStage((stage !== "first" ? nextStep(stage as ApproachStep) ?? "disability" : "disability") as Stage)}>Happy with the response: move on</Pill>
  </Step>;
  const responses = <>
    {lines.length > KEEP && <details className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600" data-testid="earlier-lines"><summary className="cursor-pointer font-medium">Earlier in this step ({lines.length - KEEP})</summary><div className="mt-2 space-y-2">{lines.slice(0, lines.length - KEEP).map((l, i) => <p key={i} className="border-l-4 border-slate-200 px-2 py-1 italic">{l.text}</p>)}</div></details>}
    {lines.map((l, i) => { if (i < lines.length - KEEP) return null; const latest = i === lines.length - 1; const older = !!l.key && lines.slice(i + 1).some((x) => x.key === l.key); return <Story key={i} latest={latest} older={older} innerRef={latest ? lastLineRef : undefined}>{l.key ? boldValues(l.text) : l.text}</Story>; })}
    {refusal && <Story innerRef={refusalRef}>{refusal}</Story>}
    {rhythmQuestion}
    {!refusal && lastEvent && ["oxygen", "ventilation", "perfusion_support"].includes(lastEvent.type) && <div className="space-y-2" data-testid="check-response-nudge"><p className="text-xs text-slate-600">The numbers only change on the monitor when you look. One check reads everything together.</p><Choice disabled={busy} onClick={checkResponse}>{`Check how ${w.name} is responding`}</Choice></div>}
    {decisionStep}
    {coach && guided && <p className="text-xs text-slate-600"><span className="font-semibold">Coach:</span> {coach}</p>}
    {coachLine && <p className="text-xs text-slate-600"><span className="font-semibold">Coach:</span> {coachLine}</p>}
    {voiceBlock}
  </>;

  const [plan, setPlan] = useState<AdultAclsCareItem[]>([]);
  const planDone = state.events.some((e) => e.type === "critical_care_plan" && e.correct);
  const planTried = state.events.some((e) => e.type === "critical_care_plan");
  const sbarEvents = state.events.filter((e) => e.type === "sbar_handover");
  const sbarDone = sbarEvents.some((e) => e.correct) || sbarEvents.length >= 2;
  const careBlock = state.patient.phase === "post_rosc" && (stage === "disability" || stage === "cause") && adultAclsPostRoscMissing(state).length === 0 && !planDone
    ? <Step question={`${w.name} is ${adultAclsComatose(state) ? "not following commands" : "awake and following commands"}, and is moving to critical care. What goes in the plan? Tick everything that applies.`}>
        {ADULT_ACLS_CARE_ITEMS.map((i) => <Pill key={i} disabled={busy} current={plan.includes(i)} onClick={() => setPlan((p) => p.includes(i) ? p.filter((x) => x !== i) : [...p, i])}>{ADULT_ACLS_CARE_LABEL[i].charAt(0).toUpperCase() + ADULT_ACLS_CARE_LABEL[i].slice(1)}</Pill>)}
        <Pill disabled={busy || plan.length === 0} onClick={async () => { const next = await act({ type: "plan_critical_care", items: plan }) as AdultAclsState | undefined; const last = next && [...next.events].reverse().find((e) => e.type === "critical_care_plan"); if (last) { say(last.description); if (!last.correct) setPlan([]); } }}>{planTried ? "Hand over with this plan" : "Hand over to critical care"}</Pill>
      </Step>
    : null;
  // After ROSC the heart comes next: the 12-lead ECG, then the decision about emergency coronary angiography.
  const postRosc = state.patient.phase === "post_rosc" || state.patient.phase === "rosc";
  const ecgDone = state.events.some((e) => e.type === "ecg");
  const heartDecided = state.events.some((e) => e.type === "reperfusion") || heartDeclined;
  const heartBlock = postRosc && !planDone && (!ecgDone || !heartDecided)
    ? <Step question={!ecgDone ? `Now ${w.his} heart. What do you want to know?` : `What does the ECG mean for the next hour?`}>
        {!ecgDone && <Pill disabled={busy} onClick={async () => { const next = await act({ type: "obtain_ecg" }) as AdultAclsState | undefined; const last = next && [...next.events].reverse().find((e) => e.type === "ecg"); if (last) say(last.description); }}>Obtain a 12-lead ECG</Pill>}
        {ecgDone && <Pill disabled={busy} onClick={async () => { const next = await act({ type: "activate_reperfusion" }) as AdultAclsState | undefined; const last = next && [...next.events].reverse().find((e) => e.type === "reperfusion"); if (last) say(`You call the cath lab and give them the story: ${w.name} arrested, the pulse is back, and the 12-lead ECG shows ST elevation. They will prepare for emergency angiography.`); }}>Call the cath lab for emergency coronary angiography</Pill>}
        {ecgDone && <Pill disabled={busy} onClick={() => { setHeartDeclined(true); say("No emergency angiography for now. You will keep looking for the cause and repeat the ECG if anything changes."); }}>No emergency angiography now: keep looking for the cause</Pill>}
      </Step>
    : null;
  const body = (): ReactNode => {
    if (stage === "first") return <>
      <Story>{openingStory(w, profile?.age)}</Story>
      {responses}
      <p className="text-sm font-medium">What do you do?</p>
      <div className="flex flex-wrap gap-2">{FIRST_ACTIONS.map((a) => <Choice key={a} disabled={busy} done={firstDone(a)} onClick={() => void onFirst(a)}>{firstActionLabel(a, w)}</Choice>)}</div>
      {sceneDone && firstChecksDone && <><Story>{afterFirstChecks(w, state.patient.pulse)}</Story><Button type="button" variant="outline" onClick={() => goStage(state.patient.pulse === "absent" ? "cpr" : "airway")}>Continue</Button></>}
    </>;

    if (stage === "airway") {
      const tube = state.environment.airway;
      const tubeName = tube?.type === "supraglottic" ? "supraglottic airway" : "endotracheal tube";
      if (tube) return <>
        <Story>{`${w.name} still has the ${tubeName} you placed during the arrest. It is the airway: an oropharyngeal or nasopharyngeal airway on top of it is not needed. ${w.name} is ${state.patient.mentalStatus === "alert" ? "awake" : "not yet able to protect the airway"}, so the tube stays until ${w.he} can.`}</Story>
        {responses}
        <p className="text-sm font-medium">What do you do about the airway?</p>
        <div className="flex flex-wrap gap-2">
          <Choice onClick={() => { say(`You check the ${tubeName}: the depth mark at the teeth is unchanged, there is mist in the tube, and the chest rises together on both sides. The nurse ties it securely.`); setCoach("Good: with a tube in place, confirm it is in the right place (waveform capnography) and secure it. Nothing more is needed for the airway."); }}>Confirm the tube position and secure it</Choice>
          <Choice onClick={() => { say(`You decide the ${tubeName} stays in for now.`); setCoach(`Reasonable: ${w.name} needs the airway protected, and the tube is doing that.`); }}>Leave it as it is</Choice>
        </div>
        <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.airway ?? [])}</div>
      </>;
      return <>
      <Story>{airwayStory(w, state.patient.mentalStatus)}</Story>
      {responses}
      <p className="text-sm font-medium">{STORY_STEP_PROMPT.airway(w)}</p>
      <div className="flex flex-wrap gap-2">{AIRWAY_ACTIONS.map((a) => <Choice key={a.id} onClick={() => { say(airwayActionStory(w, a.id)); setCoach(airwayFeedback(state.patient.mentalStatus, a.id as AirwayAction).text); }}>{a.label}</Choice>)}</div>
      <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.airway ?? [])}</div>
    </>;
    }

    if (stage === "breathing") return <>
      {responses}
      <p className="text-sm font-medium">{STORY_STEP_PROMPT.breathing(w)}</p>
      <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.breathing ?? [])}</div>
      {(() => {
        const looked = obs.spo2 !== undefined || obs.breathing !== undefined;
        const gate = (go: (c: AdultAclsCommand) => void) => (c: AdultAclsCommand) => looked ? go(c) : askToLookFirst(`how is ${w.he} breathing, and what are ${w.his} sats?`);
        return <div className="space-y-2">
          <OxygenPicker state={state} busy={busy} onGive={gate(giveOxygen)} />
          {state.patient.phase === "post_rosc" && state.patient.spo2 > 98 && !!state.environment.oxygen && !state.environment.oxygen.titrated && <Pill disabled={busy} onClick={reduceOxygen}>Turn the oxygen down</Pill>}
          <BagPicker state={state} busy={busy} onGive={gate((c) => giveBreaths(c))} />
        </div>;
      })()}
      <div className="flex flex-wrap gap-2">{treatChoices(visibleActions("breathing", rhythmSeen, chestExamined).filter((l) => l !== "Give oxygen" && l !== "Assist ventilation"))}</div>
    </>;

    if (stage === "circulation") return <>
      {responses}
      <p className="text-sm font-medium">{STORY_STEP_PROMPT.circulation(w)}</p>
      <div className="flex flex-wrap gap-2">
        <Choice disabled={busy} onClick={() => { void act({ type: "assess", target: "pulse" }); say(perfusionStory(w, state.patient.pulse)); }}>Feel the hands and check the nail bed</Choice>
        {assessChoices(STEP_ASSESSMENTS.circulation ?? [])}
      </div>
      {rhythmSeen && monitor}
      <CirculationPicker state={state} busy={busy} onGive={(c) => (obs.blood_pressure !== undefined || obs.heart_rate !== undefined || obs.pulse !== undefined) ? giveCirculation(c) : askToLookFirst(`what is ${w.his} blood pressure?`)} />
      <details className="rounded-md border border-slate-200 p-2" data-testid="rhythm-treatments" open={rhythmSeen && namedNow && !afterRosc}>
        <summary className="cursor-pointer text-sm font-medium text-slate-800">Medicines, pacing and electrical treatment</summary>
        {rhythmSeen && !noPacer && (!recovered || !!state.environment.pacer) && visibleActions("circulation", rhythmSeen).includes("Pace") && <div className="mt-2"><PacerPanel state={state} busy={busy} onGive={(c) => void pacerAct(c)} /></div>}
        {state.environment.synchronized && !state.events.some((e) => e.type === "cardioversion") && <label className="mt-2 flex items-center gap-2 text-xs text-slate-600" data-testid="cardioversion-energy">Cardioversion energy<select aria-label="Cardioversion energy" className="rounded border border-slate-300 bg-white px-1 py-1 text-sm" value={cvJoules} onChange={(e) => setCvJoules(Number(e.target.value))}>{ADULT_ACLS_CARDIOVERSION_ENERGIES.map((j) => <option key={j} value={j}>{j} J</option>)}</select><span>Use the device's recommended energy. If you do not know it, use the maximum.</span></label>}
        <div className="mt-2 flex flex-wrap gap-2">{treatChoices(visibleActions("circulation", rhythmSeen).filter((l) => l !== "Support perfusion" && !(afterRosc && ["Obtain 12-lead ECG", "Give aspirin", "Activate reperfusion"].includes(l))))}</div>
      </details>
      {noPacer && <Story>There is no pacer or pacing pads on this ward. You will have to raise the heart rate another way.</Story>}
      {heartBlock}
    </>;

    if (stage === "disability") return <>
      {responses}
      <p className="text-sm font-medium">{STORY_STEP_PROMPT.disability(w)}</p>
      <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.disability ?? [])}</div>
      {heartBlock}
    </>;

    if (stage === "cause") return <>
      {responses}
      <Story>{STORY_STEP_PROMPT.cause(w)}</Story>
      <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.cause ?? [])}</div>
      <details className="rounded-md border border-slate-200 p-2" data-testid="cause-treatments">
        <summary className="cursor-pointer text-sm font-medium text-slate-800">Treat a cause</summary>
        <div className="mt-2 flex flex-wrap gap-2">{treatChoices(visibleActions("cause", rhythmSeen))}</div>
      </details>
    </>;

    // cardiac arrest: a running code, one beat at a time
    const goBeat = (to: "cpr" | "check") => { setBeat(to); setLines([]); setCoach(null); setStageStart(state.events.length); };
    const rhythmFresh = lastIndex((e) => e.code === "assessment.rhythm") > lastIndex((e) => e.type === "cpr_resumed");
    const shockedNow = lastIndex((e) => e.type === "defibrillation") > Math.max(lastIndex((e) => e.code === "assessment.rhythm"), lastIndex((e) => e.type === "cpr_resumed"));
    const resume = async () => {
      const next = await act({ type: "resume_cpr" }) as AdultAclsState | undefined;
      if (!next || next.patient.phase !== "cardiac_arrest") return;
      goBeat("cpr");
      setLines([{ text: resumeStory(w, shockedNow) }]);
    };
    const shockable = isShockable(state.patient.rhythm);
    const showAirway = cycle >= airwayOfferedFromCycle(shockable) || !!state.environment.airway;
    const focus = causeFocus(cycle);
    const causeItems = ARREST_ASSESSMENTS.causes;
    const focused = focus ? causeItems.filter((a) => focus.targets.includes(a.target as never)) : [];
    const others = focus ? causeItems.filter((a) => !focus.targets.includes(a.target as never)) : [];
    const ribbon = <p data-testid="cycle-ribbon" className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold tracking-wide text-white">{cycleRibbon(cycle, beat)}</p>;

    if (beat === "check") return <>
      {ribbon}
      <Story>{checkBeatStory(w, cycle)}</Story>
      {responses}
      {!shockedNow && <div className="flex flex-wrap gap-2">{assessChoices(ARREST_ASSESSMENTS.rhythm)}</div>}
      {rhythmFresh && monitor}
      {rhythmFresh && !shockedNow && <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-1 text-xs text-slate-600">Energy<select aria-label="Shock energy" data-testid="shock-energy" className="rounded border border-slate-300 bg-white px-1 py-1 text-sm" value={joules} onChange={(e) => setJoules(Number(e.target.value))}>{ADULT_ACLS_SHOCK_ENERGIES.map((j) => <option key={j} value={j}>{j} J</option>)}</select></label>{treatChoices(["Defibrillate"])}<Choice disabled={busy} onClick={checkResponse}>Check for a pulse</Choice></div>}
      {!rhythmFresh && <Story>The defibrillator is switched off until you have looked at the rhythm.</Story>}
      {rhythmFresh && <Button type="button" disabled={busy} onClick={() => void resume()}>{shockedNow ? "Resume CPR now" : "No shock: resume CPR"}</Button>}
    </>;

    return <>
      {ribbon}
      {responses}
      <Story>{cprBeatStory(w, cycle, state.environment.cprActive)}</Story>
      {!state.environment.cprActive && <div className="flex flex-wrap gap-2">{treatChoices(["Start CPR"])}</div>}
      {!state.environment.airway && <BagPicker state={state} busy={busy} label="Give breaths with a bag-mask and oxygen" onGive={(c) => giveBreaths(c, true)} />}
      {rhythmSeen && cycle >= 2 && <div className="space-y-2" data-testid="while-compressing-drugs"><p className="text-xs font-semibold text-slate-700">Drugs, while the chest keeps moving</p>{(() => { const t = epinephrineTiming(state.events, state.elapsedSeconds); const f = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`; if (t.state === "none") return null; return <p className={`text-xs ${t.state === "overdue" ? "font-semibold text-amber-800" : "text-slate-600"}`} data-testid="epi-timing">{t.state === "too_soon" ? `Epinephrine given at ${f(t.lastAt!)}. Next dose due from ${f(t.dueFrom!)}.` : t.state === "window" ? `Epinephrine given at ${f(t.lastAt!)}. The next dose is due now (every 3 to 5 minutes).` : `Epinephrine given at ${f(t.lastAt!)}. The next dose is overdue (due by ${f(t.dueBy!)}).`}</p>; })()}<div className="flex flex-wrap gap-2">{treatChoices(["Epinephrine", "Antiarrhythmic"])}</div></div>}
      {showAirway && !state.environment.airway && <Story>{STORY_STEP_PROMPT.capno(w, false)}</Story>}
      {showAirway && <details open={!!state.environment.airway} className="rounded-md border border-slate-300 p-2" data-testid="airway-during-arrest"><summary className="cursor-pointer text-sm font-semibold text-slate-800">{state.environment.airway ? "Airway and capnography" : "Secure the advanced airway"}</summary><div className="mt-2 space-y-2">
        {state.environment.airway && <Story>{STORY_STEP_PROMPT.capno(w, true)}</Story>}
        <AirwayCapnoPanel state={state} busy={busy} onGive={(c) => void giveCapno(c)} />
        {state.environment.airway && <BagPicker state={state} busy={busy} onGive={(c) => giveBreaths(c, true)} />}
        {!state.environment.airway && <p className="text-xs text-slate-600">You can carry on with 30 compressions to 2 breaths and skip the advanced airway for now. It is your call.</p>}
      </div></details>}
      {focus && <div className="space-y-2" data-testid="cause-focus"><p className="text-xs font-semibold text-slate-700">{focus.title}</p><Story>{focus.prompt(w)}</Story>
        <div className="flex flex-wrap gap-2">{assessChoices(focused)}</div>
        {others.length > 0 && <details className="text-xs text-slate-600"><summary className="cursor-pointer">Other findings</summary><div className="mt-2 flex flex-wrap gap-2">{assessChoices(others)}</div></details>}
        {state.events.some((e) => e.type === "cause_assessment") && <div className="flex flex-wrap gap-2">{treatChoices(ARREST_ACTIONS.causes)}</div>}
      </div>}
      <Button type="button" disabled={busy || !state.environment.cprActive} onClick={() => { goBeat("check"); }}>{cycle === 1 ? "Two minutes are up: pause for the rhythm check" : "Two minutes are up: pause for the next rhythm check"}</Button>
    </>;
  };

  const isArrest = (ARREST_STEPS as readonly string[]).includes(stage);
  const upNextA = isArrest ? nextArrestStep(stage as ArrestStep) : null;
  const upNextB = !isArrest && stage !== "first" ? nextStep(stage as ApproachStep) : null;
  const canBack = stage !== "first";

  return <Card ref={cardRef} className="border-slate-300">
    <CardContent className="space-y-4 pt-5 text-sm">
      {guided && stage !== "first" && !planDone && !arrestNow && <nav aria-label="Systematic approach" className="flex flex-wrap gap-1">
        {(isArrest ? ARREST_STEPS : ABCDE).map((s, i) => <button key={s} type="button" onClick={() => goStage(s)} aria-current={s === stage ? "step" : undefined} className={`rounded-full border px-2.5 py-1 text-xs ${s === stage ? "border-slate-700 bg-slate-700 text-white" : "border-slate-300 text-slate-700"}`} data-i={i}>{isArrest ? ARREST_LABEL[s as ArrestStep] : APPROACH_LABEL[s as ApproachStep]}</button>)}
      </nav>}
      {state.patient.phase === "post_rosc" && stage !== "first" && !planDone && <div role="note" data-testid="post-rosc-plan" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"><p className="font-semibold">Pulse is back: now post-ROSC care</p><p>Give oxygen, support ventilation, support blood pressure, then reassess. Targets after ROSC: oxygen saturation 90 to 98%, carbon dioxide 35 to 45 mmHg, and a mean arterial pressure of at least 65 (systolic at least 90). Re-check the rhythm and pulse: the earlier readings were from the arrest. Then look at the heart (12-lead ECG), check how awake {w.he} is, and plan critical care. When all of these are done and {w.name} is stable, you can hand over.</p></div>}
      {planDone ? (sbarDone
        ? <div className="space-y-3 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm" data-testid="handed-over"><p className="font-semibold">Handed over to critical care.</p><p>{w.name} is on the way with a complete plan. This is how that handover sounds in SBAR. Nothing more is needed for this case: finish it when you are ready.</p><SbarScript state={state} w={w} comatose={adultAclsComatose(state)} /></div>
        : <AclsSbarHandover state={state} w={w} comatose={adultAclsComatose(state)} busy={busy} act={act} attempts={sbarEvents.length} />)
      : <>{body()}{careBlock}</>}
      {busy && <p role="status" className="text-xs italic text-slate-500">The team is on it…</p>}
      {busy && slow && <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">This is taking longer than usual, probably your connection. Your case is saved. If nothing happens in a few seconds, refresh the page and you will return to the same patient.</p>}
      {stage !== "first" && !planDone && !arrestNow && <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {(upNextB || upNextA) && <Button type="button" variant="outline" onClick={() => goStage((upNextB ?? upNextA) as Stage)}>{guided ? `Next: ${upNextB ? APPROACH_LABEL[upNextB] : ARREST_LABEL[upNextA as ArrestStep]}` : "Move on"}</Button>}
        {canBack && stage !== "airway" && stage !== "cpr" && <Button type="button" variant="ghost" size="sm" onClick={() => goStage(isArrest ? "cpr" : "airway")}>{isArrest ? "Back to compressions" : "Back to the airway"}</Button>}
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={checkResponse}>Check how {w.name} is responding</Button>
      </div>}
    </CardContent>
  </Card>;
}
