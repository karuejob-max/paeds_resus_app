import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Public check of a team's Code Ready status, reached from the team's code. Shows the team name, the place the team
 * named, members by first name and what is and is not done. Printable. The status is worked out when the page opens,
 * so it can never show "current" after the 90 days have run out.
 */
export default function CodeReadyTeamCheck() {
  const [, params] = useRoute("/code-ready/team-check/:code");
  const q = trpc.codeReady.publicReadiness.useQuery({ code: params?.code ?? "" }, { enabled: !!params?.code, retry: false });
  if (q.isLoading) return <p className="p-6 text-center text-muted-foreground">Checking...</p>;
  const r = q.data;
  if (!r) return <p className="p-6 text-center text-muted-foreground">We could not find that team.</p>;
  const until = r.validUntilMs ? new Date(r.validUntilMs).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric" }) : null;
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <Card data-testid="team-check">
        <CardHeader>
          <CardTitle>{r.teamName}: {r.ready ? "Code Ready" : r.lapsed ? "Code Ready has lapsed" : "not yet Code Ready"}</CardTitle>
          <CardDescription>
            {r.ready ? `Current until ${until}.` : r.lapsed ? `It ran out on ${until}.` : "Some steps are still to do."}
            {r.place ? ` Place: ${r.place}, named by the team and not checked by Paeds Resus.` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <ul className="space-y-1">
            {r.checks.map((c) => <li key={c.label} className={c.done ? "" : "text-muted-foreground"}>{c.done ? "Done: " : "Still to do: "}{c.label}</li>)}
          </ul>
          {r.firstNames.length > 0 && <p>Team: {r.firstNames.join(", ")}</p>}
          <p className="text-xs text-muted-foreground">Paeds Resus Limited. Checked {new Date().toLocaleDateString("en-KE")}.</p>
          <Button variant="outline" className="print:hidden" onClick={() => window.print()}>Print</Button>
        </CardContent>
      </Card>
    </div>
  );
}
