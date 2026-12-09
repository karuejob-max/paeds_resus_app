import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InviteColleagues } from "@/components/InviteColleagues";

export default function MyYear() {
  const q = trpc.myYear.summary.useQuery(undefined, { retry: false });
  const s = q.data;
  const tiles = s ? [
    { n: s.attempts, label: "simulation runs" },
    { n: s.passed, label: "passed" },
    { n: s.scenarios, label: "different situations" },
    { n: s.activeDays, label: s.activeDays === 1 ? "day you practised" : "days you practised" },
    { n: s.certificates, label: s.certificates === 1 ? "certificate earned" : "certificates earned" },
  ] : [];
  const hasActivity = !!s && (s.attempts > 0 || s.certificates > 0);
  const lines = s ? [
    `${s.attempts} simulation runs, ${s.passed} passed.`,
    `${s.scenarios} different situations practised.`,
    ...(s.activeDays ? [`Practised on ${s.activeDays} different day${s.activeDays === 1 ? "" : "s"}.`] : []),
    ...(s.certificates ? [`${s.certificates} certificate${s.certificates === 1 ? "" : "s"} earned.`] : []),
    ...(s.bestScore ? [`Best score ${s.bestScore}%.`] : []),
  ] : [];
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <Link href="/home" className="text-sm text-indigo-700">Back</Link>
      <h1 className="text-2xl font-semibold">{s ? `Your ${s.year} on Paeds Resus` : "Your year on Paeds Resus"}</h1>
      {!s ? <p className="text-sm text-slate-600">Loading your year...</p> : !hasActivity ? (
        <p className="text-sm text-slate-600">Nothing to show yet this year. Clear a simulation and your numbers appear here.</p>
      ) : (
        <>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Counted from your own records</CardTitle><CardDescription>Nothing here is estimated.</CardDescription></CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              {tiles.map((t) => (<div key={t.label} className="rounded-md border p-3"><div className="text-3xl font-semibold">{t.n}</div><div className="text-xs text-slate-600">{t.label}</div></div>))}
            </CardContent>
          </Card>
          <InviteColleagues title="Share your year" achievement={{ eyebrow: `My ${s.year} on Paeds Resus`, headline: `${s.attempts} simulation runs, ${s.passed} passed`, lines, footer: "paedsresus.com" }} />
        </>
      )}
    </div>
  );
}
