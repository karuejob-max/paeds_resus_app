import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";

const label: Record<string, string> = { complete: "Complete", active: "Active", stuck: "Stuck (7+ days quiet)", not_started: "Not started" };
const tone: Record<string, string> = { complete: "bg-emerald-100 text-emerald-900", active: "bg-sky-100 text-sky-900", stuck: "bg-amber-100 text-amber-900", not_started: "bg-slate-100 text-slate-700" };
const order = ["stuck", "not_started", "active", "complete"];

export default function AdminAclsProgress() {
  const q = trpc.aclsDrills.adminOverview.useQuery();
  const d = q.data;
  const sorted = d ? [...d.learners].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)) : [];
  return <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
    <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">ACLS Simulation Hub</p><h1 className="mt-1 text-2xl font-bold">Who is where on Phase 2</h1>
      <p className="text-sm text-slate-600">Phase 2 = every one of the {d?.leaderRequired ?? 13} scenarios cleared and each of the {d?.rolesRequired ?? 6} team roles cleared.</p></div>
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
  </div>;
}
