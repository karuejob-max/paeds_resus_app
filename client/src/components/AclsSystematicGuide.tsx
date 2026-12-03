import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AdultAclsCommand, AdultAclsState } from "@shared/adult-acls-simulation-world";
import {
  AIRWAY_ACTIONS, APPROACH_LABEL, APPROACH_STEPS, SCENE_FEEDBACK_OK, SCENE_FEEDBACK_WRONG, SCENE_OPTIONS, STEP_ASSESSMENTS,
  ARREST_ASSESSMENTS, ARREST_LABEL, ARREST_STEPS, nextArrestStep, visibleArrestActions, type ArrestStep,
  airwayFeedback, airwayFinding, blsDecision, helpFeedback, nextStep, perfusionFinding, stimulateFinding, visibleActions,
  type AirwayAction, type ApproachAssess, type ApproachStep,
} from "@shared/acls-systematic-approach";

const human = (v: string) => v.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** What the learner reads after asking for one assessment. The rhythm is only ever shown here, after they ask. */
export function findingText(state: AdultAclsState, target: ApproachAssess["target"]): string | null {
  const p = state.patient;
  const seen = (state.observations as Record<string, string | number | undefined>)[target];
  if (seen === undefined) return null;
  switch (target) {
    case "pulse": return p.pulse === "absent" ? "No central pulse felt." : p.pulse === "adequate" ? "Central pulse palpable and strong." : p.pulse === "reduced" ? "Central pulse palpable but weak." : "Central pulse barely palpable.";
    case "breathing": return p.breathing === "apnoeic" ? "Not breathing normally: no breaths or only gasps." : p.breathing === "hypoventilating" ? `Slow, shallow breathing, ${p.respiratoryRate}/min.` : `Breathing adequately, ${p.respiratoryRate}/min.`;
    case "spo2": return `SpO₂ ${p.spo2}%.`;
    case "heart_rate": return `Heart rate ${p.heartRate}/min.`;
    case "blood_pressure": return `Blood pressure ${p.systolicBp}/${p.diastolicBp} mmHg.`;
    case "rhythm": return typeof seen === "string" ? `Rhythm: ${seen}.` : `Rhythm: ${human(p.rhythm)}.`;
    case "mental_status": return `Level of consciousness: ${human(p.mentalStatus)}.`;
    default: return `${seen}.`;
  }
}

type Props = {
  state: AdultAclsState;
  mode: "guided" | "standard" | null;
  busy: boolean;
  act: (command: AdultAclsCommand) => Promise<unknown>;
  commands: ReadonlyMap<string, AdultAclsCommand>;
  /** The bedside monitor; it shows the rhythm, so it appears only once the learner attaches it. */
  monitor: ReactNode;
  lastResult: ReactNode;
};

export function AclsSystematicGuide({ state, mode, busy, act, commands, monitor, lastResult }: Props) {
  // Decided once, when the room opens: a run that already has clinical events was resumed. It must not flip to true
  // after the learner's first check in a fresh run.
  const [resumed] = useState(() => state.events.some((e) => e.type !== "time_advanced"));
  const [step, setStep] = useState<ApproachStep>(resumed ? "airway" : "scene");
  const [furthest, setFurthest] = useState<number>(resumed ? APPROACH_STEPS.indexOf("airway") : 0);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [stimulated, setStimulated] = useState(resumed);
  const [helpDone, setHelpDone] = useState(resumed);
  const [arrestConfirmed, setArrestConfirmed] = useState(false);
  const [arrestStep, setArrestStep] = useState<ArrestStep>("cpr");
  const obs = state.observations as Record<string, unknown>;
  const rhythmSeen = obs.rhythm !== undefined;

  // Arrest scenarios also begin at scene safety; the pulse check is what reveals the arrest.
  if (arrestConfirmed || (state.patient.phase === "cardiac_arrest" && (resumed || furthest > APPROACH_STEPS.indexOf("bls")))) {
    const rhythmChecked = obs.rhythm !== undefined;
    const arrestAssess = ARREST_ASSESSMENTS[arrestStep].map((a) => {
      const done = findingText(state, a.target);
      return <div key={a.target} className="space-y-1">
        <Button variant={done ? "secondary" : "outline"} size="sm" disabled={busy} onClick={() => void act({ type: "assess", target: a.target })}>{done ? <Check className="mr-1 h-4 w-4" /> : null}{a.label}</Button>
        {done && <p className="rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-900">{done}</p>}
      </div>;
    });
    const arrestActions = visibleArrestActions(arrestStep, rhythmChecked).map((label) => {
      const command = commands.get(label);
      return command ? <Button key={label} variant="outline" size="sm" disabled={busy} onClick={() => void act(command)}>{label}</Button> : null;
    });
    const upNext = nextArrestStep(arrestStep);
    return <Card className="border-rose-300">
      <CardHeader className="space-y-3 pb-2">
        <div role="status" className="rounded-lg border-2 border-rose-300 bg-rose-50 p-3 text-rose-950"><p className="text-xs font-bold uppercase tracking-wide">No pulse: cardiac arrest</p><p className="font-semibold">Start CPR now. Then work through the algorithm one step at a time.</p></div>
        <nav aria-label="Cardiac arrest steps" className="flex flex-wrap gap-1">{ARREST_STEPS.map((s) => <button key={s} type="button" onClick={() => setArrestStep(s)} aria-current={s === arrestStep ? "step" : undefined} className={`rounded-full border px-2.5 py-1 text-xs ${s === arrestStep ? "border-rose-600 bg-rose-600 text-white" : "border-rose-200 bg-rose-50 text-rose-900"}`}>{ARREST_LABEL[s]}</button>)}</nav>
        <CardTitle className="text-lg">{ARREST_LABEL[arrestStep]}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {arrestStep === "rhythm" && !rhythmChecked && <p className="font-medium">CPR continues while the monitor is attached. What rhythm do you see?</p>}
        {arrestStep === "treat" && !rhythmChecked && <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">Check the rhythm first. The shock and drug choices depend on it.</p>}
        {arrestStep === "causes" && <p className="font-medium">Look for a reversible cause, then treat it.</p>}
        <div className="flex flex-wrap gap-3">{arrestAssess}</div>
        {rhythmChecked && arrestStep !== "cpr" && monitor}
        {arrestActions.some(Boolean) && <div className="flex flex-wrap gap-2">{arrestActions}</div>}
        {lastResult}
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          {upNext && <Button onClick={() => setArrestStep(upNext)}>Next: {ARREST_LABEL[upNext]} →</Button>}
          <Button variant="outline" disabled={busy} onClick={() => void act({ type: "reassess" })}>Reassess the patient</Button>
        </div>
      </CardContent>
    </Card>;
  }

  const go = (to: ApproachStep) => { setStep(to); setNote(null); setFurthest((f) => Math.max(f, APPROACH_STEPS.indexOf(to))); };
  const advance = () => { const n = nextStep(step); if (n) go(n); };
  const mental = state.patient.mentalStatus;
  const idx = APPROACH_STEPS.indexOf(step);

  const assessButtons = (STEP_ASSESSMENTS[step] ?? []).map((a) => {
    const done = findingText(state, a.target);
    return <div key={a.target + a.label} className="space-y-1">
      <Button variant={done ? "secondary" : "outline"} size="sm" disabled={busy} onClick={() => void act({ type: "assess", target: a.target })}>{done ? <Check className="mr-1 h-4 w-4" /> : null}{a.label}</Button>
      {done && <p className="rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-900">{done}</p>}
    </div>;
  });
  const actionButtons = visibleActions(step, rhythmSeen).map((label) => {
    const command = commands.get(label);
    if (!command) return null;
    return <Button key={label} variant="outline" size="sm" disabled={busy} onClick={() => void act(command)}>{label}</Button>;
  });

  const bls = blsDecision(state.patient.pulse, obs.breathing !== undefined, obs.pulse !== undefined);

  return <Card className="border-indigo-200">
    <CardHeader className="space-y-3 pb-2">
      <nav aria-label="Systematic approach" className="flex flex-wrap gap-1">
        {APPROACH_STEPS.map((s, i) => <button key={s} type="button" disabled={i > furthest} onClick={() => go(s)} aria-current={s === step ? "step" : undefined} className={`rounded-full border px-2.5 py-1 text-xs ${s === step ? "border-indigo-600 bg-indigo-600 text-white" : i <= furthest ? "border-indigo-300 bg-indigo-50 text-indigo-900" : "border-slate-200 text-slate-400"}`}>{APPROACH_LABEL[s]}</button>)}
      </nav>
      <CardTitle className="text-lg">{APPROACH_LABEL[step]}</CardTitle>
    </CardHeader>
    <CardContent className="space-y-4 text-sm">
      {step === "scene" && <>
        <p className="font-medium">You arrive at the patient. What do you do first?</p>
        <div className="grid gap-2">{SCENE_OPTIONS.map((o) => <Button key={o.id} variant="outline" className="h-auto justify-start whitespace-normal py-3 text-left" onClick={() => { if (o.ok) { setNote({ ok: true, text: SCENE_FEEDBACK_OK }); } else setNote({ ok: false, text: SCENE_FEEDBACK_WRONG }); }}>{o.label}</Button>)}</div>
        {note?.ok && <Button onClick={() => go("responsive")}>Approach the patient →</Button>}
      </>}

      {step === "responsive" && <>
        <p className="font-medium">Tap the shoulders and shout: “Are you OK?”</p>
        <Button disabled={busy} onClick={() => setStimulated(true)}>Stimulate the patient</Button>
        {stimulated && <><p className="rounded-md bg-slate-100 px-3 py-2 font-medium text-slate-900">{stimulateFinding(mental)}</p><Button onClick={() => go("help")}>Next →</Button></>}
      </>}

      {step === "help" && <>
        <p className="font-medium">Does this patient need more hands?</p>
        <p className="text-slate-600">{stimulateFinding(mental)}</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => { setHelpDone(true); setNote(helpFeedback(mental, true)); }}>Shout for help · activate the team, bring the monitor/defibrillator</Button>
          <Button variant="outline" onClick={() => { const f = helpFeedback(mental, false); setNote(f); if (f.ok) setHelpDone(true); }}>Carry on alone for now</Button>
        </div>
        {helpDone && <Button onClick={() => go("bls")}>Next: breathing and pulse →</Button>}
      </>}

      {step === "bls" && <>
        <p className="font-medium">Look for breathing and feel for a central pulse together, for no more than 10 seconds.</p>
        <div className="flex flex-wrap gap-3">{assessButtons}</div>
        <p className="text-xs font-semibold text-slate-600">{obs.breathing !== undefined ? "✓" : "○"} Breathing checked · {obs.pulse !== undefined ? "✓" : "○"} Pulse checked{bls === "wait" ? " · do both to continue" : ""}</p>
        {bls === "arrest" && <Button className="bg-rose-600 text-white hover:bg-rose-700" onClick={() => setArrestConfirmed(true)}>No pulse: this is cardiac arrest → start the arrest algorithm</Button>}
        {bls === "pulse_present" && <div className="space-y-2"><p className="font-semibold text-emerald-900">Pulse present: not a cardiac arrest. Work through A, B, C, D, E.</p><Button onClick={() => go("airway")}>Next: Airway →</Button></div>}
      </>}

      {step === "airway" && <>
        <p className="rounded-md bg-slate-100 px-3 py-2 font-medium text-slate-900">{airwayFinding(mental)}</p>
        <p className="font-medium">What do you do for the airway?</p>
        <div className="flex flex-wrap gap-2">{AIRWAY_ACTIONS.map((a) => <Button key={a.id} variant="outline" size="sm" onClick={() => setNote(airwayFeedback(mental, a.id as AirwayAction))}>{a.label}</Button>)}</div>
        <div className="flex flex-wrap gap-3">{assessButtons}</div>
      </>}

      {step === "breathing" && <>
        <p className="font-medium">Assess breathing, then treat what you find.</p>
        <div className="flex flex-wrap gap-3">{assessButtons}</div>
        {actionButtons.some(Boolean) && <div><p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Breathing treatments</p><div className="flex flex-wrap gap-2">{actionButtons}</div></div>}
      </>}

      {step === "circulation" && <>
        <p className="font-medium">Assess circulation, then treat what you find.</p>
        <div className="space-y-1"><Button variant="outline" size="sm" disabled={busy} onClick={() => { void act({ type: "assess", target: "pulse" }); setNote({ ok: true, text: perfusionFinding(state.patient.pulse) }); }}>Perfusion: cap refill, skin, peripheral vs central pulses</Button>{note?.ok && <p className="rounded-md bg-slate-100 px-3 py-2 font-medium text-slate-900">{note.text}</p>}</div>
        <div className="flex flex-wrap gap-3">{assessButtons}</div>
        {rhythmSeen && monitor}
        {actionButtons.some(Boolean) && <div><p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">{rhythmSeen ? "Circulation treatments" : "Treatments (rhythm treatments appear once you attach the monitor)"}</p><div className="flex flex-wrap gap-2">{actionButtons}</div></div>}
      </>}

      {step === "disability" && <>
        <p className="font-medium">Assess disability.</p>
        <div className="flex flex-wrap gap-3">{assessButtons}</div>
      </>}

      {step === "cause" && <>
        <p className="font-medium">Look for a reversible cause (H&apos;s and T&apos;s), then treat it.</p>
        <div className="flex flex-wrap gap-3">{assessButtons}</div>
        <div><p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Cause treatments</p><div className="flex flex-wrap gap-2">{actionButtons}</div></div>
      </>}

      {note && step !== "scene" && step !== "circulation" && <p role="status" className={`rounded-md border px-3 py-2 ${note.ok ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-amber-300 bg-amber-50 text-amber-950"}`}>{note.text}</p>}
      {note && step === "scene" && <p role="status" className={`rounded-md border px-3 py-2 ${note.ok ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-amber-300 bg-amber-50 text-amber-950"}`}>{note.text}</p>}
      {lastResult}

      {idx >= APPROACH_STEPS.indexOf("airway") && <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {step !== "cause" && <Button onClick={advance}>Next: {APPROACH_LABEL[nextStep(step)!]} →</Button>}
        <Button variant="outline" disabled={busy} onClick={() => void act({ type: "reassess" })}>Reassess the patient</Button>
        <Badge variant="outline">One step at a time</Badge>
      </div>}
    </CardContent>
  </Card>;
}
