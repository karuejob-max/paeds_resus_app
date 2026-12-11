import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { FLAG_TEXT } from "@shared/acls-item-analysis";

const label: Record<string, string> = { complete: "Complete", active: "Active", stuck: "Stuck (7+ days quiet)", not_started: "Not started" };
const tone: Record<string, string> = { complete: "bg-emerald-100 text-emerald-900", active: "bg-sky-100 text-sky-900", stuck: "bg-amber-100 text-amber-900", not_started: "bg-slate-100 text-slate-700" };
const order = ["stuck", "not_started", "active", "complete"];

export default function AdminAclsProgress() {
  const q = trpc.aclsDrills.adminOverview.useQuery();
  const ia = trpc.aclsDrills.adminItemAnalysis.useQuery();
  const stuck = trpc.aclsDrills.adminStuckPoints.useQuery();
  const capstone = trpc.aclsDrills.adminCapstoneStruggles.useQuery();
  const [onlyFailed, setOnlyFailed] = useState(true);
  const runs = trpc.aclsDrills.adminRecentRuns.useQuery({ onlyFailed });
  const integ = trpc.aclsDrills.adminIntegrity.useQuery();
  const d = q.data;
  const sorted = d ? [...d.learners].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)) : [];
  return <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
    <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">ACLS Simulation Hub</p><h1 className="mt-1 text-2xl font-bold">Who is where on Phase 2</h1>
      <p className="text-sm text-slate-600">Phase 2 = every one of the {d ? `${d.leaderRequired} scenarios cleared and each of the ${d.rolesRequired} team roles cleared.` : "scenario and team-role requirement."}</p></div>
    {q.isLoading && <Card><CardContent className="p-5 text-sm text-slate-500">Loading…</CardContent></Card>}
    {q.error && <Card><CardContent className="p-5 text-sm text-rose-700">Could not load: {q.error.message}</CardContent></Card>}
    {d && <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{(["stuck", "not_started", "active", "complete"] as const).map((s) => <Card key={s}><CardContent className="p-4"><p className="text-2xl font-bold">{s === "not_started" ? d.summary.notStarted : d.summary[s]}</p><p className="text-xs text-slate-600">{label[s]}</p></CardContent></Card>)}</div>
      <div className="space-y-2">{sorted.map((l) => <Card key={l.userId}><CardContent className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
        <div><p className="font-semibold">{l.name ?? "(no name)"}</p><p className="text-xs text-slate-500">{l.email}</p></div>
        <div className="text-xs text-slate-600">Scenarios {Math.min(l.leaderRuns, d.leaderRequired)}/{d.leaderRequired} · Roles {l.rolesPassed}/{d.rolesRequired} · {l.totalRuns} runs{l.idleDays !== null && ` · last seen ${l.idleDays}d ago`}</div>
        <Badge className={tone[l.status]}>{label[l.status]}</Badge></CardContent></Card>)}</div>
      {sorted.length === 0 && <Card><CardContent className="p-5 text-sm text-slate-500">Nobody is on the ACLS path yet.</CardContent></Card>}
    </>}
    {integ.data && <Card data-testid="acls-integrity"><CardContent className="space-y-2 p-4"><h2 className="text-lg font-bold">Fair-play signals</h2><p className="text-sm text-slate-600">Last 60 days. These are prompts to look, not penalties: a fast pass can be a strong learner, and many retries can be someone working hard. Speak with the learner before drawing any conclusion.</p>
      {integ.data.signals.length === 0 ? <p className="text-sm text-slate-500">Nothing unusual.</p> : <div className="divide-y text-sm">{integ.data.signals.map((s, i) => <div key={i} className="py-1.5"><p className="font-medium">{s.name} <span className="text-xs font-normal text-slate-500">{s.email} · {new Date(s.at).toLocaleDateString("en-GB", { timeZone: "Africa/Nairobi" })}</span></p><p className="text-xs text-amber-800">{s.detail}</p></div>)}</div>}</CardContent></Card>}
    {stuck.data && <Card data-testid="acls-stuck-points"><CardContent className="space-y-3 p-4">
      <div><p className="text-sm font-semibold">Where learners get stuck</p><p className="text-xs text-slate-500">From {stuck.data.attempts} recent runs across ACLS, PALS, BLS and NRP. For each scenario, the moments that repeat most across runs that did not pass. Fix the wording or the flow where one point appears in many runs.</p></div>
      {stuck.data.scenarios.length === 0 ? <p className="text-sm text-slate-500">No unsuccessful runs recorded yet.</p> : stuck.data.scenarios.map((sc) => <div key={sc.scenarioId}><p className="text-sm font-medium">{sc.scenarioId.replace(/-/g, " ").replace(/_/g, " ")} <span className="text-xs text-slate-500">· {sc.failedRuns} runs not passed</span></p>
        <ul className="mt-1 space-y-1 text-xs text-slate-700">{sc.points.map((p) => <li key={p.kind + p.text} className="flex gap-2"><Badge variant="outline" className="shrink-0">{p.share}% of runs</Badge><span><span className="font-semibold">{p.kind === "blocked" ? "Tried too early or twice" : p.kind === "critical" ? "Critical error" : "Poor choice"}:</span> {p.text}</span></li>)}</ul></div>)}
    </CardContent></Card>}
    {capstone.data && <Card data-testid="capstone-struggles"><CardContent className="space-y-3 p-4">
      <div><p className="text-sm font-semibold">Capstone simulations: where learners struggle</p><p className="text-xs text-slate-500">From {capstone.data.attempts} submitted phases in the last 120 days across BLS, ACLS, PALS, NRP and Heartsaver. The pass mark is 70% with every critical step present. For each phase, the steps most often left out or placed well out of order in attempts that did not pass. Teach to the step that appears most.</p></div>
      {capstone.data.phases.length === 0 ? <p className="text-sm text-slate-500">No capstone attempts recorded yet.</p> : capstone.data.phases.map((ph) => <div key={ph.programType + ph.phase}><p className="text-sm font-medium">{ph.programType.toUpperCase()} · {ph.phase.replace(/[-_]/g, " ")} <span className="text-xs text-slate-500">· {ph.attempts} attempts · {ph.failRate}% not passed</span></p>
        <ul className="mt-1 space-y-1 text-xs text-slate-700">{ph.missedCritical.map((m) => <li key={"m" + m.step} className="flex gap-2"><Badge variant="outline" className="shrink-0">{m.share}% of fails</Badge><span><span className="font-semibold">Critical step left out:</span> {m.step}</span></li>)}{ph.misordered.map((m) => <li key={"o" + m.step} className="flex gap-2"><Badge variant="outline" className="shrink-0">{m.share}% of fails</Badge><span><span className="font-semibold">Out of order:</span> {m.step}</span></li>)}</ul></div>)}
    </CardContent></Card>}
    {runs.data && <Card data-testid="acls-recent-runs"><CardContent className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">What learners pressed</p><p className="text-xs text-slate-500">The latest runs, press by press, with the reply each press got. Open a run to see exactly where it went wrong.</p></div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={onlyFailed} onChange={(e) => setOnlyFailed(e.target.checked)} /> Only runs that did not pass</label></div>
      {runs.data.runs.length === 0 ? <p className="text-sm text-slate-500">No runs to show.</p> : runs.data.runs.map((r) => <details key={r.id} className="rounded-md border p-2 text-xs">
        <summary className="cursor-pointer"><span className="font-semibold">{r.who}</span> · {r.scenario} · {r.score ?? "no"} score · {r.critical ? "critical error" : r.passed ? "passed" : "not passed"} · {new Date(r.at).toLocaleString()}</summary>
        <ol className="mt-2 space-y-1">{r.steps.map((st, i) => <li key={i} className={`border-l-4 px-2 py-1 ${st.tone === "bad" ? "border-red-500 bg-red-50" : st.tone === "warn" ? "border-amber-500 bg-amber-50" : st.tone === "good" ? "border-emerald-500 bg-emerald-50" : "border-slate-300"}`}>{st.at !== null && <span className="mr-1 text-slate-500">{st.at}s</span>}{st.pressed && <span className="mr-1 font-semibold">[{st.pressed}]</span>}{st.text}</li>)}</ol>
      </details>)}
    </CardContent></Card>}
    {ia.data && <Card data-testid="acls-item-analysis"><CardContent className="space-y-4 p-4">
      <div><h2 className="text-lg font-bold">Is the training measuring what it should?</h2><p className="text-sm text-slate-600">Evidence for the reviewer, built from real learner responses. Nothing here changes scoring by itself.</p></div>
      <div><p className="text-sm font-semibold">Scenarios (hardest first)</p>{ia.data.scenarios.length === 0 ? <p className="text-sm text-slate-500">No runs yet.</p> : <div className="mt-1 divide-y text-sm">{ia.data.scenarios.map((s) => <div key={s.scenarioId} className="flex flex-wrap justify-between gap-2 py-1"><span className="font-medium">{s.scenarioId}</span><span className="text-xs text-slate-600">{s.runs} runs · {s.learners} learners · pass {s.passRate}% · mean {s.meanScore} · critical errors {s.criticalRate}%</span></div>)}</div>}</div>
      <div><p className="text-sm font-semibold">Questions (hardest first)</p>{ia.data.items.length === 0 ? <p className="text-sm text-slate-500">No question responses recorded yet. They appear as learners use drills and live role runs.</p> : <div className="mt-1 divide-y text-sm">{ia.data.items.slice(0, 40).map((i) => <div key={i.itemId} className="py-1"><div className="flex flex-wrap justify-between gap-2"><span className="font-mono text-xs">{i.itemId}</span><span className="text-xs text-slate-600">{i.correct}/{i.attempts} correct ({Math.round(i.pCorrect * 100)}%)</span></div>{i.flag && i.flag !== "low_data" && <p className="text-xs text-amber-800">{FLAG_TEXT[i.flag]}</p>}</div>)}</div>}</div>
    </CardContent></Card>}
  </div>;
}
