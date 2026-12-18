import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BLS_ACTION_GROUPS, BLS_ACTION_LABELS, BLS_SCENARIOS, reduceBlsSimulation, replayBlsRun, scoreBlsSimulation, waitInBlsSimulation,
  type BlsAction, type BlsScenarioId, type BlsState,
} from "@shared/bls-simulation-world";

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

export type BlsRun = { actions: (BlsAction | "wait")[]; score: ReturnType<typeof scoreBlsSimulation> };

export type BlsRoomProps = {
  scenarioId: BlsScenarioId;
  /** Actions already taken, when resuming an unfinished situation. */
  initialActions?: (BlsAction | "wait")[];
  /** Actions so far while unfinished; null once finished or empty. Lets the parent keep the learner's place. */
  onProgress?: (actions: (BlsAction | "wait")[] | null) => void;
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
export function BlsRoom({ scenarioId, initialActions, onProgress, onFinished, onReset, renderResult, onExit, exitLabel = "Back to BLS simulations", hideTopExit }: BlsRoomProps) {
  const def = BLS_SCENARIOS.find((s) => s.id === scenarioId)!;
  const [state, setState] = useState<BlsState>(() => replayBlsRun(scenarioId, initialActions ?? []));
  const [actions, setActions] = useState<(BlsAction | "wait")[]>(() => initialActions ?? []);
  const stage = def.stages.find((s) => s.id === state.stageId)!;
  const mainCount = def.stages.filter((s) => !(def.branchStages ?? []).includes(s.id)).length;
  const stepNo = Math.min(state.visited.length, mainCount);
  const score = useMemo(() => scoreBlsSimulation(state), [state]);
  const [openGroup, setOpenGroup] = useState<string | null>(BLS_ACTION_GROUPS[0].title);
  const latestRef = useRef<HTMLDivElement | null>(null);

  const act = (a: BlsAction | "wait") => {
    setOpenGroup(null);
    setTimeout(() => latestRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" }), 150);
    setActions((p) => [...p, a]);
    setState((s) => (a === "wait" ? waitInBlsSimulation(s) : reduceBlsSimulation(s, a)));
  };

  useEffect(() => { onProgress?.(state.finished || actions.length === 0 ? null : actions); }, [actions, state.finished]); // eslint-disable-line react-hooks/exhaustive-deps
  const finishedRef = useRef(false);
  useEffect(() => {
    if (!state.finished || finishedRef.current) return;
    finishedRef.current = true;
    onFinished?.({ actions, score });
  }, [state.finished]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => { finishedRef.current = false; onReset?.(); setState(replayBlsRun(scenarioId, [])); setActions([]); setOpenGroup(BLS_ACTION_GROUPS[0].title); };
  const run: BlsRun = { actions, score };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!hideTopExit && <Button variant="ghost" size="sm" className="min-h-11" onClick={onExit}>{exitLabel}</Button>}
        {onProgress && !state.finished && actions.length > 0 && <span className="text-xs text-slate-500">Your place is saved. You can leave and continue later.</span>}
      </div>
      <div>
        <h1 className="text-xl font-semibold">{def.title}</h1>
        <p className="text-sm text-slate-600">{def.subtitle}</p>
      </div>
      {!state.finished && (
        <div className="sticky top-0 z-10 space-y-2 rounded-md border bg-white/95 p-3 text-sm shadow-sm backdrop-blur">
          <div>
            <span className="font-semibold">Step {stepNo} of {mainCount}: {stage.title}.</span>{" "}
            <span className="text-slate-600">Choose what you would do now.</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Progress through the situation" aria-valuemin={0} aria-valuemax={mainCount} aria-valuenow={stepNo}>
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${Math.round((stepNo / mainCount) * 100)}%` }} />
          </div>
        </div>
      )}
      <div className="space-y-2" aria-live="polite">
        {state.events.length > 4 && <details className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600"><summary className="cursor-pointer font-medium">Earlier in the case ({state.events.length - 4})</summary><div className="mt-2 space-y-1">{state.events.slice(0, -4).map((e) => <p key={e.index} className="border-l-4 border-slate-200 px-2 py-1">{e.text}</p>)}</div></details>}
        {state.events.slice(-4).map((e, i, arr) => (
          <div key={e.index} ref={i === arr.length - 1 ? latestRef : undefined} className={`rounded-md border p-3 text-sm ${TONE[e.type] ?? TONE.story}`}>{e.text}</div>
        ))}
      </div>
      {!state.finished ? (
        <div className="space-y-3">
          {BLS_ACTION_GROUPS.map((g) => (
            <Card key={g.title}>
              <CardHeader className="min-h-11 cursor-pointer justify-center pb-2" role="button" tabIndex={0} aria-expanded={openGroup === g.title}
                onClick={() => setOpenGroup((o) => (o === g.title ? null : g.title))}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenGroup((o) => (o === g.title ? null : g.title)); } }}>
                <CardTitle className="text-base">{openGroup === g.title ? "▾" : "▸"} {g.title}</CardTitle>
              </CardHeader>
              {openGroup === g.title && <CardContent className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
                {g.actions.map((a) => (
                  <Button key={a} variant="outline" className="h-auto min-h-11 min-w-0 max-w-full justify-start whitespace-normal break-words py-2 text-left" onClick={() => act(a)}>{BLS_ACTION_LABELS[a]}</Button>
                ))}
              </CardContent>}
            </Card>
          ))}
          {/* Always within thumb reach, so waiting never means scrolling past every action. */}
          <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-white/95 p-2 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0">
            <Button variant="secondary" className="min-h-11 w-full sm:w-auto" onClick={() => act("wait")}>Wait and watch the patient</Button>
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
            <p className="text-xs text-slate-500">{def.guidelines[0]}</p>
            {renderResult?.(run)}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="min-h-11" onClick={onExit}>{exitLabel}</Button>
              <Button variant="outline" className="min-h-11" onClick={reset}>Try this one again</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
