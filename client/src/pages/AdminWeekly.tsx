import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { useState } from "react";
import { Input } from "@/components/ui/input";

const ROWS: { key: "newAccounts" | "nerpPaying" | "ierpPaying" | "referralLinksUsed"; label: string }[] = [
  { key: "newAccounts", label: "New accounts" },
  { key: "nerpPaying", label: "Nurses who paid an instalment (NERP)" },
  { key: "ierpPaying", label: "Interns who paid an instalment (IERP)" },
  { key: "referralLinksUsed", label: "Colleague links used" },
];

function HeadsUpCard() {
  const preview = trpc.adminMarketing.headsUpPreview.useQuery();
  const send = trpc.adminMarketing.sendHeadsUp.useMutation({
    onSuccess: r => { toast.success(`Sent ${r.sent}. Failed ${r.failed}. Still waiting ${r.remaining}.`); void preview.refetch(); },
    onError: e => toast.error(e.message),
  });
  const rbPreview = trpc.adminMarketing.receiptBackfillPreview.useQuery();
  const rbSend = trpc.adminMarketing.sendReceiptBackfill.useMutation({
    onSuccess: r => { toast.success(`Sent ${r.sent}. Skipped ${r.skipped}. Failed ${r.failed}. Still waiting ${r.remaining}.`); void rbPreview.refetch(); },
    onError: e => toast.error(e.message),
  });
  const credit = trpc.adminMarketing.creditReferral.useMutation({
    onSuccess: r => toast.message(`Result: ${r.result}`),
    onError: e => toast.error(e.message),
  });
  const [referrer, setReferrer] = useState("");
  const [referred, setReferred] = useState("");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Colleague bonus heads-up</CardTitle>
        <CardDescription>Email and in-app note to every NERP and IERP learner. Each person gets it once.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">{preview.data ? `${preview.data.waiting} learners waiting` : "Checking…"}</span>
          <Button type="button" size="sm" disabled={!preview.data?.waiting || send.isPending} onClick={() => send.mutate()}>
            {send.isPending ? "Sending…" : "Send heads-up"}
          </Button>
        </div>
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">Receipts for earlier payers</p>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">{rbPreview.data ? `${rbPreview.data.waiting} learners without a receipt email` : "Checking…"}</span>
            <Button type="button" size="sm" disabled={!rbPreview.data?.waiting || rbSend.isPending} onClick={() => rbSend.mutate()}>{rbSend.isPending ? "Sending…" : "Send receipts (40 at a time)"}</Button>
          </div>
        </div>
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">Credit a colleague invited before links existed</p>
          <Input placeholder="Learner who invited (email)" value={referrer} onChange={e => setReferrer(e.target.value)} />
          <Input placeholder="Colleague who joined (email)" value={referred} onChange={e => setReferred(e.target.value)} />
          <Button type="button" size="sm" variant="outline" disabled={credit.isPending} onClick={() => credit.mutate({ referrerEmail: referrer, referredEmail: referred })}>Credit referral</Button>
          <p className="text-xs text-muted-foreground">A referral only counts toward the bonus once the colleague has a confirmed paid instalment.</p>
        </div>
      </CardContent>
    </Card>
  );
}

function OverdueCard() {
  const q = trpc.adminMarketing.overdueInstalments.useQuery();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Paid once, then stopped</CardTitle>
        <CardDescription>Started paying in instalments but nothing paid since the start of last month. Reminders go out automatically on the 24th, 1st and 8th. A call or WhatsApp from you works best.</CardDescription>
      </CardHeader>
      <CardContent>
        {q.isLoading ? <p className="text-sm">Loading…</p> : !q.data?.length ? <p className="text-sm text-muted-foreground">No one is behind right now.</p> : (
          <ul className="divide-y">
            {q.data.map(r => (
              <li key={`${r.program}-${r.userId}`} className="space-y-0.5 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{r.name || r.email}</span><span className="text-muted-foreground">{r.program.toUpperCase()} · balance KES {r.balanceKes.toLocaleString()}</span></div>
                <div className="text-xs text-muted-foreground break-all">{[r.phone, r.email].filter(Boolean).join(" · ")}</div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminWeekly() {
  const query = trpc.adminMarketing.weekly.useQuery(undefined, { staleTime: 60_000 });
  const data = query.data;
  const lines = data
    ? ROWS.filter(r => data.thisWeek[r.key] > 0).map(r => `${data.thisWeek[r.key]} ${r.label.toLowerCase()}`)
    : [];
  const draft = lines.length
    ? `This week at Paeds Resus: ${lines.join(", ")}. Thank you to every nurse, intern and hospital building readiness with us.`
    : "";
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-bold">Monday numbers</h1>
      <p className="text-sm text-muted-foreground">Real counts from the platform for the last 7 days against the 7 before. Post only what is true and worth sharing.</p>
      <HeadsUpCard />
      <OverdueCard />
      {query.isLoading ? <p className="text-sm">Loading…</p> : null}
      {data ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-base">This week</CardTitle><CardDescription>Last 7 days compared with the week before</CardDescription></CardHeader>
            <CardContent>
              <ul className="divide-y">
                {ROWS.map(r => (
                  <li key={r.key} className="flex items-center justify-between py-2 text-sm">
                    <span>{r.label}</span>
                    <span className="font-semibold">{data.thisWeek[r.key]} <span className="font-normal text-muted-foreground">(before: {data.lastWeek[r.key]})</span></span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          {draft ? (
            <Card>
              <CardHeader><CardTitle className="text-base">Draft post (only counts above zero)</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <p className="rounded-md bg-slate-50 p-3 text-sm">{draft}</p>
                <Button type="button" size="sm" onClick={() => void navigator.clipboard?.writeText(draft).then(() => toast.success("Copied"))}>Copy text</Button>
              </CardContent>
            </Card>
          ) : <p className="text-sm text-muted-foreground">Nothing worth posting this week yet.</p>}
        </>
      ) : null}
    </div>
  );
}
