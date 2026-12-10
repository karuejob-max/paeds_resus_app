import { useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { InviteColleagues } from "@/components/InviteColleagues";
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

  const [openGroup, setOpenGroup] = useState<string | null>(BLS_ACTION_GROUPS[0].title);
  const latestRef = useRef<HTMLDivElement | null>(null);
  const act = (a: BlsAction | "wait") => {
    setOpenGroup(null);
    setTimeout(() => latestRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" }), 150);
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
        <Badge variant="outline" className="mt-2">BLS Phase 2. Pass at 70% or more with no harmful action for it to count.</Badge>
      </div>
      {!state.finished && (
        <div className="rounded-md border bg-white p-3 text-sm">
          <span className="font-semibold">Step {stepNo} of {mainCount}: {stage.title}.</span>{" "}
          <span className="text-slate-600">Choose what you would do now. You will not be told which button to press.</span>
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
              <CardHeader className="cursor-pointer pb-2" onClick={() => setOpenGroup((o) => (o === g.title ? null : g.title))}><CardTitle className="text-base">{openGroup === g.title ? "▾" : "▸"} {g.title}</CardTitle><CardDescription>{g.hint}</CardDescription></CardHeader>
              {openGroup === g.title && <CardContent className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
                {g.actions.map((a) => (
                  <Button key={a} variant="outline" size="sm" className="h-auto min-w-0 max-w-full justify-start whitespace-normal break-words text-left" onClick={() => act(a)}>{BLS_ACTION_LABELS[a]}</Button>
                ))}
              </CardContent>}
            </Card>
          ))}
          <Button variant="secondary" onClick={() => act("wait")}>Wait and watch the patient</Button>
        </div>
      ) : (
        <Card>
          <CardHeader><CardTitle>Debrief: {score.score}%{score.passed ? " (passed)" : ""}</CardTitle>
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
            {score.passed && (
              <InviteColleagues
                title="Share this result"
                achievement={{ eyebrow: "BLS simulation cleared", headline: `I cleared "${def.title}" at ${score.score}%`, lines: ["Step-by-step BLS practice with an exact debrief.", `${score.checkpointsDone} of ${score.checkpointsTotal} required steps, no harmful actions.`], footer: "paedsresus.com" }}
              />
            )}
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
      <p className="text-sm text-slate-600">BLS Phase 2 simulations: adults, children and infants, choking, pregnancy, overdose and drowning. Clear every group below to unlock hands-on booking. You can retry as often as you like.</p>
      {progress.data && !progress.data.enrollmentId && <p className="text-sm text-amber-800">Enrol in BLS to save your attempts. You can still practise.</p>}
      {progress.data?.phase2 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Phase 2 progress: {progress.data.phase2.completedRequirements} of {progress.data.phase2.totalRequirements} groups cleared</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {progress.data.phase2.requirements.map((r) => (
              <div key={r.id} className="flex justify-between gap-3"><span>{r.label}</span><span className={r.complete ? "text-emerald-700" : "text-slate-500"}>{r.complete ? "Cleared" : `${r.attempts} of ${r.requiredAttempts}`}</span></div>
            ))}
            {progress.data.phase2.phase2Ready && <p className="pt-1 font-medium text-emerald-700">Phase 2 complete. You can book your hands-on session.</p>}
          </CardContent>
        </Card>
      )}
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
      <InviteColleagues />
    </div>
  );
}
