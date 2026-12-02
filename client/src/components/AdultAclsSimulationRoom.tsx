import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import {
  ADULT_ACLS_SCENARIOS,
  canEndAdultAclsSimulation,
  getAdultAclsNextAction,
  type AdultAclsCommand,
  type AdultAclsScenarioId,
  type AdultAclsState,
} from "@shared/adult-acls-simulation-world";
import { decideAdultAclsResume } from "@shared/adult-acls-session-policy";
import { AclsSystematicGuide } from "@/components/AclsSystematicGuide";
import { AclsFlagButton } from "@/components/AclsFlagButton";
import { AclsLiveMonitor } from "@/components/AclsLiveMonitor";
import { buildDebrief } from "@shared/acls-debrief";
import { buildTeamSkills } from "@shared/acls-team-skills";
import { getAdultAclsModeLabel, isAdultAclsModeCompatible } from "@shared/adult-acls-mode-contract";
import type { SimulationWorldRole } from "@shared/simulation-world";

type CompletionSummary = {
  phase: string;
  mode?: "guided" | "standard";
  countsTowardPhase2?: boolean;
  roscObserved: boolean;
  durationSeconds: number;
  criticalFailures: number;
  evidenceStatus: string;
  score?: number;
  scoreBreakdown?: { reasons?: string[] };
};

type Props = {
  enrollmentId: number;
  onComplete: () => void;
  onExit?: () => void;
  initialScenarioId?: AdultAclsScenarioId;
  initialMode?: "guided" | "standard";
  lockMode?: boolean;
};

const COMMANDS: readonly { label: string; command: AdultAclsCommand }[] = [
  { label: "Assess rhythm", command: { type: "assess", target: "rhythm" } },
  { label: "Assess pulse", command: { type: "assess", target: "pulse" } },
  { label: "Assess BP", command: { type: "assess", target: "blood_pressure" } },
  { label: "Assess breathing", command: { type: "assess", target: "breathing" } },
  { label: "Reassess", command: { type: "reassess" } },
  { label: "Start CPR", command: { type: "start_cpr" } },
  { label: "Give oxygen", command: { type: "give_oxygen" } },
  { label: "Assist ventilation", command: { type: "assist_ventilation" } },
  { label: "Support perfusion", command: { type: "support_perfusion" } },
  { label: "Defibrillate", command: { type: "defibrillate" } },
  { label: "Synchronized cardioversion", command: { type: "synchronized_cardioversion" } },
  { label: "Prepare synchronized cardioversion", command: { type: "prepare_synchronized_cardioversion" } },
  { label: "Pace", command: { type: "pace" } },
  { label: "Epinephrine", command: { type: "give_epinephrine" } },
  { label: "Antiarrhythmic", command: { type: "give_antiarrhythmic" } },
  { label: "Vagal manoeuvre", command: { type: "vagal_manoeuvre" } },
  { label: "Adenosine 6 mg", command: { type: "give_adenosine", dose: 6 } },
  { label: "Adenosine 12 mg", command: { type: "give_adenosine", dose: 12 } },
  { label: "Atropine", command: { type: "give_atropine" } },
  { label: "Obtain 12-lead ECG", command: { type: "obtain_ecg" } },
  { label: "Give aspirin", command: { type: "give_aspirin" } },
  { label: "Activate reperfusion", command: { type: "activate_reperfusion" } },
  { label: "Assess breath sounds", command: { type: "assess", target: "breath_sounds" } },
  { label: "Assess trachea", command: { type: "assess", target: "trachea" } },
  { label: "Assess neck veins", command: { type: "assess", target: "neck_veins" } },
  { label: "Assess bleeding/volume", command: { type: "assess", target: "bleeding" } },
  { label: "Ask airway/hypoxia history", command: { type: "assess", target: "airway_history" } },
  { label: "Treat hypovolaemia", command: { type: "treat_reversible_cause", cause: "hypovolaemia" } },
  { label: "Treat prolonged hypoxia", command: { type: "treat_reversible_cause", cause: "prolonged_hypoxia" } },
  { label: "Treat tension pneumothorax", command: { type: "treat_reversible_cause", cause: "tension_pneumothorax" } },
  { label: "Treat cardiac tamponade", command: { type: "treat_reversible_cause", cause: "cardiac_tamponade" } },
  { label: "Treat hyperkalaemia", command: { type: "treat_reversible_cause", cause: "hyperkalaemia" } },
  { label: "Treat hypothermia", command: { type: "treat_reversible_cause", cause: "hypothermia" } },
  { label: "Treat pulmonary embolism", command: { type: "treat_reversible_cause", cause: "pulmonary_embolism" } },
];

const COMMAND_GROUPS: readonly { title: string; hint: string; commands: readonly string[] }[] = [
  { title: "Recognise", hint: "Gather only the findings needed for the next safe decision.", commands: ["Assess rhythm", "Assess pulse", "Assess BP", "Assess breathing"] },
  { title: "Immediate support", hint: "Support oxygenation, ventilation, or circulation when indicated.", commands: ["Start CPR", "Give oxygen", "Assist ventilation", "Support perfusion"] },
  { title: "Rhythm intervention", hint: "Use the rhythm and perfusion state to choose the correct electrical pathway.", commands: ["Defibrillate", "Synchronized cardioversion", "Prepare synchronized cardioversion", "Pace"] },
  { title: "Medication and cause", hint: "Medication and reversible-cause treatment must match the current state.", commands: ["Epinephrine", "Antiarrhythmic", "Vagal manoeuvre", "Adenosine 6 mg", "Adenosine 12 mg", "Atropine", "Treat hypovolaemia", "Treat prolonged hypoxia", "Treat tension pneumothorax", "Treat cardiac tamponade", "Treat hyperkalaemia", "Treat hypothermia", "Treat pulmonary embolism"] },
  { title: "ACS escalation", hint: "Confirm the ischemic pathway, treat when appropriate, and escalate early.", commands: ["Obtain 12-lead ECG", "Give aspirin", "Activate reperfusion"] },
  { title: "Cause assessment", hint: "Gather targeted findings before selecting a reversible cause.", commands: ["Assess breath sounds", "Assess trachea", "Assess neck veins", "Assess bleeding/volume", "Ask airway/hypoxia history"] },
];

function urgencyFor(state: AdultAclsState) {
  if (state.patient.phase === "failed") return { tone: "border-rose-400 bg-rose-100 text-rose-950", title: "Patient death: formative debrief available", detail: "The scenario has failed. Save the rehearsal to review the decisive deterioration and retry." };
  if (state.patient.phase === "cardiac_arrest") return { tone: "border-rose-300 bg-rose-50 text-rose-950", title: "Cardiac arrest: start CPR now", detail: "Use the rhythm to decide shockable versus non-shockable treatment, then reassess." };
  if (state.patient.phase === "post_rosc") return { tone: "border-amber-300 bg-amber-50 text-amber-950", title: "Post-ROSC: protect the patient", detail: "Support oxygenation and ventilation, reassess perfusion, and watch for re-arrest." };
  if (state.patient.phase === "unstable" || state.patient.phase === "peri_arrest") return { tone: "border-amber-300 bg-amber-50 text-amber-950", title: "Unstable patient: act now", detail: "Assessment helps, but do not let additional checking delay the indicated intervention." };
  return { tone: "border-emerald-300 bg-emerald-50 text-emerald-950", title: "Patient currently stable", detail: "Choose the next appropriate action, then reassess before saving the rehearsal." };
}

function formatClinicalEnum(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function neutralEventDescription(event: { neutralText?: string; type: string }) {
  return event.neutralText ?? "The action and patient response were recorded.";
}

function directorFor(state: AdultAclsState) {
  if (state.patient.phase === "failed") return "The patient has died. Save this rehearsal for a formative debrief, then retry from the scenario start.";
  if (state.patient.phase === "cardiac_arrest") return "Compressions are ongoing. The team is waiting for a rhythm-directed next action and reassessment.";
  if (state.patient.phase === "post_rosc") return "ROSC has been observed. The team is watching closely for re-arrest while you protect oxygenation and perfusion.";
  if (state.patient.phase === "unstable" || state.patient.phase === "peri_arrest") return "The patient is unstable. Your team needs a timely treatment decision, not an endless checklist.";
  return "The patient is currently stable. Choose the next appropriate action, then reassess the response.";
}

export function AdultAclsSimulationRoom({ enrollmentId, onComplete, onExit, initialScenarioId, initialMode = "guided", lockMode = false }: Props) {
  const [scenarioId, setScenarioId] = useState<AdultAclsScenarioId>(initialScenarioId ?? "unstable-bradycardia");
  const [mode, setMode] = useState<"guided" | "standard">(initialMode);
  const [session, setSession] = useState<{ id: number; nonce: string } | null>(null);
  const [state, setState] = useState<AdultAclsState | null>(null);
  const [completion, setCompletion] = useState<CompletionSummary | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [exitRequested, setExitRequested] = useState(false);
  const sequence = useRef(0);
  const start = trpc.practiceLab.startAdultAclsSession.useMutation();
  const activeSession = trpc.practiceLab.getActiveAdultAclsSession.useQuery({ enrollmentId }, { staleTime: 10_000, refetchOnMount: "always" });
  const invalidate = trpc.practiceLab.invalidateAdultAclsSession.useMutation();
  const receive = trpc.practiceLab.receiveAdultAclsCommand.useMutation();
  const complete = trpc.practiceLab.completeAdultAclsSession.useMutation();
  const scenario = useMemo(() => ADULT_ACLS_SCENARIOS.find((item) => item.id === scenarioId)!, [scenarioId]);
  const urgency = state ? urgencyFor(state) : null;
  const modeMismatch = Boolean(session && state && !isAdultAclsModeCompatible(mode, state.mode));
  const effectiveMode = modeMismatch ? null : state?.mode ?? null;
  const nextAction = effectiveMode === "guided" ? getAdultAclsNextAction(state!) : null;
  const latestClinicalEvent = state ? [...state.events].reverse().find((event) => event.type !== "time_advanced") : null;
  const commandByLabel = useMemo(() => new Map(COMMANDS.map((item) => [item.label, item])), []);
  const commandByCommandLabel = useMemo(() => new Map(COMMANDS.map((item) => [item.label, item.command] as const)), []);

  useEffect(() => {
    // The Hub can mount this room while the handoff prop is settling. Synchronize
    // the explicit choice before the resume effect is allowed to inspect an
    // existing session; otherwise a default/stale scenario can win the race.
    if (session || completion || !initialScenarioId || initialScenarioId === scenarioId) return;
    setScenarioId(initialScenarioId);
    setLaunchError(null);
  }, [completion, initialScenarioId, scenarioId, session]);

  useEffect(() => {
    if (session || completion) return;
    if (initialScenarioId && scenarioId !== initialScenarioId) return;
    const resumed = activeSession.data;
    const decision = decideAdultAclsResume({
      isFetching: activeSession.isFetching,
      activeScenarioId: resumed?.scenarioId ?? null,
      selectedScenarioId: scenarioId,
    });
    if (decision === "wait" || !resumed) return;
    if (decision === "start_selected") {
      setLaunchError(`An unfinished ${ADULT_ACLS_SCENARIOS.find((item) => item.id === resumed.scenarioId)?.title ?? "Adult ACLS"} rehearsal was found. Choose Enter adult ACLS room to start the selected ${scenario.title} scenario; the stale session will be closed safely.`);
      return;
    }
    const resumedMode = resumed.authoritativeState.mode ?? "standard";
    if (lockMode && !isAdultAclsModeCompatible("standard", resumedMode)) {
      setLaunchError("This qualifying rehearsal could not be resumed safely because the server returned a non-Standard mode. No evidence was changed; start a fresh Standard assessment.");
      return;
    }
    setScenarioId(resumed.scenarioId as AdultAclsScenarioId);
    setSession({ id: resumed.sessionId, nonce: resumed.sessionNonce });
    // The server treats legacy sessions without a mode as Standard.
    setState({ ...resumed.authoritativeState, mode: resumedMode });
    setMode(resumedMode);
    sequence.current = resumed.nextSequence;
  }, [activeSession.data, activeSession.isFetching, completion, initialScenarioId, scenarioId, scenario.title, session]);

  const begin = async () => {
    setLaunchError(null);
    setActionError(null);
    setCompletion(null);
    setExitRequested(false);
    const selectedScenarioId = scenarioId;
    try {
      const requestedMode = lockMode ? "standard" : mode;
      const result = await start.mutateAsync({ enrollmentId, scenarioId: selectedScenarioId, role: "team_leader" as SimulationWorldRole, mode: requestedMode });
      const authoritativeState = result.authoritativeState as AdultAclsState;
      if (result.scenarioId !== selectedScenarioId || authoritativeState.scenarioId !== selectedScenarioId || result.scenarioId !== authoritativeState.scenarioId) {
        await invalidate.mutateAsync({ sessionId: result.sessionId, sessionNonce: result.sessionNonce }).catch(() => undefined);
        setLaunchError("The simulation could not start safely because the selected scenario did not match the authoritative session. No rehearsal evidence was created. Please retry.");
        return;
      }
      if (!isAdultAclsModeCompatible(requestedMode, result.mode) || !isAdultAclsModeCompatible(requestedMode, authoritativeState.mode)) {
        await invalidate.mutateAsync({ sessionId: result.sessionId, sessionNonce: result.sessionNonce }).catch(() => undefined);
        setLaunchError(`The server returned an unexpected ${getAdultAclsModeLabel(result.mode)} mode for this ${getAdultAclsModeLabel(requestedMode)} launch. No rehearsal evidence was created. Please retry.`);
        return;
      }
      setSession({ id: result.sessionId, nonce: result.sessionNonce });
      setState(authoritativeState);
      setMode(authoritativeState.mode);
      sequence.current = 0;
    } catch (error) {
      setLaunchError(error instanceof Error ? error.message : "The simulation could not start. Please retry.");
    }
  };

  const act = async (command: AdultAclsCommand) => {
    if (!session) return undefined;
    if (modeMismatch) {
      setActionError("The rehearsal mode could not be verified. No further action will be recorded; exit and start a fresh rehearsal.");
      return undefined;
    }
    setActionError(null);
    try {
      const result = await receive.mutateAsync({ sessionId: session.id, sessionNonce: session.nonce, sequence: sequence.current, commandJson: command });
      sequence.current += 1;
      const nextState = result.authoritativeState as AdultAclsState;
      setState(nextState);
      return nextState;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The server could not record that action. Check your connection and retry.");
      return undefined;
    }
  };

  const finish = async () => {
    if (!session) return;
    if (modeMismatch) {
      setActionError("The rehearsal mode could not be verified. This session cannot be saved as evidence; exit and start a fresh rehearsal.");
      return;
    }
    const nextState = await act({ type: "end_rehearsal" });
    if (!nextState || (nextState.patient.phase !== "ended" && nextState.patient.phase !== "failed")) return;
    try {
      const result = await complete.mutateAsync({ sessionId: session.id, sessionNonce: session.nonce });
      const evidence = result.evidence as CompletionSummary;
      setCompletion({
        phase: evidence.phase,
        roscObserved: evidence.roscObserved,
        durationSeconds: Math.round(evidence.durationSeconds),
        criticalFailures: evidence.criticalFailures,
        evidenceStatus: result.evidenceStatus,
        score: evidence.score,
        mode: evidence.mode,
        countsTowardPhase2: result.countsTowardPhase2,
        scoreBreakdown: evidence.scoreBreakdown,
      });
      setSession(null);
      onComplete();
      void activeSession.refetch();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The rehearsal reached a valid endpoint but could not be saved. Please retry while connected.");
    }
  };

  const abandon = async () => {
    if (session) await invalidate.mutateAsync({ sessionId: session.id, sessionNonce: session.nonce }).catch(() => undefined);
    setSession(null);
    setState(null);
    setExitRequested(false);
    setCompletion(null);
    void activeSession.refetch();
    onExit?.();
  };

  const actionButton = (label: string) => {
    const item = commandByLabel.get(label);
    if (!item) return null;
    return <Button key={label} variant="outline" size="sm" disabled={receive.isPending || complete.isPending} onClick={() => void act(item.command)}>{label}</Button>;
  };

  return <div className="space-y-4">
    {!session && <Card className="border-indigo-200 bg-indigo-50"><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Adult ACLS Simulation World</CardTitle><Badge variant="outline">Synthetic training simulation</Badge></div></CardHeader><CardContent className="space-y-3 text-sm text-indigo-950"><p>This is a deterministic adult resuscitation rehearsal. A server-recorded passing result may contribute to the governed Phase 2 pathway, but it does not represent a real patient, prove competence, issue an ACLS credential, or replace the Phase 3 practical assessment.</p>{!session && <div className="space-y-3"><div className="flex flex-wrap gap-2"><select aria-label="Adult ACLS scenario" className="rounded-md border border-indigo-300 bg-white px-3 py-2" value={scenarioId} onChange={(event) => { setLaunchError(null); setScenarioId(event.target.value as AdultAclsScenarioId); }}><option value="" disabled>Select scenario</option>{ADULT_ACLS_SCENARIOS.map((item, index) => <option key={item.id} value={item.id}>{mode === "standard" ? `Assessment case ${index + 1}` : item.title}</option>)}</select>{!lockMode && <select aria-label="Simulation mode" className="rounded-md border border-indigo-300 bg-white px-3 py-2" value={mode} onChange={(event) => setMode(event.target.value as "guided" | "standard")}><option value="guided">Guided practice</option><option value="standard">Standard assessment</option></select>}<Button onClick={() => void begin()} disabled={start.isPending || invalidate.isPending}>{completion ? "Repeat this scenario" : "Enter adult ACLS room"}</Button></div><div className="rounded-md border border-indigo-200 bg-white/70 p-3 text-xs"><strong>{mode === "guided" ? "Guided practice" : "Standard assessment"}:</strong> {mode === "guided" ? "The simulator surfaces one next-safe-action recommendation. This run is formative and cannot count toward Phase 2." : "You choose every action without recommendations. A saved run may count toward Phase 2 only after server-authoritative scoring and evidence review."}</div></div>}{launchError && <div role="alert" className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm font-medium text-rose-900">{launchError}</div>}</CardContent></Card>}
    {session && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"><Badge variant="outline">Synthetic training simulation</Badge><span>{effectiveMode === "guided" ? "Guided practice" : "Standard assessment"}</span></div>}

    {completion && !session && <Card className={completion.phase === "failed" ? "border-rose-300 bg-rose-50" : "border-emerald-300 bg-emerald-50"}><CardHeader><CardTitle className={`flex items-center gap-2 ${completion.phase === "failed" ? "text-rose-950" : "text-emerald-950"}`}><CheckCircle2 className="h-5 w-5" />Rehearsal saved for review</CardTitle></CardHeader><CardContent className={`space-y-3 text-sm ${completion.phase === "failed" ? "text-rose-950" : "text-emerald-950"}`}><p>{completion.countsTowardPhase2 ? "This records Standard-mode simulation performance for governed Phase 2 review. It does not issue an ACLS credential or replace the Phase 3 practical assessment." : "This Guided-mode run is formative only. It is saved for learning review and cannot count toward Phase 2, issue an ACLS credential, or replace the Phase 3 practical assessment."}</p><div className="grid gap-2 sm:grid-cols-5"><div><span className="block text-xs uppercase">Endpoint</span><strong>{completion.phase === "failed" ? "Patient death / formative failure" : completion.roscObserved ? "Post-ROSC" : "Stable"}</strong></div><div><span className="block text-xs uppercase">Score</span><strong>{completion.score ?? "—"}/100</strong></div><div><span className="block text-xs uppercase">Duration</span><strong>{completion.durationSeconds}s</strong></div><div><span className="block text-xs uppercase">Critical failures</span><strong>{completion.criticalFailures}</strong></div><div><span className="block text-xs uppercase">Mode</span><strong>{completion.mode === "standard" ? "Standard" : "Guided"}</strong></div><div><span className="block text-xs uppercase">Evidence</span><strong>{completion.evidenceStatus === "review_required" ? "Review required" : completion.evidenceStatus}</strong></div></div>{completion.scoreBreakdown?.reasons?.length ? <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold">What prevented a qualifying score</p><ul className="mt-1 list-disc pl-5">{completion.scoreBreakdown.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div> : null}{state && (() => { const d = buildDebrief({ state, breakdown: completion.scoreBreakdown as never, score: completion.score }); return <div className="space-y-3 rounded-lg border border-slate-300 bg-white p-3 text-slate-900" data-testid="acls-debrief"><p className="text-base font-semibold">{d.headline}</p><ul className="space-y-1">{d.checks.map((c) => <li key={c.id} className="flex gap-2"><span aria-hidden>{c.met ? "✅" : "❌"}</span><span><strong>{c.label}.</strong> <span className="text-slate-600">{c.detail}</span></span></li>)}</ul>{(d.timeToFirstAssessment !== null || d.timeToFirstTreatment !== null) && <p className="text-xs text-slate-600">{d.timeToFirstAssessment !== null && <>First assessment at {d.timeToFirstAssessment}s. </>}{d.timeToFirstTreatment !== null && <>First correct treatment at {d.timeToFirstTreatment}s.</>}</p>}<div data-testid="acls-team-skills"><p className="font-semibold">Team skills <span className="text-xs font-normal text-slate-500">(from your actions; not part of your score)</span></p><ul className="space-y-1">{buildTeamSkills(state).map((t) => <li key={t.id} className="text-sm"><span className={`mr-2 rounded px-1.5 py-0.5 text-xs font-semibold ${t.rating === "strong" ? "bg-emerald-100 text-emerald-800" : t.rating === "developing" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"}`}>{t.rating === "strong" ? "Strong" : t.rating === "developing" ? "Developing" : "Needs work"}</span><span className="font-medium">{t.label}.</span> {t.evidence}{t.rating !== "strong" && <span className="text-slate-600"> {t.tip}</span>}</li>)}</ul></div>{d.nextTime.length > 0 && <div><p className="font-semibold">Next time</p><ul className="list-disc pl-5">{d.nextTime.map((t) => <li key={t}>{t}</li>)}</ul></div>}<AclsFlagButton itemId={`scenario:${state.scenarioId}`} label="Flag an error in this case or its scoring" className="text-slate-500" /><details><summary className="cursor-pointer font-semibold">Replay: what happened, second by second</summary><ol className="mt-2 space-y-1 text-xs">{d.moments.map((m, i) => <li key={i} className={m.tone === "bad" ? "text-rose-700" : m.tone === "warn" ? "text-amber-700" : "text-emerald-700"}><span className="font-mono">{m.at}s</span> {m.text}</li>)}</ol></details></div>; })()}<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => void begin()}><RotateCcw className="mr-2 h-4 w-4" />Repeat scenario</Button><Button variant="secondary" onClick={() => onExit?.()}>Return to mission map</Button></div></CardContent></Card>}

    {!session && !completion && activeSession.data && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><strong>Rehearsal in progress:</strong> We found an active Adult ACLS session and will restore it automatically. Your recorded actions are still server-authoritative.</div>}

    {state && session && <div className="text-right"><AclsFlagButton itemId={`scenario:${state.scenarioId}`} label="Flag an error in this case" /></div>}
    {state && session && <AclsSystematicGuide state={state} mode={effectiveMode} busy={receive.isPending || complete.isPending} act={act} commands={commandByCommandLabel} monitor={<AclsLiveMonitor state={state} seed={String(session.id)} />} lastResult={<>{latestClinicalEvent && <div aria-live="polite" className={`rounded-lg border p-3 text-sm ${effectiveMode === "guided" && latestClinicalEvent.correct === false ? "border-rose-200 bg-rose-50 text-rose-950" : "border-cyan-200 bg-cyan-50 text-cyan-950"}`}><p className="font-semibold">{effectiveMode === "guided" && latestClinicalEvent.correct === false ? "Review this action" : "Latest patient response"}</p><p>{effectiveMode === "standard" ? neutralEventDescription(latestClinicalEvent) : latestClinicalEvent.description}</p>{effectiveMode === "guided" && latestClinicalEvent.consequence && <p className="mt-1 text-xs">{latestClinicalEvent.consequence}</p>}</div>}</>} arrest={<div className="space-y-3">{latestClinicalEvent && <div aria-live="polite" className={`rounded-lg border p-3 text-sm ${effectiveMode === "guided" && latestClinicalEvent.correct === false ? "border-rose-200 bg-rose-50 text-rose-950" : "border-cyan-200 bg-cyan-50 text-cyan-950"}`}><p className="font-semibold">{effectiveMode === "guided" && latestClinicalEvent.correct === false ? "Review this action" : "Latest patient response"}</p><p>{effectiveMode === "standard" ? neutralEventDescription(latestClinicalEvent) : latestClinicalEvent.description}</p>{effectiveMode === "guided" && latestClinicalEvent.consequence && <p className="mt-1 text-xs">{latestClinicalEvent.consequence}</p>}</div>}<div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
      <Card><CardHeader><CardTitle className="text-base">Observable patient findings</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-2 text-sm"><div>Rhythm<strong className="block">{formatClinicalEnum(state.patient.rhythm)}</strong></div><div>Pulse<strong className="block">{formatClinicalEnum(state.patient.pulse)}</strong></div><div>BP<strong className="block">{state.patient.systolicBp}/{state.patient.diastolicBp}</strong></div><div>SpO₂<strong className="block">{state.patient.spo2}%</strong></div><div>Breathing<strong className="block">{formatClinicalEnum(state.patient.breathing)}</strong></div><div>Mental status<strong className="block">{formatClinicalEnum(state.patient.mentalStatus)}</strong></div><div>Phase<strong className="block">{formatClinicalEnum(state.patient.phase)}</strong></div><div>Time<strong className="block">{state.elapsedSeconds}s</strong></div></CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Choose an action, then reassess</CardTitle></CardHeader><CardContent className="space-y-3"><div className="sticky top-2 z-20 -mx-3 border-b border-indigo-200 bg-white/95 px-3 pb-3 shadow-sm backdrop-blur sm:-mx-6 sm:px-6" aria-live="polite"><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700"><span><strong>Patient:</strong> {formatClinicalEnum(state.patient.phase)} · {formatClinicalEnum(state.patient.rhythm)}</span><span><strong>BP</strong> {state.patient.systolicBp}/{state.patient.diastolicBp} · <strong>SpO₂</strong> {state.patient.spo2}% · <strong>Time</strong> {state.elapsedSeconds}s</span></div>{nextAction && <div className="mt-2 flex flex-col gap-2 rounded-lg border-2 border-indigo-300 bg-indigo-50 p-3 text-indigo-950 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-wide text-indigo-700">Next safe action</p><p className="font-semibold">{nextAction.label}</p><p className="text-xs">{nextAction.reason}</p></div><Button className="shrink-0 bg-indigo-600 text-white hover:bg-indigo-700" onClick={() => void act(nextAction.command)} disabled={receive.isPending || complete.isPending}>{receive.isPending ? "Recording…" : `Do: ${nextAction.label}`}</Button></div>}</div>{effectiveMode === "guided" && <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950"><p className="font-semibold">Mission Director</p><p className="mt-1 text-xs">{directorFor(state)}</p></div>}{effectiveMode === "guided" && urgency && <div className={`rounded-lg border p-3 ${urgency.tone}`} role="status"><div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="font-semibold">{urgency.title}</p><p className="text-xs">{urgency.detail}</p></div></div></div>}{actionError && <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950"><XCircle className="mr-2 inline h-4 w-4" />{actionError}</div>}{latestClinicalEvent && <div aria-live="polite" className={`rounded-lg border p-3 text-sm ${effectiveMode === "guided" && latestClinicalEvent.correct === false ? "border-rose-200 bg-rose-50 text-rose-950" : "border-cyan-200 bg-cyan-50 text-cyan-950"}`}><p className="font-semibold">{effectiveMode === "guided" && latestClinicalEvent.correct === false ? "Review this action" : "Latest patient response"}</p><p>{effectiveMode === "standard" ? neutralEventDescription(latestClinicalEvent) : latestClinicalEvent.description}</p>{effectiveMode === "guided" && latestClinicalEvent.consequence && <p className="mt-1 text-xs">{latestClinicalEvent.consequence}</p>}</div>}{COMMAND_GROUPS.map((group) => <section key={group.title} aria-labelledby={`adult-acls-${group.title}`}><h3 id={`adult-acls-${group.title}`} className="text-xs font-bold uppercase tracking-wide text-slate-600">{group.title}</h3><p className="mb-2 text-xs text-slate-500">{group.hint}</p><div className="flex flex-wrap gap-2">{group.commands.map(actionButton)}</div></section>)}</CardContent></Card>
      </div></div>} />}
    {state && session && <div className="space-y-4"><div className="flex flex-wrap items-center gap-3 border-t pt-3"><Button className="bg-indigo-600 text-white hover:bg-indigo-700" onClick={() => void finish()} disabled={complete.isPending || receive.isPending || !canEndAdultAclsSimulation(state)}>End and save rehearsal</Button>{effectiveMode === "guided" && !canEndAdultAclsSimulation(state) && <span className="text-xs text-slate-600">Reach a stable or post-ROSC endpoint, then reassess before saving.</span>}{onExit && <Button variant="ghost" onClick={() => setExitRequested(true)} disabled={receive.isPending || complete.isPending}>Exit without saving</Button>}</div>{exitRequested && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="alert"><p className="font-semibold">Leave this rehearsal?</p><p className="mt-1">The active session will be marked abandoned. No simulation evidence will be created.</p><div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="destructive" onClick={() => void abandon()}>Exit and abandon</Button><Button size="sm" variant="outline" onClick={() => setExitRequested(false)}>Continue rehearsal</Button></div></div>}</div>}
    {state && session && <details className="rounded-lg border bg-white p-3"><summary className="cursor-pointer text-sm font-semibold">Event timeline (replay record)</summary><Card className="mt-3"><CardHeader><CardTitle>Server event timeline</CardTitle><p className="text-xs text-muted-foreground">This is the authoritative replay record. It is not a credential or competence decision.</p></CardHeader><CardContent className="max-h-64 space-y-2 overflow-y-auto text-sm" aria-label="Server event timeline">{state.events.slice(-12).map((event, index) => <div key={`${event.timestamp}-${index}`} className={effectiveMode === "guided" && event.correct === false ? "rounded border border-rose-200 bg-rose-50 p-2" : "rounded border bg-slate-50 p-2"}><span className="mr-2 text-xs text-slate-500">{event.timestamp}s</span>{effectiveMode === "standard" ? neutralEventDescription(event) : event.description}{effectiveMode === "guided" && event.consequence ? <span className="block text-xs text-slate-600">{event.consequence}</span> : null}</div>)}</CardContent></Card></details>}
  </div>;
}
