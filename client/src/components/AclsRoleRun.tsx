import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { AclsFlagButton } from "@/components/AclsFlagButton";
import { AclsLiveMonitor } from "@/components/AclsLiveMonitor";
import { createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsScenarioId, type AdultAclsState } from "@shared/adult-acls-simulation-world";
import type { AclsDrillRole } from "@shared/acls-role-drills";

type Run = { runId: number; role: AclsDrillRole; info: { title: string; job: string }; scenarioId: string; steps: Array<{ index: number; command: AdultAclsCommand; leaderLine: string; hasQuestion: boolean }>; questions: Array<{ step: number; itemId: string; prompt: string; options: string[] }>; answeredSteps: number[] };
type Feedback = { correct: boolean; answer: number; why: string; chosen: number };

/** Play one team role inside a running case. The simulated leader calls orders; you answer for your role. */
export function AclsRoleRun({ role, scenarioId, onClose }: { role: AclsDrillRole; scenarioId: string; onClose: () => void }) {
  const utils = trpc.useUtils();
  const start = trpc.aclsDrills.startRoleRun.useMutation();
  const answer = trpc.aclsDrills.answerRoleStep.useMutation();
  const finish = trpc.aclsDrills.finishRoleRun.useMutation();
  const [run, setRun] = useState<Run | null>(null);
  const [i, setI] = useState(0);
  const [fb, setFb] = useState<Feedback | null>(null);
  const [misses, setMisses] = useState<{ n: number; line: string; chosen: string; right: string; why: string }[]>([]);
  const [result, setResult] = useState<{ correct: number; total: number; passed: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [score, setScore] = useState(0);

  const states = useMemo<AdultAclsState[]>(() => {
    if (!run) return [];
    let s = createAdultAclsSimulation(run.scenarioId as AdultAclsScenarioId, "team_leader", "guided"); const out = [s];
    for (const step of run.steps) { s = reduceAdultAclsSimulation(s, step.command); out.push(s); }
    return out;
  }, [run]);

  const begin = async () => {
    setError(null); setMisses([]);
    try { const r = await start.mutateAsync({ role, scenarioId }) as unknown as Run; setRun(r); const firstOpen = r.steps.findIndex((s) => s.hasQuestion && !r.answeredSteps.includes(s.index)); setI(firstOpen < 0 ? 0 : Math.max(0, firstOpen)); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not start."); }
  };
  const choose = async (choice: number) => {
    if (!run) return; setError(null);
    try { const r = await answer.mutateAsync({ runId: run.runId, step: run.steps[i].index, choice }); setFb({ ...r, chosen: choice }); if (r.correct) setScore((x) => x + 1); else { const q = run.questions.find((x) => x.step === run.steps[i].index); if (q) setMisses((m) => [...m, { n: i + 1, line: run.steps[i].leaderLine, chosen: q.options[choice], right: q.options[r.answer], why: r.why }]); } }
    catch (e) { setError(e instanceof Error ? e.message : "Could not record that answer."); }
  };
  const next = async () => {
    if (!run) return; setFb(null);
    if (i < run.steps.length - 1) { setI(i + 1); return; }
    try { setResult(await finish.mutateAsync({ runId: run.runId })); void utils.aclsDrills.myProgress.invalidate(); void utils.practiceLab.getPhase2AutomationStatus.invalidate(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not finish."); }
  };

  if (!run) return <div className="space-y-3 rounded-2xl border border-cyan-400/40 bg-slate-900 p-4 text-white" data-testid="role-run-intro">
    <p className="text-xs font-semibold uppercase tracking-wide text-cyan-300">Live case</p>
    <p className="text-sm text-slate-300">You are the <strong>{role.replace(/_/g, " ")}</strong>. A leader runs the code. When they call an order that involves you, choose what you do. Answers are checked on the server.</p>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    <div className="flex gap-2"><Button onClick={() => void begin()} disabled={start.isPending}>Join the code</Button><Button variant="ghost" onClick={onClose}>Back</Button></div>
  </div>;

  if (result) return <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-white" data-testid="role-run-result">
    <p className={`text-lg font-semibold ${result.passed ? "text-emerald-300" : "text-amber-300"}`}>{result.passed ? "Role cleared" : "Not yet"}: {result.correct} of {result.total} calls right</p>
    <p className="text-sm text-slate-400">{result.passed ? "This counts toward Phase 2 for this role." : "Run it again. The calls stay the same but the answer order changes."}</p>
    {misses.length > 0 && <div className="space-y-2" data-testid="role-run-misses"><p className="text-sm font-semibold text-white">Where it went wrong</p>{misses.map((m) => <div key={m.n} className="rounded-lg border border-slate-700 p-3 text-sm text-slate-300"><p className="text-xs text-slate-400">Order {m.n}: {m.line}</p><p>You chose: <span className="text-rose-300">{m.chosen}</span></p><p>Better call: <span className="text-emerald-300">{m.right}</span></p><p className="text-slate-400">{m.why}</p></div>)}</div>}
    <div className="flex gap-2"><Button onClick={onClose}>Back to team roles</Button></div>
  </div>;

  const step = run.steps[i]; const q = run.questions.find((x) => x.step === step.index);
  const state = states[i];
  return <div className="space-y-3" data-testid="role-run">
    {state && <AclsLiveMonitor state={state} seed={run ? String(run.runId) : undefined} />}
    <div className="rounded-2xl border border-cyan-400/40 bg-slate-900 p-4 text-white">
      <p className="text-xs text-slate-400">Step {i + 1} of {run.steps.length} · {run.info.title} · {score} right so far</p>
      <p className="mt-1 text-base font-semibold">{step.leaderLine}</p>
      {q ? <div className="mt-3 space-y-2"><p className="text-sm text-slate-200">{q.prompt}</p>
        {q.options.map((o, oi) => <button key={oi} type="button" disabled={!!fb || answer.isPending} onClick={() => void choose(oi)} className={`block min-h-11 w-full rounded-lg border px-3 py-2 text-left text-sm ${fb ? (oi === fb.answer ? "border-emerald-400 bg-emerald-400/10" : oi === fb.chosen ? "border-rose-400 bg-rose-400/10" : "border-slate-700 opacity-60") : "border-slate-600 hover:border-cyan-300"}`}>{o}</button>)}
        {fb && <p className={`text-sm ${fb.correct ? "text-emerald-300" : "text-amber-300"}`}>{fb.correct ? "Correct. " : "Not quite. "}{fb.why}</p>}
        <AclsFlagButton itemId={q.itemId} label="Flag an error in this question" />
      </div> : <p className="mt-2 text-sm text-slate-400">This one is not yours. Stand by and keep watching the monitor.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
      <div className="mt-3 flex gap-2">{(!q || fb) && <Button onClick={() => void next()} disabled={finish.isPending}>{i === run.steps.length - 1 ? "Finish" : "Next order"}</Button>}<Button variant="ghost" onClick={onClose}>Leave</Button></div>
    </div>
  </div>;
}
