import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { AdultAclsCommand, AdultAclsState } from "@shared/adult-acls-simulation-world";
import type { AclsPatientProfile } from "@shared/acls-patient-profile";
import {
  AIRWAY_ACTIONS, APPROACH_LABEL, APPROACH_STEPS, ARREST_ACTIONS, ARREST_ASSESSMENTS, ARREST_LABEL, ARREST_STEPS, STEP_ASSESSMENTS,
  airwayFeedback, nextArrestStep, nextStep, visibleActions, visibleArrestActions,
  type AirwayAction, type ApproachAssess, type ApproachStep, type ArrestStep,
} from "@shared/acls-systematic-approach";
import {
  ASSESS_PHRASES, FIRST_ACTIONS, STORY_STEP_PROMPT, afterFirstChecks, airwayStory, assessStory, failureStory, firstActionLabel,
  helpStory, openingStory, perfusionStory, postShockStory, reassessStory, rushedStory, sceneStory, stimulateStory, treatmentStory, whoFrom, type FirstAction,
} from "@shared/acls-narrative";
import { pendingVoice } from "@shared/acls-team-voices";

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

const Story = ({ children, innerRef }: { children: ReactNode; innerRef?: React.Ref<HTMLParagraphElement> }) => <p ref={innerRef} className="border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-sm italic leading-relaxed text-slate-800">{children}</p>;
const Choice = ({ children, onClick, disabled, done }: { children: ReactNode; onClick: () => void; disabled?: boolean; done?: boolean }) =>
  <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onClick} className={`h-auto whitespace-normal py-2 text-left ${done ? "text-slate-500" : ""}`}>{done ? "✓ " : ""}{children}</Button>;

export function AclsSystematicGuide({ state, mode, busy, act, commands, monitor, profile, seed = "0", onVoice }: Props) {
  const w = whoFrom(profile);
  const guided = mode === "guided";
  const obs = state.observations as Record<string, unknown>;
  const [resumed] = useState(() => state.events.some((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert"));
  const arrestNow = state.patient.phase === "cardiac_arrest";
  const [stage, setStage] = useState<Stage>(resumed ? (arrestNow ? "cpr" : "airway") : "first");
  const [furthest, setFurthest] = useState(0);
  const [stageStart, setStageStart] = useState(state.events.length);
  const [lines, setLines] = useState<string[]>([]);
  const [coach, setCoach] = useState<string | null>(null);
  const [sceneDone, setSceneDone] = useState(resumed);
  const [stimDone, setStimDone] = useState(resumed);
  const [helpDone, setHelpDone] = useState(resumed);
  const [heard, setHeard] = useState<string[]>([]);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const lastLineRef = useRef<HTMLParagraphElement | null>(null);
  // Open at the top of the page, and start each new step at the top of the card.
  useEffect(() => { try { window.scrollTo({ top: 0 }); } catch { /* not available in tests */ } }, []);
  useEffect(() => { cardRef.current?.scrollIntoView?.({ block: "start" }); }, [stage]);
  // A new line of story lands above the buttons the learner just pressed, so bring it into view.
  useEffect(() => { if (lines.length) lastLineRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" }); }, [lines.length]);
  const say = (text: string) => setLines((l) => [...l, text]);
  // The team calls out every meaningful change in the patient (sats, pressure, responsiveness) in the same stream as every other reply.
  const callouts = useRef(state.events.length);
  useEffect(() => {
    const fresh = state.events.slice(callouts.current).filter((e) => e.type === "deterioration_alert").map((e) => e.description);
    callouts.current = state.events.length;
    if (fresh.length) setLines((l) => [...l, ...fresh]);
  }, [state.events.length]);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(t);
  }, [busy]);
  const pendingReassess = useRef(false);
  useEffect(() => {
    if (!pendingReassess.current) return;
    const last = [...state.events].reverse().find((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert");
    if (last?.type !== "reassessment") return;
    pendingReassess.current = false;
    setLines((l) => [...l, reassessStory(w, state.patient.phase === "cardiac_arrest", obs.rhythm !== undefined ? state.patient : null, state.events.some((e) => e.code === "medication.epinephrine"))]);
  }, [state.events.length]);
  const goStage = (to: Stage) => { setStage(to); setLines([]); setCoach(null); setStageStart(state.events.length); if (ABCDE.includes(to as ApproachStep)) setFurthest((f) => Math.max(f, APPROACH_STEPS.indexOf(to as ApproachStep))); };

  // The patient can deteriorate into arrest while the learner is working through the assessment.
  const inArrestStages = (ARREST_STEPS as readonly string[]).includes(stage);
  if (arrestNow && !inArrestStages && stage !== "first") goStage("cpr");
  // A pulse came back: the arrest steps no longer apply. Return to the ABCDE assessment for the post-ROSC patient.
  if (!arrestNow && inArrestStages && state.patient.pulse !== "absent") {
    goStage("airway");
    setLines([`${w.name} gasps, and you feel a pulse return at ${w.his} neck. The room breathes out, but ${w.he} is far from safe. The next minutes decide whether ${w.he} stays alive: oxygen and ventilation, blood pressure, then look again. Check the rhythm and pulse afresh, because the earlier readings were taken during the arrest. You go back to ${w.his} airway.`]);
  }

  const rhythmSeen = obs.rhythm !== undefined;
  const chestExamined = obs.breath_sounds !== undefined || obs.trachea !== undefined;
  const firstChecksDone = obs.breathing !== undefined && obs.pulse !== undefined;
  const lastEvent = [...state.events].reverse().find((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert");
  const newEvents = state.events.length - stageStart;
  const lastWasRefused = lastEvent?.type === "critical_failure" || lastEvent?.type === "not_done";
  const refusal = newEvents > 0 && lastWasRefused && lastEvent ? failureStory(w, lastEvent.description) : null;
  const refusalRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => { if (refusal) refusalRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" }); }, [refusal, state.events.length]);
  const coachLine = guided && newEvents > 0 && lastEvent && !lastWasRefused && lastEvent.type !== "assessment" && lastEvent.type !== "cause_assessment" ? lastEvent.description : null;

  const assess = async (a: ApproachAssess) => {
    const next = await act({ type: "assess", target: a.target }) as AdultAclsState | undefined;
    if (next) say(assessStory(w, a.target, next) ?? "");
  };
  const treat = async (label: string) => { const c = commands.get(label); if (!c) return; const next = await act(c) as AdultAclsState | undefined; if (!next) return; const last = [...next.events].reverse().find((e) => e.type !== "time_advanced"); if (last?.type === "critical_failure" || last?.type === "not_done") return; say(treatmentStory(w, label, state.scenarioId)); if (label === "Defibrillate" && next.patient.phase === "cardiac_arrest") say(postShockStory(w)); };

  const onFirst = async (a: FirstAction) => {
    setCoach(null);
    if (a === "scene") { setSceneDone(true); say(sceneStory()); return; }
    if (!sceneDone) { say(rushedStory()); return; }
    if (a === "stimulate") { setStimDone(true); say(stimulateStory(w, state.patient.mentalStatus)); return; }
    if (a === "help") { setHelpDone(true); say(helpStory()); return; }
    await assess({ label: "", target: a });
  };
  const firstDone = (a: FirstAction) => a === "scene" ? sceneDone : a === "stimulate" ? stimDone : a === "help" ? helpDone : obs[a] !== undefined;

  const assessChoices = (items: readonly ApproachAssess[]) => items.map((a) => <Choice key={a.target + a.label} disabled={busy} done={obs[a.target] !== undefined} onClick={() => void assess(a)}>{ASSESS_PHRASES[a.target] ?? a.label}</Choice>);
  const treatChoices = (labels: readonly string[]) => labels.filter((l) => commands.has(l)).map((l) => <Choice key={l} disabled={busy} onClick={() => void treat(l)}>{l}</Choice>);

  const actionsInStage = state.events.slice(stageStart).filter((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert").length;
  const voiceStages: readonly Stage[] = ["breathing", "circulation", "cause", "causes"];
  const voice = voiceStages.includes(stage)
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
  const responses = <>
    {lines.map((t, i) => <Story key={i} innerRef={i === lines.length - 1 ? lastLineRef : undefined}>{t}</Story>)}
    {refusal && <Story innerRef={refusalRef}>{refusal}</Story>}
    {coach && guided && <p className="text-xs text-slate-600"><span className="font-semibold">Coach:</span> {coach}</p>}
    {coachLine && <p className="text-xs text-slate-600"><span className="font-semibold">Coach:</span> {coachLine}</p>}
    {voiceBlock}
  </>;

  const body = (): ReactNode => {
    if (stage === "first") return <>
      <Story>{openingStory(w, profile?.age)}</Story>
      {responses}
      <p className="text-sm font-medium">What do you do?</p>
      <div className="flex flex-wrap gap-2">{FIRST_ACTIONS.map((a) => <Choice key={a} disabled={busy} done={firstDone(a)} onClick={() => void onFirst(a)}>{firstActionLabel(a, w)}</Choice>)}</div>
      {sceneDone && firstChecksDone && <><Story>{afterFirstChecks(w, state.patient.pulse)}</Story><Button type="button" variant="outline" onClick={() => goStage(state.patient.pulse === "absent" ? "cpr" : "airway")}>Continue</Button></>}
    </>;

    if (stage === "airway") return <>
      <Story>{airwayStory(w, state.patient.mentalStatus)}</Story>
      {responses}
      <p className="text-sm font-medium">{STORY_STEP_PROMPT.airway(w)}</p>
      <div className="flex flex-wrap gap-2">{AIRWAY_ACTIONS.map((a) => <Choice key={a.id} onClick={() => { setLines((l) => [...l, `You ${a.id === "none" ? "leave the airway as it is" : a.label.toLowerCase()}.`]); setCoach(airwayFeedback(state.patient.mentalStatus, a.id as AirwayAction).text); }}>{a.label}</Choice>)}</div>
      <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.airway ?? [])}</div>
    </>;

    if (stage === "breathing") return <>
      {responses}
      <p className="text-sm font-medium">{STORY_STEP_PROMPT.breathing(w)}</p>
      <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.breathing ?? [])}</div>
      <div className="flex flex-wrap gap-2">{treatChoices(visibleActions("breathing", rhythmSeen, chestExamined))}</div>
    </>;

    if (stage === "circulation") return <>
      {responses}
      <p className="text-sm font-medium">{STORY_STEP_PROMPT.circulation(w)}</p>
      <div className="flex flex-wrap gap-2">
        <Choice disabled={busy} onClick={() => { void act({ type: "assess", target: "pulse" }); say(perfusionStory(w, state.patient.pulse)); }}>Feel the hands and check the nail bed</Choice>
        {assessChoices(STEP_ASSESSMENTS.circulation ?? [])}
      </div>
      {rhythmSeen && monitor}
      <div className="flex flex-wrap gap-2">{treatChoices(visibleActions("circulation", rhythmSeen))}</div>
    </>;

    if (stage === "disability") return <>
      {responses}
      <p className="text-sm font-medium">{STORY_STEP_PROMPT.disability(w)}</p>
      <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.disability ?? [])}</div>
    </>;

    if (stage === "cause") return <>
      {responses}
      <Story>{STORY_STEP_PROMPT.cause(w)}</Story>
      <div className="flex flex-wrap gap-2">{assessChoices(STEP_ASSESSMENTS.cause ?? [])}</div>
      <div className="flex flex-wrap gap-2">{treatChoices(visibleActions("cause", rhythmSeen))}</div>
    </>;

    // cardiac arrest stages
    const s = stage as ArrestStep;
    return <>
      {responses}
      <Story>{s === "cpr" ? STORY_STEP_PROMPT.cpr(w) : s === "rhythm" ? STORY_STEP_PROMPT.rhythm() : s === "treat" ? STORY_STEP_PROMPT.treat() : STORY_STEP_PROMPT.causes(w)}</Story>
      <div className="flex flex-wrap gap-2">{assessChoices(ARREST_ASSESSMENTS[s])}</div>
      {rhythmSeen && s !== "cpr" && monitor}
      <div className="flex flex-wrap gap-2">{treatChoices(visibleArrestActions(s, rhythmSeen))}</div>
      {s === "treat" && !rhythmSeen && <Story>Nobody has looked at the rhythm yet. The defibrillator is still switched off.</Story>}
    </>;
  };

  const isArrest = (ARREST_STEPS as readonly string[]).includes(stage);
  const upNextA = isArrest ? nextArrestStep(stage as ArrestStep) : null;
  const upNextB = !isArrest && stage !== "first" ? nextStep(stage as ApproachStep) : null;
  const canBack = stage !== "first";

  return <Card ref={cardRef} className="border-slate-300">
    <CardContent className="space-y-4 pt-5 text-sm">
      {guided && stage !== "first" && <nav aria-label="Systematic approach" className="flex flex-wrap gap-1">
        {(isArrest ? ARREST_STEPS : ABCDE).map((s, i) => <button key={s} type="button" onClick={() => goStage(s)} aria-current={s === stage ? "step" : undefined} className={`rounded-full border px-2.5 py-1 text-xs ${s === stage ? "border-slate-700 bg-slate-700 text-white" : "border-slate-300 text-slate-700"}`} data-i={i}>{isArrest ? ARREST_LABEL[s as ArrestStep] : APPROACH_LABEL[s as ApproachStep]}</button>)}
      </nav>}
      {state.patient.phase === "post_rosc" && stage !== "first" && <div role="note" data-testid="post-rosc-plan" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"><p className="font-semibold">Pulse is back: now post-ROSC care</p><p>Give oxygen, support ventilation, support blood pressure, then reassess. Re-check the rhythm and pulse: the earlier readings were from the arrest. When all of these are done and {w.name} is stable, you can finish.</p></div>}
      {body()}
      {busy && <p role="status" className="text-xs italic text-slate-500">The team is on it…</p>}
      {busy && slow && <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">This is taking longer than usual, probably your connection. Your case is saved. If nothing happens in a few seconds, refresh the page and you will return to the same patient.</p>}
      {stage !== "first" && <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {(upNextB || upNextA) && <Button type="button" variant="outline" onClick={() => goStage((upNextB ?? upNextA) as Stage)}>{guided ? `Next: ${upNextB ? APPROACH_LABEL[upNextB] : ARREST_LABEL[upNextA as ArrestStep]}` : "Move on"}</Button>}
        {canBack && stage !== "airway" && stage !== "cpr" && <Button type="button" variant="ghost" size="sm" onClick={() => goStage(isArrest ? "cpr" : "airway")}>{isArrest ? "Back to compressions" : "Back to the airway"}</Button>}
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { pendingReassess.current = true; void act({ type: "reassess" }); }}>Look at {w.name} again</Button>
      </div>}
    </CardContent>
  </Card>;
}
