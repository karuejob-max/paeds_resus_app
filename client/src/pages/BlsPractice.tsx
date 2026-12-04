import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BLS_ACTION_GROUPS, BLS_ACTION_LABELS, BLS_SCENARIOS, createBlsSimulation, reduceBlsSimulation, scoreBlsSimulation, waitInBlsSimulation,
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

function Room({ scenarioId, enrollmentId, onExit }: { scenarioId: BlsScenarioId; enrollmentId: number | null; onExit: () => void }) {
  const def = BLS_SCENARIOS.find((s) => s.id === scenarioId)!;
  const [state, setState] = useState<BlsState>(() => createBlsSimulation(scenarioId));
  const [actions, setActions] = useState<(BlsAction | "wait")[]>([]);
  const [saved, setSaved] = useState(false);
  const utils = trpc.useUtils();
  const submit = trpc.blsPractice.submitRun.useMutation({ onSuccess: () => { setSaved(true); void utils.blsPractice.myProgress.invalidate(); } });
  const stage = def.stages.find((s) => s.id === state.stageId)!;
  const mainCount = def.stages.filter((s) => !(def.branchStages ?? []).includes(s.id)).length;
  const stepNo = Math.min(state.visited.length, mainCount);
  const score = useMemo(() => scoreBlsSimulation(state), [state]);

  const act = (a: BlsAction | "wait") => {
    setActions((p) => [...p, a]);
    setState((s) => (a === "wait" ? waitInBlsSimulation(s) : reduceBlsSimulation(s, a)));
  };
  const reset = () => { setState(createBlsSimulation(scenarioId)); setActions([]); setSaved(false); };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <Button variant="ghost" size="sm" onClick={onExit}>Back to situations</Button>
      <div>
        <h1 className="text-xl font-semibold">{def.title}</h1>
        <p className="text-sm text-slate-600">{def.subtitle}</p>
        <Badge variant="outline" className="mt-2">Practice only. Nothing here is a certificate or a Phase 2 sign-off.</Badge>
      </div>
      {!state.finished && (
        <div className="rounded-md border bg-white p-3 text-sm">
          <span className="font-semibold">Step {stepNo} of {mainCount}: {stage.title}.</span>{" "}
          <span className="text-slate-600">Choose what you would do now. You will not be told which button to press.</span>
        </div>
      )}
      <div className="space-y-2" aria-live="polite">
        {state.events.map((e) => (
          <div key={e.index} className={`rounded-md border p-3 text-sm ${TONE[e.type] ?? TONE.story}`}>{e.text}</div>
        ))}
      </div>
      {!state.finished ? (
        <div className="space-y-3">
          {BLS_ACTION_GROUPS.map((g) => (
            <Card key={g.title}>
              <CardHeader className="pb-2"><CardTitle className="text-base">{g.title}</CardTitle><CardDescription>{g.hint}</CardDescription></CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {g.actions.map((a) => (
                  <Button key={a} variant="outline" size="sm" className="h-auto whitespace-normal text-left" onClick={() => act(a)}>{BLS_ACTION_LABELS[a]}</Button>
                ))}
              </CardContent>
            </Card>
          ))}
          <Button variant="secondary" onClick={() => act("wait")}>Wait and watch the patient</Button>
        </div>
      ) : (
        <Card>
          <CardHeader><CardTitle>Debrief: {score.score}%{score.passed ? " (practice pass)" : ""}</CardTitle>
            <CardDescription>{score.checkpointsDone} of {score.checkpointsTotal} required steps done.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {score.reasons.length ? score.reasons.map((r) => <li key={r}>{r}</li>) : <li>Every step was done in order with no slips.</li>}
            </ul>
            <p className="text-xs text-slate-500">{def.guidelines[0]}</p>
            <div className="flex flex-wrap gap-2">
              {enrollmentId && !saved && (
                <Button disabled={submit.isPending} onClick={() => submit.mutate({ enrollmentId, scenarioId, actions })}>Save this attempt</Button>
              )}
              {saved && <Badge>Saved</Badge>}
              {submit.error && <span className="text-sm text-red-700">{submit.error.message}</span>}
              <Button variant="outline" onClick={reset}>Try again</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function BlsPractice() {
  const [active, setActive] = useState<BlsScenarioId | null>(null);
  const progress = trpc.blsPractice.myProgress.useQuery(undefined, { retry: false });
  if (active) return <Room scenarioId={active} enrollmentId={progress.data?.enrollmentId ?? null} onExit={() => setActive(null)} />;
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <Link href="/simulation-hub" className="text-sm text-indigo-700">Back to Simulation Hub</Link>
      <h1 className="text-2xl font-semibold">BLS practice situations</h1>
      <p className="text-sm text-slate-600">Rehearse the order of BLS in adults, children and infants, choking, pregnancy, overdose and drowning. Practice only: it does not count towards Phase 2 or a certificate yet.</p>
      {progress.data && !progress.data.enrollmentId && <p className="text-sm text-amber-800">Enrol in BLS to save your attempts. You can still practise.</p>}
      <div className="grid gap-3">
        {BLS_SCENARIOS.map((s) => {
          const b = progress.data?.best[s.id];
          return (
            <Card key={s.id}>
              <CardHeader className="pb-2"><CardTitle className="text-base">{s.title}</CardTitle><CardDescription>{s.subtitle}</CardDescription></CardHeader>
              <CardContent className="flex items-center justify-between">
                <span className="text-sm text-slate-600">{b ? `Best ${b.bestScore}% over ${b.attempts} attempt${b.attempts === 1 ? "" : "s"}` : "Not tried yet"}</span>
                <Button size="sm" onClick={() => setActive(s.id)}>{b ? "Practise again" : "Start"}</Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
