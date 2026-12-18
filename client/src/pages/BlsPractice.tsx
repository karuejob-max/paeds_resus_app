import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { CheckCircle2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BLS_ACTION_GROUPS, BLS_ACTION_LABELS, BLS_SCENARIOS, reduceBlsSimulation, replayBlsRun, scoreBlsSimulation, waitInBlsSimulation,
  type BlsAction, type BlsScenarioId, type BlsState,
} from "@shared/bls-simulation-world";
import { blsResumeKey, isBlsSituationCleared, nextBlsSituation, parseBlsResume, serializeBlsResume, type BlsResume, type NextBlsSituation } from "@shared/bls-practice-navigation";
import { getPhase2Requirements } from "@shared/phase2-automation";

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

const titleOf = (id: string) => BLS_SCENARIOS.find((s) => s.id === id)?.title ?? id;

type RoomProps = {
  scenarioId: BlsScenarioId;
  enrollmentId: number | null;
  /** Actions already taken, when the learner is resuming an unfinished situation. */
  initialActions?: (BlsAction | "wait")[];
  /** The next situation that still counts towards Phase 2, or null when every group is cleared. */
  next: NextBlsSituation | null;
  allCleared: boolean;
  /** Called with the actions so far while the run is unfinished, and null once it is finished or empty, so the parent can keep the learner's place. */
  onProgress: (actions: (BlsAction | "wait")[] | null) => void;
  onNext: (scenarioId: BlsScenarioId) => void;
  onExit: () => void;
};

function Room({ scenarioId, enrollmentId, initialActions, next, allCleared, onProgress, onNext, onExit }: RoomProps) {
  const def = BLS_SCENARIOS.find((s) => s.id === scenarioId)!;
  const [state, setState] = useState<BlsState>(() => replayBlsRun(scenarioId, initialActions ?? []));
  const [actions, setActions] = useState<(BlsAction | "wait")[]>(() => initialActions ?? []);
  const [saved, setSaved] = useState(false);
  const utils = trpc.useUtils();
  // Wait for the refreshed progress before saying "saved", so the "next situation" offered below already knows this run counted.
  const submit = trpc.blsPractice.submitRun.useMutation({ onSuccess: async () => { await utils.blsPractice.myProgress.invalidate(); setSaved(true); } });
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

  // Save every finished run automatically: a forgotten "Save" button meant a pass that never counted.
  const savedRunRef = useRef(false);
  useEffect(() => { onProgress(state.finished || actions.length === 0 ? null : actions); }, [actions, state.finished]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = () => { if (enrollmentId) submit.mutate({ enrollmentId, scenarioId, actions }); };
  useEffect(() => {
    if (!state.finished || !enrollmentId || savedRunRef.current) return;
    savedRunRef.current = true;
    save();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.finished, enrollmentId]);

  const reset = () => { savedRunRef.current = false; submit.reset(); setState(replayBlsRun(scenarioId, [])); setActions([]); setSaved(false); };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onExit}>Back to BLS simulations</Button>
        {!state.finished && actions.length > 0 && <span className="text-xs text-slate-500">Your place is saved. You can leave and continue later.</span>}
      </div>
      <div>
        <h1 className="text-xl font-semibold">{def.title}</h1>
        <p className="text-sm text-slate-600">{def.subtitle}</p>
      </div>
      {!state.finished && (
        <div className="rounded-md border bg-white p-3 text-sm">
          <span className="font-semibold">Step {stepNo} of {mainCount}: {stage.title}.</span>{" "}
          <span className="text-slate-600">Choose what you would do now.</span>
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
              <CardHeader className="cursor-pointer pb-2" onClick={() => setOpenGroup((o) => (o === g.title ? null : g.title))}><CardTitle className="text-base">{openGroup === g.title ? "▾" : "▸"} {g.title}</CardTitle></CardHeader>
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
          <CardHeader className="pb-2">
            <CardTitle>{score.passed ? `Passed: ${score.score}%` : `Not passed yet: ${score.score}%`}</CardTitle>
            <p className="text-sm text-slate-600">{score.checkpointsDone} of {score.checkpointsTotal} required steps done. You need 70% or more with no harmful action.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {score.reasons.length ? score.reasons.map((r) => <li key={r}>{r}</li>) : <li>Every step was done in order with no slips.</li>}
            </ul>
            <p className="text-xs text-slate-500">{def.guidelines[0]}</p>
            <p className="text-sm" aria-live="polite">
              {!enrollmentId ? <span className="text-amber-800">Not saved: enrol in BLS for this to count.</span>
                : saved ? <span className="text-emerald-700">Saved to your BLS progress.</span>
                : submit.error ? <span className="text-red-700">Could not save: {submit.error.message} <button type="button" className="underline" onClick={save}>Try saving again</button></span>
                : <span className="text-slate-500">Saving…</span>}
            </p>
            {(saved || !enrollmentId) && (next
              ? <p className="rounded-md border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">Next: <span className="font-medium">{next.reason.replace("Counts toward Phase 2: ", "")}</span>, {titleOf(next.scenarioId)}.</p>
              : allCleared && <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">All groups cleared. Your BLS simulations are complete.</p>)}
            <div className="flex flex-wrap gap-2">
              {(saved || !enrollmentId) && (next
                ? <Button onClick={() => onNext(next.scenarioId)}>Next situation</Button>
                : allCleared && <Button asChild><Link href="/aha-book-session">Book hands-on session</Link></Button>)}
              <Button variant="outline" onClick={onExit}>Back to BLS simulations</Button>
              <Button variant="outline" onClick={reset}>Try this one again</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const BLS_REQUIREMENTS = getPhase2Requirements("bls");

type Active = { scenarioId: BlsScenarioId; actions: (BlsAction | "wait")[]; runKey: number };

function readResume(enrollmentId: number | null): BlsResume | null {
  try { return parseBlsResume(window.localStorage.getItem(blsResumeKey(enrollmentId))); } catch { return null; }
}
function writeResume(enrollmentId: number | null, value: BlsResume | null) {
  try {
    if (value) window.localStorage.setItem(blsResumeKey(enrollmentId), serializeBlsResume(value.scenarioId, value.actions));
    else window.localStorage.removeItem(blsResumeKey(enrollmentId));
  } catch { /* storage unavailable: the learner simply cannot resume */ }
}

export default function BlsPractice() {
  const [active, setActive] = useState<Active | null>(null);
  const [resumeVersion, setResumeVersion] = useState(0);
  const progress = trpc.blsPractice.myProgress.useQuery(undefined, { retry: false });
  const enrollmentId = progress.data?.enrollmentId ?? null;
  const phase2 = progress.data?.phase2;
  const best = progress.data?.best ?? {};

  const groups = BLS_REQUIREMENTS.map((req) => {
    const status = phase2?.requirements.find((r) => r.id === req.id);
    return { ...req, attempts: status?.attempts ?? 0, complete: status?.complete ?? false };
  });
  const done = groups.filter((g) => g.complete).length;
  const allCleared = Boolean(phase2?.phase2Ready);
  // Learners without progress data yet still get a sensible next step: the first situation in curriculum order.
  const nextFor = (after?: string | null) => nextBlsSituation(groups, best, after);

  const resume = useMemo(() => (typeof window === "undefined" ? null : readResume(enrollmentId)), [enrollmentId, resumeVersion, active]); // eslint-disable-line react-hooks/exhaustive-deps

  if (active) {
    return <Room key={`${active.scenarioId}-${active.runKey}`} scenarioId={active.scenarioId} enrollmentId={enrollmentId} initialActions={active.actions} next={nextFor(active.scenarioId)} allCleared={allCleared}
      onProgress={(a) => writeResume(enrollmentId, a ? { scenarioId: active.scenarioId, actions: a } : null)}
      onNext={(id) => setActive({ scenarioId: id, actions: [], runKey: active.runKey + 1 })}
      onExit={() => { setActive(null); setResumeVersion((v) => v + 1); }} />;
  }

  const start = (scenarioId: BlsScenarioId, actions: (BlsAction | "wait")[] = []) => setActive({ scenarioId, actions, runKey: Date.now() });
  const next = allCleared ? null : nextFor(resume?.scenarioId);

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <Link href="/aha-courses" className="text-sm text-indigo-700">Back to Life Support Hub</Link>
      <div>
        <h1 className="text-2xl font-semibold">BLS simulations</h1>
        <p className="mt-1 text-sm text-slate-600">Clear all {groups.length} groups to unlock your hands-on session. A situation counts when you score 70% or more with no harmful action. Retry as often as you like.</p>
      </div>
      {progress.data && !progress.data.enrollmentId && <p className="text-sm text-amber-800">Enrol in BLS to save your attempts. You can still practise.</p>}
      {resume && (
        <Card className="border-amber-300 bg-amber-50" data-testid="bls-resume">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Continue where you left off</p>
              <p className="font-medium text-amber-950">{titleOf(resume.scenarioId)}</p>
              <p className="text-xs text-amber-900">{resume.actions.length} {resume.actions.length === 1 ? "action" : "actions"} taken so far.</p>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => start(resume.scenarioId, resume.actions)}>Continue</Button>
              <Button variant="ghost" onClick={() => { writeResume(enrollmentId, null); setResumeVersion((v) => v + 1); }}>Discard</Button>
            </div>
          </CardContent>
        </Card>
      )}
      {allCleared ? (
        <Card className="border-emerald-300 bg-emerald-50">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="font-medium text-emerald-900">All groups cleared. BLS simulations are complete.</p>
            <Button asChild><Link href="/aha-book-session">Book hands-on session</Link></Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {phase2 && <p className="text-sm font-medium">{done} of {groups.length} groups cleared</p>}
          {next && (
            <Card className="border-indigo-200 bg-indigo-50" data-testid="bls-next">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">{resume ? "Then" : "Next for Phase 2"}</p>
                  <p className="font-medium text-indigo-950">{titleOf(next.scenarioId)}</p>
                  <p className="text-xs text-indigo-900">{next.reason}</p>
                </div>
                <Button variant={resume ? "outline" : "default"} onClick={() => start(next.scenarioId)}>Start now</Button>
              </CardContent>
            </Card>
          )}
        </>
      )}
      <div className="grid gap-3">
        {groups.map((g) => (
          <Card key={g.id} className={g.complete ? "border-emerald-200" : undefined}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-start justify-between gap-3 text-base">
                <span>{g.label}</span>
                {g.complete
                  ? <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" />Cleared</span>
                  : <span className="shrink-0 text-sm font-normal text-slate-500">{g.attempts} of {g.requiredAttempts} passed</span>}
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y">
              {BLS_SCENARIOS.filter((s) => g.scenarioIds?.includes(s.id)).map((s) => {
                const b = best[s.id];
                const cleared = isBlsSituationCleared(best, s.id);
                return (
                  <div key={s.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{s.title}</p>
                      <p className={`text-xs ${cleared ? "text-emerald-700" : "text-slate-500"}`}>
                        {!b ? "Not tried yet" : cleared ? `Cleared, best ${b.bestScore}%` : `Best ${b.bestScore}%, not cleared yet`}
                      </p>
                    </div>
                    <Button size="sm" variant={b ? "outline" : "default"} onClick={() => start(s.id)}>{b ? "Again" : "Start"}</Button>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
