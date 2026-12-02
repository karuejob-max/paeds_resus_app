import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

const tone: Record<string, string> = { approved: "bg-emerald-100 text-emerald-900", changes_requested: "bg-rose-100 text-rose-900", pending: "bg-slate-100 text-slate-700" };
const label: Record<string, string> = { approved: "Approved", changes_requested: "Changes requested", pending: "Pending" };

export default function AdminAclsReview() {
  const utils = trpc.useUtils();
  const cat = trpc.aclsReview.catalogue.useQuery();
  const flags = trpc.aclsReview.listFlags.useQuery({ status: "open" });
  const review = trpc.aclsReview.review.useMutation({ onSuccess: () => { void utils.aclsReview.catalogue.invalidate(); toast.success("Saved"); }, onError: (e) => toast.error(e.message) });
  const many = trpc.aclsReview.reviewMany.useMutation({ onSuccess: (r) => { void utils.aclsReview.catalogue.invalidate(); toast.success(`${r.approved} items approved`); }, onError: (e) => toast.error(e.message) });
  const resolve = trpc.aclsReview.resolveFlag.useMutation({ onSuccess: () => { void utils.aclsReview.listFlags.invalidate(); void utils.aclsReview.catalogue.invalidate(); }, onError: (e) => toast.error(e.message) });
  const [filter, setFilter] = useState<"all" | "pending" | "flagged" | "changed">("pending");
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const [flagNote, setFlagNote] = useState<Record<number, string>>({});
  const ang = trpc.aclsReview.angoffOverview.useQuery();
  const rate = trpc.aclsReview.angoffRate.useMutation({ onSuccess: () => { void utils.aclsReview.angoffOverview.invalidate(); toast.success("Rating saved"); }, onError: (e) => toast.error(e.message) });
  const items = cat.data ?? [];
  const counts = useMemo(() => ({ total: items.length, approved: items.filter((i) => i.review.status === "approved" && !i.review.changedSinceReview).length, changes: items.filter((i) => i.review.status === "changes_requested").length, flagged: items.filter((i) => i.openFlags > 0).length }), [items]);
  const shown = items.filter((i) => filter === "all" ? true : filter === "pending" ? i.review.status === "pending" || i.review.changedSinceReview : filter === "flagged" ? i.openFlags > 0 : !!i.review.changedSinceReview);
  const groups = useMemo(() => { const m = new Map<string, typeof shown>(); for (const i of shown) { if (!m.has(i.group)) m.set(i.group, []); m.get(i.group)!.push(i); } return [...m]; }, [shown]);

  const download = async () => { const r = await utils.aclsReview.exportPack.fetch(); const blob = new Blob([r.markdown], { type: "text/markdown" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "acls-hub-review-pack.md"; a.click(); URL.revokeObjectURL(a.href); };

  return <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
    <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">ACLS Simulation Hub</p><h1 className="mt-1 text-2xl font-bold">Clinical review</h1>
      <p className="text-sm text-slate-600">Every scenario, order, question and pass mark learners see, with its guideline source. Your decision is saved against the exact wording; if the wording changes later it returns to your queue. Learners can flag errors on every item, and flags never block anything.</p></div>
    {cat.error && <Card><CardContent className="p-4 text-sm text-rose-700">{cat.error.message}</CardContent></Card>}
    {ang.data && <Card data-testid="acls-angoff"><CardContent className="space-y-2 p-4 text-sm">
      <p className="font-semibold">Pass-mark standard setting (Angoff)</p>
      <p className="text-slate-600">Open a quiz question and rate the chance that a just-competent provider answers it correctly. The suggested pass mark is the average of those chances. It needs at least {ang.data.minReviewers} reviewers before it should replace today's mark, and it never changes scoring by itself.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border p-3"><p className="font-medium">Quick drills (6 questions)</p><p>Today: {ang.data.drill.currentCorrect} of {ang.data.drill.currentOf} correct</p><p>Suggested: {ang.data.drill.suggestedCorrect === null ? "no ratings yet" : `${ang.data.drill.suggestedCorrect} of ${ang.data.drill.currentOf} (${ang.data.drill.cutPercent}%)`}</p><p className="text-xs text-slate-500">{ang.data.drill.itemsRated}/{ang.data.drill.totalItems} items rated · {ang.data.drill.reviewers} reviewer(s) · {ang.data.drill.disagreements.length} disagreement(s)</p></div>
        <div className="rounded-lg border p-3"><p className="font-medium">Live role runs</p><p>Today: {ang.data.roleRun.currentPercent}% correct</p><p>Suggested: {ang.data.roleRun.cutPercent === null ? "no ratings yet" : `${ang.data.roleRun.cutPercent}%`}</p><p className="text-xs text-slate-500">{ang.data.roleRun.itemsRated}/{ang.data.roleRun.totalItems} items rated · {ang.data.roleRun.reviewers} reviewer(s) · {ang.data.roleRun.disagreements.length} disagreement(s)</p></div>
      </div>
      <p className="text-xs text-slate-500">The 70 pass mark for scenarios needs a different method (borderline-group or bookmark) with real learner runs. It stays your decision until there is enough data.</p>
    </CardContent></Card>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[["Items", counts.total], ["Approved", counts.approved], ["Changes requested", counts.changes], ["With open flags", counts.flagged]].map(([k, v]) => <Card key={String(k)}><CardContent className="p-3"><p className="text-2xl font-bold">{v}</p><p className="text-xs text-slate-600">{k}</p></CardContent></Card>)}</div>
    <div className="flex flex-wrap gap-2">{(["pending", "flagged", "changed", "all"] as const).map((f) => <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>{f === "pending" ? "To review" : f === "flagged" ? "Flagged by learners" : f === "changed" ? "Changed since review" : "All"}</Button>)}<Button size="sm" variant="secondary" onClick={() => void download()}>Download review pack (Markdown)</Button></div>

    {filter === "flagged" && (flags.data ?? []).length > 0 && <Card><CardContent className="space-y-3 p-4"><p className="font-semibold">Open learner flags</p>{flags.data!.map((f) => <div key={f.id} className="rounded-lg border p-3 text-sm"><p className="font-medium">{f.itemTitle} <span className="text-xs text-slate-500">· {f.by} · {new Date(f.createdAt).toLocaleDateString()}</span></p><p className="mt-1 whitespace-pre-wrap">{f.message}</p>
      <Textarea className="mt-2" rows={2} placeholder="What did you decide? (required)" value={flagNote[f.id] ?? ""} onChange={(e) => setFlagNote((n) => ({ ...n, [f.id]: e.target.value }))} />
      <div className="mt-2 flex gap-2"><Button size="sm" disabled={(flagNote[f.id] ?? "").trim().length < 3} onClick={() => resolve.mutate({ flagId: f.id, resolution: "resolved", note: flagNote[f.id] })}>Valid: fixed or will fix</Button><Button size="sm" variant="outline" disabled={(flagNote[f.id] ?? "").trim().length < 3} onClick={() => resolve.mutate({ flagId: f.id, resolution: "dismissed", note: flagNote[f.id] })}>Not an error</Button></div></div>)}</CardContent></Card>}

    {groups.map(([group, list]) => <section key={group} className="space-y-2"><div className="flex items-center justify-between"><h2 className="text-base font-semibold">{group} <span className="text-xs font-normal text-slate-500">({list.length})</span></h2>
      <Button size="sm" variant="outline" disabled={many.isPending} onClick={() => { if (window.confirm(`Approve all ${list.length} items in this group? Do this only after reading them.`)) many.mutate({ itemIds: list.map((i) => i.id) }); }}>Approve group</Button></div>
      {list.map((i) => { const isOpen = open === i.id; return <Card key={i.id}><CardContent className="p-3 text-sm">
        <button type="button" className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setOpen(isOpen ? null : i.id)}><span><span className="font-medium">{i.title}</span><span className="block text-xs text-slate-500">{i.summary}</span></span>
          <span className="flex shrink-0 gap-1">{i.openFlags > 0 && <Badge className="bg-amber-100 text-amber-900">{i.openFlags} flag{i.openFlags === 1 ? "" : "s"}</Badge>}<Badge className={tone[i.review.status]}>{label[i.review.status]}{i.review.changedSinceReview ? " (changed)" : ""}</Badge></span></button>
        {isOpen && <div className="mt-3 space-y-2 border-t pt-3">
          <ul className="list-disc space-y-1 pl-5">{i.lines.map((l, k) => <li key={k} className={l.startsWith("CORRECT") ? "font-semibold text-emerald-800" : ""}>{l}</li>)}</ul>
          <p className="text-xs text-slate-500">Source: {i.source} · id <code>{i.id}</code>{i.review.reviewerName ? ` · last reviewed by ${i.review.reviewerName}` : ""}</p>
          {i.review.note && <p className="rounded bg-slate-50 p-2 text-xs">Your note: {i.review.note}</p>}
          {(i.kind === "drill" || i.kind === "role_call") && <div className="rounded border bg-slate-50 p-2"><p className="text-xs font-medium">Angoff: chance a just-competent provider answers this correctly{ang.data?.mine[i.id] !== undefined ? ` (yours: ${ang.data.mine[i.id]}%)` : ""}</p><div className="mt-1 flex flex-wrap gap-1">{[30, 50, 70, 80, 90, 95].map((p) => <Button key={p} size="sm" variant={ang.data?.mine[i.id] === p ? "default" : "outline"} disabled={rate.isPending} onClick={() => rate.mutate({ itemId: i.id, p })}>{p}%</Button>)}</div></div>}
          <Textarea rows={2} placeholder="Note (required if you request changes)" value={note[i.id] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [i.id]: e.target.value }))} />
          <div className="flex gap-2"><Button size="sm" onClick={() => review.mutate({ itemId: i.id, decision: "approved", note: note[i.id] || undefined })}>Approve</Button><Button size="sm" variant="outline" onClick={() => review.mutate({ itemId: i.id, decision: "changes_requested", note: note[i.id] })}>Request changes</Button></div>
        </div>}
      </CardContent></Card>; })}</section>)}
    {cat.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
    {!cat.isLoading && shown.length === 0 && <Card><CardContent className="p-5 text-sm text-slate-500">Nothing in this view.</CardContent></Card>}
  </div>;
}
