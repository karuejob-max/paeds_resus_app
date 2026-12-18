import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import type { FunnelStep } from "@shared/code-ready-funnel";

const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;
const WINDOWS = [7, 30, 90] as const;

function Lane({ title, steps }: { title: string; steps: FunnelStep[] }) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{title}</p>
      {steps.map((s) => (
        <div key={s.key} className="space-y-0.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span>{s.label}</span>
            <span><strong>{s.count}</strong> <span className="text-xs text-muted-foreground">{s.pctOfFirst}%{s.lost > 0 ? `, ${s.lost} lost here` : ""}</span></span>
          </div>
          <div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${s.pctOfFirst}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

/** Admin: who invited whom, and where each invited colleague stands. */
function Referrals() {
  const q = trpc.codeReady.adminReferrals.useQuery(undefined, { retry: false });
  return (
    <details className="rounded border p-2">
      <summary className="cursor-pointer font-medium">Who invited whom{q.data ? ` (${q.data.length} people have invited colleagues)` : ""}</summary>
      {q.isLoading ? <p>Reading…</p> : null}
      {q.error ? <p className="text-destructive" role="alert">{q.error.message}</p> : null}
      <ul className="mt-2 space-y-2 text-xs">
        {(q.data ?? []).map((r) => (
          <li key={r.userId}>
            <strong>{r.name}</strong>{r.moved ? " (moved to Code Ready)" : ""}{r.team ? ` · ${r.team}` : " · no team yet"}
            <ul className="ml-4 list-disc">{r.colleagues.map((c) => <li key={c.userId}>{c.name} · {kes(c.paidKes)} · {c.where}</li>)}</ul>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Admin: the Code Ready funnel. Counts come from the payment ledger and team tables, so they are exact. */
export default function CodeReadyFunnel() {
  const [days, setDays] = useState<number>(30);
  const q = trpc.codeReady.adminFunnel.useQuery({ days }, { retry: false });
  const f = q.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Funnel</CardTitle>
        <CardDescription>New accounts in the period, followed step by step. Learners moved from NERP and IERP are counted separately.</CardDescription>
        <div className="flex gap-2">{WINDOWS.map((w) => <Button key={w} size="sm" variant={days === w ? "default" : "outline"} onClick={() => setDays(w)}>Last {w} days</Button>)}</div>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        {q.isLoading ? <p>Reading the records…</p> : null}
        {q.error ? <p className="text-destructive" role="alert">{q.error.message}</p> : null}
        {f ? (
          <>
            <div className="grid gap-6 md:grid-cols-2">
              <Lane title="Money" steps={f.money} />
              <Lane title="Team (of those who paid the first step)" steps={f.team} />
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded border p-2"><p className="text-xs text-muted-foreground">Collected, all time</p><p className="font-semibold">{kes(f.collectedKes)}</p>{f.creditedKes > 0 ? <p className="text-xs text-muted-foreground">plus {kes(f.creditedKes)} colleague credit</p> : null}</div>
              <div className="rounded border p-2"><p className="text-xs text-muted-foreground">Moved from NERP and IERP</p><p className="font-semibold">{f.movedLearners}</p></div>
              <div className="rounded border p-2"><p className="text-xs text-muted-foreground">M-Pesa prompts</p><p className="font-semibold">{f.mpesa.completed} paid, {f.mpesa.failed} failed, {f.mpesa.pending} waiting</p></div>
              <div className="rounded border p-2"><p className="text-xs text-muted-foreground">First payments, last 14 days</p><p className="font-mono">{f.trend.map((t) => t.firstPayments).join(" ")}</p></div>
            </div>
            {f.mpesa.topFailures.length ? <p className="text-xs text-muted-foreground">Most common M-Pesa failures (30 days): {f.mpesa.topFailures.map((x) => `${x.reason} (${x.n})`).join("; ")}</p> : null}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-xs text-muted-foreground"><th className="py-1 pr-2">Where they came from</th><th>People</th><th>Paid KES 1,000</th><th>Paid in full</th><th>Collected</th></tr></thead>
                <tbody>
                  {([["Signed up directly", f.bySource.direct], ["Through a colleague's link", f.bySource.throughALink], ["Moved from NERP", f.bySource.nerp], ["Moved from IERP", f.bySource.ierp]] as const).map(([label, g]) => (
                    <tr key={label} className="border-t"><td className="py-1 pr-2">{label}</td><td>{g.people}</td><td>{g.paid1000}</td><td>{g.full}</td><td>{kes(g.collectedKes)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Referrals />
            <div className="space-y-3">
              <p className="font-medium">Who is stuck</p>
              {f.stuck.map((g) => (
                <div key={g.key} className="space-y-1 rounded border p-2">
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{g.label}</span><Badge variant={g.count ? "secondary" : "outline"}>{g.count}</Badge></div>
                  <p className="text-xs text-muted-foreground">{g.hint}</p>
                  {g.people.length ? (
                    <ul className="text-xs">{g.people.map((p) => <li key={p.userId}>{p.name} · {kes(p.paidKes)}{p.daysIdle !== null ? ` · last payment ${p.daysIdle} days ago` : ""}{p.note ? ` · ${p.note}` : ""}</li>)}</ul>
                  ) : null}
                </div>
              ))}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
