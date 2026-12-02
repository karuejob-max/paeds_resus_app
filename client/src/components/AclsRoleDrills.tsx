import { useState } from "react";
import { CheckCircle2, Circle, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { AclsFlagButton } from "@/components/AclsFlagButton";
import { AclsRoleRun } from "@/components/AclsRoleRun";
import type { AclsDrillRole } from "@shared/acls-role-drills";

type Drill = { drillId: number; role: AclsDrillRole; info: { title: string; job: string }; questions: Array<{ id: string; situation: string; options: string[] }> };
type Result = { correct: number; total: number; passed: boolean; questions: Array<{ id: string; situation: string; options: string[]; correct: boolean; chosen: number | null; answer: number; why: string }> };

/** Team roles: leader runs x/3, and one quick drill for each of the six code-team roles. */
export function AclsRoleDrills() {
  const utils = trpc.useUtils();
  const progress = trpc.aclsDrills.myProgress.useQuery(undefined, { staleTime: 10_000 });
  const start = trpc.aclsDrills.start.useMutation();
  const submit = trpc.aclsDrills.submit.useMutation();
  const [drill, setDrill] = useState<Drill | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<AclsDrillRole | null>(null);
  const [live, setLive] = useState<{ role: AclsDrillRole; scenarioId: string } | null>(null);
  const catalog = trpc.aclsDrills.roleRunCatalog.useQuery(undefined, { staleTime: 60_000 });

  const open = async (role: AclsDrillRole) => {
    setError(null); setResult(null); setAnswers({});
    try { setDrill(await start.mutateAsync({ role }) as unknown as Drill); } catch (e) { setError(e instanceof Error ? e.message : "Could not start the drill."); }
  };
  const finish = async () => {
    if (!drill) return;
    try { setResult(await submit.mutateAsync({ drillId: drill.drillId, answers }) as unknown as Result); void utils.aclsDrills.myProgress.invalidate(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not submit the drill."); }
  };
  const p = progress.data;

  if (live) return <AclsRoleRun role={live.role} scenarioId={live.scenarioId} onClose={() => { setLive(null); setPicker(null); }} />;
  if (picker && !drill) { const entry = catalog.data?.find((c) => c.role === picker); return <div className="space-y-3 rounded-2xl border border-violet-400/40 bg-slate-900 p-4 text-white" data-testid="role-picker">
    <div><p className="text-xs font-semibold uppercase tracking-wide text-violet-300">{entry?.title ?? "Role"}</p><p className="text-sm text-slate-400">{entry?.job}</p></div>
    <p className="text-sm font-semibold">Play a live case</p>
    <div className="grid gap-2 sm:grid-cols-2">{(entry?.scenarios ?? []).map((sc) => <button key={sc.id} type="button" onClick={() => setLive({ role: picker, scenarioId: sc.id })} className="rounded-xl border border-slate-600 p-3 text-left text-sm hover:border-violet-300">{sc.title}</button>)}</div>
    <div className="flex gap-2"><Button variant="outline" onClick={() => void open(picker)}>Quick 6-question drill</Button><Button variant="ghost" onClick={() => setPicker(null)}>Back</Button></div>
  </div>; }

  if (drill && result) return <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-white" data-testid="drill-result">
    <p className={`text-lg font-semibold ${result.passed ? "text-emerald-300" : "text-amber-300"}`}>{result.passed ? "Role cleared" : "Not cleared yet"}: {result.correct} of {result.total} correct (need 5)</p>
    <ol className="space-y-2 text-sm">{result.questions.map((qn) => <li key={qn.id} className={`rounded-lg border p-3 ${qn.correct ? "border-emerald-400/40" : "border-rose-400/40"}`}><p className="font-medium">{qn.situation}</p><p className="mt-1">{qn.correct ? "✅" : "❌"} {qn.chosen !== null ? qn.options[qn.chosen] : "No answer"}</p>{!qn.correct && <p className="text-emerald-300">Correct: {qn.options[qn.answer]}</p>}<p className="text-slate-400">{qn.why}</p><AclsFlagButton itemId={`drill:${qn.id}`} label="Flag an error in this question" /></li>)}</ol>
    <Button onClick={() => { setDrill(null); setResult(null); }}>Back to team roles</Button>
  </div>;

  if (drill) { const all = drill.questions.every((qn) => answers[qn.id] !== undefined); return <div className="space-y-3 rounded-2xl border border-cyan-400/40 bg-slate-900 p-4 text-white" data-testid="drill-run">
    <div><p className="text-xs font-semibold uppercase tracking-wide text-cyan-300">Role drill</p><h3 className="text-lg font-semibold">{drill.info.title}</h3><p className="text-sm text-slate-400">{drill.info.job}</p></div>
    {drill.questions.map((qn, i) => <fieldset key={qn.id} className="space-y-2"><legend className="text-sm font-medium">{i + 1}. {qn.situation}</legend>{qn.options.map((o, oi) => <label key={oi} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${answers[qn.id] === oi ? "border-cyan-300 bg-cyan-400/10" : "border-slate-700"}`}><input type="radio" name={qn.id} checked={answers[qn.id] === oi} onChange={() => setAnswers((a) => ({ ...a, [qn.id]: oi }))} />{o}</label>)}</fieldset>)}
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    <div className="flex gap-2"><Button disabled={!all || submit.isPending} onClick={() => void finish()}>Submit</Button><Button variant="ghost" onClick={() => setDrill(null)}>Not now</Button></div>
  </div>; }

  return <div className="space-y-3 rounded-2xl border border-violet-400/30 bg-violet-400/5 p-4" data-testid="acls-roles">
    <div className="flex items-center gap-2"><Users className="h-5 w-5 text-violet-300" /><h3 className="text-base font-semibold text-white">Team roles</h3></div>
    {p && <p className="text-sm text-slate-300">Leader runs: <strong className="text-white">{Math.min(p.leaderRuns, p.leaderRequired)} of {p.leaderRequired}</strong> · Roles cleared: <strong className="text-white">{p.rolesPassed} of {p.rolesRequired}</strong></p>}
    <div className="grid gap-2 sm:grid-cols-2">{(p?.roles ?? []).map((r) => <button key={r.role} type="button" onClick={() => setPicker(r.role as AclsDrillRole)} className={`rounded-xl border p-3 text-left hover:border-violet-300 ${r.passed ? "border-emerald-400/40 bg-emerald-400/10" : "border-slate-700 bg-slate-900"}`}><div className="flex items-center gap-2 text-sm font-semibold text-white">{r.passed ? <CheckCircle2 className="h-4 w-4 text-emerald-300" /> : <Circle className="h-4 w-4 text-slate-500" />}{r.title}</div><p className="mt-1 text-xs text-slate-400">{r.job}</p><p className="mt-1 text-[11px] text-slate-500">{r.tries ? `Best ${r.best}/6 · ${r.tries} tries` : "Not tried yet"}</p></button>)}</div>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
  </div>;
}
