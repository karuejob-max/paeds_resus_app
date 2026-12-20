import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BASE_VARIANT, BLS_SCENARIOS, blsReadingChecks, blsVariantNote, createBlsSimulation, getBlsScenario, isBlsVariant, reduceBlsSimulation, replayBlsRun, scoreBlsSimulation, waitInBlsSimulation,
  type BlsAction, type BlsScenarioId, type BlsState,
} from "@shared/bls-simulation-world";
import { blsDecision, blsStepText, chooseBlsVariant } from "@shared/bls-decision";

const TONE: Record<string, string> = {
  story: "border-slate-200 bg-slate-50 text-slate-900",
  ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
  not_done: "border-amber-200 bg-amber-50 text-amber-900",
  poor: "border-orange-200 bg-orange-50 text-orange-900",
  critical: "border-red-300 bg-red-50 text-red-900",
  cue: "border-indigo-200 bg-indigo-50 text-indigo-900",
  worsened: "border-red-300 bg-red-50 text-red-900",
  done: "border-emerald-300 bg-emerald-100 text-emerald-900",
};
const FINDING_TONE: Record<string, string> = { alert: "text-red-800", ok: "text-emerald-800", info: "text-slate-800" };

export type BlsRun = { actions: (BlsAction | "wait")[]; /** Which patient this was. "base" is the original script. */ variant: string; score: ReturnType<typeof scoreBlsSimulation> };

export type BlsRoomProps = {
  scenarioId: BlsScenarioId;
  /** Actions already taken, when resuming an unfinished situation. */
  initialActions?: (BlsAction | "wait")[];
  /** The patient to play (a resumed run must keep its patient). Left out, a patient is chosen. */
  initialVariant?: string;
  /** The patient played last in this situation, so a new run is given a different one when there is a choice. */
  avoidVariant?: string;
  /** Actions so far while unfinished; null once finished or empty. Lets the parent keep the learner's place. */
  onProgress?: (actions: (BlsAction | "wait")[] | null, variant: string) => void;
  /** Called once when the situation ends (and again after a retry that ends). */
  onFinished?: (run: BlsRun) => void;
  onReset?: () => void;
  /** Rendered inside the result card, under the score: saving status, share, next step. */
  renderResult?: (run: BlsRun) => ReactNode;
  onExit: () => void;
  exitLabel?: string;
  /** Wording for "this is how far you are": the public challenge page hides the exit button. */
  hideTopExit?: boolean;
};

/**
 * One BLS situation, played in the browser with the shared deterministic engine. It saves nothing itself: the signed-in
 * practice page records the run through the server (which replays it), the public challenge page records nothing at all.
 */
export function BlsRoom({ scenarioId, initialActions, initialVariant, avoidVariant, onProgress, onFinished, onReset, renderResult, onExit, exitLabel = "Back to BLS simulations", hideTopExit }: BlsRoomProps) {
  const [variant, setVariant] = useState<string>(() => {
    if (initialVariant && isBlsVariant(scenarioId, initialVariant)) return initialVariant;
    if (initialActions?.length) return BASE_VARIANT;
    return chooseBlsVariant(scenarioId, avoidVariant);
  });
  const meta = BLS_SCENARIOS.find((s) => s.id === scenarioId)!;
  const def = useMemo(() => getBlsScenario(scenarioId, variant), [scenarioId, variant]);
  const [state, setState] = useState<BlsState>(() => replayBlsRun(scenarioId, initialActions ?? [], variant));
  const [actions, setActions] = useState<(BlsAction | "wait")[]>(() => initialActions ?? []);
  const stage = def.stages.find((s) => s.id === state.stageId)!;
  const mainCount = def.stages.filter((s) => !(def.branchStages ?? []).includes(s.id)).length;
  const stepNo = Math.min(state.visited.length, mainCount);
  const score = useMemo(() => scoreBlsSimulation(state), [state]);
  // A new shuffle every attempt, so a retry is not the same screen. The engine and the score never see this: only which plans are shown.
  const [seed, setSeed] = useState(() => Math.random().toString(36).slice(2));
  const decision = useMemo(() => blsDecision(def, state, seed), [def, state, seed]);
  const latestRef = useRef<HTMLDivElement | null>(null);
  // Findings shown by the last choice are marked new, so the learner knows where to look.
  const [roundStart, setRoundStart] = useState(() => state.events.length);

  const act = (todo: readonly (BlsAction | "wait")[]) => {
    setTimeout(() => latestRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" }), 150);
    setRoundStart(state.events.length);
    setActions((p) => [...p, ...todo]);
    setState((s) => todo.reduce((acc, a) => (a === "wait" ? waitInBlsSimulation(acc) : reduceBlsSimulation(acc, a)), s));
  };

  useEffect(() => { onProgress?.(state.finished || actions.length === 0 ? null : actions, variant); }, [actions, state.finished]); // eslint-disable-line react-hooks/exhaustive-deps
  const finishedRef = useRef(false);
  useEffect(() => {
    if (!state.finished || finishedRef.current) return;
    finishedRef.current = true;
    onFinished?.({ actions, variant, score });
  }, [state.finished]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    finishedRef.current = false;
    onReset?.();
    const next = chooseBlsVariant(scenarioId, variant);
    setVariant(next);
    const fresh = createBlsSimulation(scenarioId, next);
    setState(fresh);
    setActions([]);
    setRoundStart(fresh.events.length);
    setSeed(Math.random().toString(36).slice(2));
  };
  const run: BlsRun = { actions, variant, score };
  const reading = state.finished ? blsReadingChecks(state) : [];
  const note = state.finished ? blsVariantNote(scenarioId, variant) : "";

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!hideTopExit && <Button variant="ghost" size="sm" className="min-h-11" onClick={onExit}>{exitLabel}</Button>}
        {onProgress && !state.finished && actions.length > 0 && <span className="text-xs text-slate-500">Your place is saved. You can leave and continue later.</span>}
      </div>
      <div>
        <h1 className="text-xl font-semibold">{meta.title}</h1>
        <p className="text-sm text-slate-600">{meta.subtitle}</p>
      </div>
      {!state.finished && (
        <div className="sticky top-0 z-10 space-y-2 rounded-md border bg-white/95 p-3 text-sm shadow-sm backdrop-blur">
          <div>
            <span className="font-semibold">Step {stepNo} of {mainCount}: {stage.title}.</span>{" "}
            <span className="text-slate-600">Read the patient, then decide what you would do now.</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Progress through the situation" aria-valuemin={0} aria-valuemax={mainCount} aria-valuenow={stepNo}>
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${Math.round((stepNo / mainCount) * 100)}%` }} />
          </div>
        </div>
      )}
      <div className="space-y-2" aria-live="polite">
        {state.events.length > 4 && <details className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600"><summary className="cursor-pointer font-medium">Earlier in the case ({state.events.length - 4})</summary><div className="mt-2 space-y-1">{state.events.slice(0, -4).map((e) => <p key={e.index} className="border-l-4 border-slate-200 px-2 py-1">{e.text}</p>)}</div></details>}
        {state.events.slice(-6).map((e, i, arr) => (
          <div key={e.index} ref={i === arr.length - 1 ? latestRef : undefined} className={`rounded-md border p-3 text-sm ${TONE[e.type] ?? TONE.story}`}>{e.text}</div>
        ))}
      </div>
      {state.findings.length > 0 && (
        <Card data-testid="bls-patient" className="border-slate-300">
          <CardHeader className="pb-1"><CardTitle className="text-sm uppercase tracking-wide text-slate-600">What you have found</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid gap-2 sm:grid-cols-2">
              {state.findings.map((f) => {
                const isNew = !state.finished && f.at >= roundStart;
                return f.key === "aed" ? (
                  <div key={f.key} data-finding={f.key} className="rounded-md border border-slate-700 bg-slate-900 p-2 sm:col-span-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">AED screen{isNew && <span className="ml-2 rounded bg-sky-500 px-1.5 py-0.5 text-[10px] text-white">New</span>}</dt>
                    <dd className="font-mono text-base font-bold tracking-wide text-amber-300">{f.value}</dd>
                  </div>
                ) : (
                  <div key={f.key} data-finding={f.key} className="rounded-md border bg-white p-2">
                    <dt className="text-xs font-medium text-slate-500">{f.label}{isNew && <span className="ml-2 rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">New</span>}</dt>
                    <dd className={`text-sm font-semibold ${FINDING_TONE[f.tone ?? "info"]}`}>{f.value}</dd>
                  </div>
                );
              })}
            </dl>
          </CardContent>
        </Card>
      )}
      {!state.finished ? (
        <div className="space-y-3">
          <Card data-testid="bls-decision">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">What do you do next?</CardTitle>
              <p className="text-xs text-slate-600">Choose the plan you would carry out now. Its steps happen in the order shown. Some plans are wrong for this patient.</p>
            </CardHeader>
            <CardContent className="flex min-w-0 flex-col gap-2">
              {decision.options.map((o) => (
                <Button key={o.id} variant="outline" className="h-auto min-h-11 min-w-0 max-w-full justify-start whitespace-normal break-words py-2 text-left" onClick={() => act(o.actions)} data-testid="bls-plan">
                  <ol className="list-decimal space-y-0.5 pl-5">{o.actions.map((a, i) => <li key={`${a}-${i}`}>{blsStepText(def, a)}</li>)}</ol>
                </Button>
              ))}
            </CardContent>
          </Card>
          {/* Always within thumb reach, so waiting never means scrolling past every plan. */}
          <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-white/95 p-2 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0">
            <Button variant="secondary" className="min-h-11 w-full sm:w-auto" onClick={() => act(["wait"])}>Wait and watch the patient</Button>
          </div>
        </div>
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>{score.passed ? `Passed: ${score.score}%` : `Not passed yet: ${score.score}%`}</CardTitle>
            <p className="text-sm text-slate-600">{score.checkpointsDone} of {score.checkpointsTotal} required steps done. You need 70% or more with no harmful action.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {score.reasons.length ? score.reasons.map((r) => <li key={r}>{r}</li>) : <li>Every step was done in order with no slips.</li>}
            </ul>
            {reading.length > 0 && (
              <div className="rounded-md border border-slate-300 bg-white p-3 text-sm" data-testid="bls-reading">
                <p className="font-semibold">Reading the patient</p>
                <ul className="mt-1 space-y-1">
                  {reading.map((c) => (
                    <li key={c.label} className="flex gap-2"><span aria-hidden>{c.good ? "✅" : "❌"}</span><span><strong>{c.label}: {c.value.replace(/[.]$/, "")}.</strong> <span className="text-slate-600">{c.next}</span></span></li>
                  ))}
                </ul>
              </div>
            )}
            {note && <p className="rounded-md border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950" data-testid="bls-patient-note">{note}</p>}
            <details className="text-xs text-slate-600"><summary className="cursor-pointer font-medium">Replay: what happened, step by step</summary><ol className="mt-2 space-y-1">{state.events.map((e) => <li key={e.index} className={`border-l-4 px-2 py-1 ${TONE[e.type] ?? TONE.story}`}>{e.text}</li>)}</ol></details>
            <p className="text-xs text-slate-500">{def.guidelines[0]}</p>
            {renderResult?.(run)}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="min-h-11" onClick={onExit}>{exitLabel}</Button>
              <Button variant="outline" className="min-h-11" onClick={reset}>Try this one again</Button>
            </div>
            <p className="text-xs text-slate-500">The patient can be different each time, so read them again.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
