import { useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { CheckCircle2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BlsRoom, type BlsRun } from "@/components/BlsRoom";
import { ChallengeShare } from "@/components/ChallengeShare";
import { BLS_SCENARIOS, isBlsVariant, type BlsAction, type BlsScenarioId } from "@shared/bls-simulation-world";
import { blsResumeKey, isBlsSituationCleared, nextBlsSituation, parseBlsResume, serializeBlsResume, type BlsResume, type NextBlsSituation } from "@shared/bls-practice-navigation";
import { getPhase2Requirements } from "@shared/phase2-automation";

const titleOf = (id: string) => BLS_SCENARIOS.find((s) => s.id === id)?.title ?? id;

type CodeReadyInfo = { nextStep: string | null } | null | undefined;

type RoomProps = {
  scenarioId: BlsScenarioId;
  enrollmentId: number | null;
  initialActions?: (BlsAction | "wait")[];
  /** The patient a resumed run was given, or one named in the link. Left out, a patient is chosen. */
  initialVariant?: string;
  avoidVariant?: string;
  next: NextBlsSituation | null;
  allCleared: boolean;
  codeReady: CodeReadyInfo;
  onProgress: (actions: (BlsAction | "wait")[] | null, variant: string) => void;
  onNext: (scenarioId: BlsScenarioId) => void;
  /** Told which patient was just played, so the next run of this situation can be a different one. */
  onPlayed: (variant: string) => void;
  onExit: () => void;
};

/** Where a learner goes when every BLS group is cleared. Code Ready learners continue to ACLS; only AHA-direct learners book hands-on now. */
function FinishedAction({ codeReady }: { codeReady: CodeReadyInfo }) {
  return codeReady
    ? <Button asChild className="min-h-11"><Link href="/code-ready/home">Continue my Code Ready steps</Link></Button>
    : <Button asChild className="min-h-11"><Link href="/aha-book-session">Book hands-on session</Link></Button>;
}

function SavedRoom({ scenarioId, enrollmentId, initialActions, initialVariant, avoidVariant, next, allCleared, codeReady, onProgress, onNext, onPlayed, onExit }: RoomProps) {
  const [saved, setSaved] = useState(false);
  const [sharePath, setSharePath] = useState<string | null>(null);
  const [run, setRun] = useState<BlsRun | null>(null);
  const utils = trpc.useUtils();
  // Wait for the refreshed progress before saying "saved", so the "next situation" offered already knows this run counted.
  const submit = trpc.blsPractice.submitRun.useMutation({ onSuccess: async (data?: { challengePath?: string | null }) => { await utils.blsPractice.myProgress.invalidate(); setSharePath(data?.challengePath ?? null); setSaved(true); } });
  const save = (r: BlsRun) => { if (enrollmentId) submit.mutate({ enrollmentId, scenarioId, actions: r.actions, variant: r.variant }); };

  return (
    <BlsRoom
      scenarioId={scenarioId} initialActions={initialActions} initialVariant={initialVariant} avoidVariant={avoidVariant} onProgress={onProgress} onExit={onExit}
      onFinished={(r) => { setRun(r); onPlayed(r.variant); save(r); }}
      onReset={() => { submit.reset(); setSaved(false); setSharePath(null); setRun(null); }}
      renderResult={(r) => {
        const ready = saved || !enrollmentId;
        return (
          <>
            <p className="text-sm" aria-live="polite">
              {!enrollmentId ? <span className="text-amber-800">Not saved: enrol in BLS for this to count.</span>
                : saved ? <span className="text-emerald-700">Saved to your BLS progress.</span>
                : submit.error ? <span className="text-red-700">Could not save: {submit.error.message} <button type="button" className="underline" onClick={() => save(run ?? r)}>Try saving again</button></span>
                : <span className="text-slate-500">Saving…</span>}
            </p>
            {ready && (next
              ? <p className="rounded-md border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">Next: <span className="font-medium">{next.reason.replace("Counts toward Phase 2: ", "")}</span>, {titleOf(next.scenarioId)}.</p>
              : allCleared && <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">All groups cleared. Your BLS simulations are complete.{codeReady?.nextStep ? ` ${codeReady.nextStep}` : ""}</p>)}
            {saved && sharePath && r.score.passed && <ChallengeShare kind="bls" team={Boolean(codeReady)} path={sharePath} scenarioId={scenarioId} score={r.score.score} />}
            {ready && (next
              ? <Button className="min-h-11" onClick={() => onNext(next.scenarioId)}>Next situation</Button>
              : allCleared && <FinishedAction codeReady={codeReady} />)}
          </>
        );
      }}
    />
  );
}

const BLS_REQUIREMENTS = getPhase2Requirements("bls");

type Active = { scenarioId: BlsScenarioId; actions: (BlsAction | "wait")[]; variant?: string; runKey: number };

function readResume(enrollmentId: number | null): BlsResume | null {
  try { return parseBlsResume(window.localStorage.getItem(blsResumeKey(enrollmentId))); } catch { return null; }
}
function writeResume(enrollmentId: number | null, value: BlsResume | null) {
  try {
    if (value) window.localStorage.setItem(blsResumeKey(enrollmentId), serializeBlsResume(value.scenarioId, value.actions, value.variant));
    else window.localStorage.removeItem(blsResumeKey(enrollmentId));
  } catch { /* storage unavailable: the learner simply cannot resume */ }
}

export default function BlsPractice() {
  // /bls-practice?situation=adult-choking opens that situation directly (links from the Hub, a colleague or a Code Ready step).
  // Adding &variant=no-shock opens that particular patient, so a reviewer can play every one of them.
  const [active, setActive] = useState<Active | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("situation");
    const variant = params.get("variant");
    return BLS_SCENARIOS.some((x) => x.id === id) ? { scenarioId: id as BlsScenarioId, actions: [], variant: variant && isBlsVariant(id as BlsScenarioId, variant) ? variant : undefined, runKey: 1 } : null;
  });
  const [resumeVersion, setResumeVersion] = useState(0);
  // Which patient each situation last had in this visit, so starting it again gives a different one.
  const lastPatient = useRef<Record<string, string>>({});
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
    return <SavedRoom key={`${active.scenarioId}-${active.runKey}`} scenarioId={active.scenarioId} enrollmentId={enrollmentId} initialActions={active.actions} initialVariant={active.variant} avoidVariant={lastPatient.current[active.scenarioId]} onPlayed={(v) => { lastPatient.current[active.scenarioId] = v; }} next={nextFor(active.scenarioId)} allCleared={allCleared} codeReady={progress.data?.codeReady}
      onProgress={(a, variant) => writeResume(enrollmentId, a ? { scenarioId: active.scenarioId, actions: a, variant } : null)}
      onNext={(id) => setActive({ scenarioId: id, actions: [], runKey: active.runKey + 1 })}
      onExit={() => { setActive(null); setResumeVersion((v) => v + 1); }} />;
  }

  const start = (scenarioId: BlsScenarioId, actions: (BlsAction | "wait")[] = [], variant?: string) => setActive({ scenarioId, actions, variant, runKey: Date.now() });
  const next = allCleared ? null : nextFor(resume?.scenarioId);

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <Link href="/aha-courses" className="text-sm text-indigo-700">Back to Life Support Hub</Link>
      <div>
        <h1 className="text-2xl font-semibold">BLS simulations</h1>
        <p className="mt-1 text-sm text-slate-600">Clear all {groups.length} groups to unlock your hands-on session. A situation counts when you score 70% or more with no harmful action. Retry as often as you like: the patient can be different each time, so read them.</p>
      </div>
      {progress.data?.codeReady && <Link href="/code-ready/board" className="inline-flex min-h-11 items-center text-sm font-medium text-indigo-700 underline" data-testid="bls-ward-board-link">See how your team is doing: ward board</Link>}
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
              <Button onClick={() => start(resume.scenarioId, resume.actions, resume.variant)}>Continue</Button>
              <Button variant="ghost" onClick={() => { writeResume(enrollmentId, null); setResumeVersion((v) => v + 1); }}>Discard</Button>
            </div>
          </CardContent>
        </Card>
      )}
      {allCleared ? (
        <Card className="border-emerald-300 bg-emerald-50">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium text-emerald-900">All groups cleared. BLS simulations are complete.</p>
              {progress.data?.codeReady?.nextStep && <p className="text-sm text-emerald-900">{progress.data.codeReady.nextStep}</p>}
              {progress.data?.codeReady && <p className="text-xs text-emerald-800">Your hands-on day comes at the end of Code Ready, after ACLS.</p>}
            </div>
            <FinishedAction codeReady={progress.data?.codeReady} />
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
