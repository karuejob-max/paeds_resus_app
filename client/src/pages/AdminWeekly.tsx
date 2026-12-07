import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

const ROWS: { key: "newAccounts" | "nerpPaying" | "ierpPaying" | "referralLinksUsed"; label: string }[] = [
  { key: "newAccounts", label: "New accounts" },
  { key: "nerpPaying", label: "Nurses who paid an instalment (NERP)" },
  { key: "ierpPaying", label: "Interns who paid an instalment (IERP)" },
  { key: "referralLinksUsed", label: "Colleague links used" },
];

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
