import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const KIND_LABEL: Record<string, string> = {
  server_error: "Server error",
  refused: "Refused (access)",
  not_found: "Not found",
  client_crash: "Screen crash",
};

/** Problems real people hit, found without anyone reporting them. Most affected people first. */
export default function AdminIssues() {
  const { user, isAuthenticated, loading } = useAuth();
  const [, setLocation] = useLocation();
  const [days, setDays] = useState(14);
  const [status, setStatus] = useState<"open" | "ignored" | "fixed" | "all">("open");
  const isAdmin = Boolean(isAuthenticated && (user as { role?: string } | null)?.role === "admin");
  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) setLocation("/login?next=%2Fadmin%2Fissues");
    else if (!isAdmin) setLocation("/");
  }, [loading, isAuthenticated, isAdmin, setLocation]);
  const utils = trpc.useUtils();
  const list = trpc.adminIssues.list.useQuery({ days, status }, { enabled: isAdmin, refetchInterval: 60_000 });
  const mark = trpc.adminIssues.setStatus.useMutation({
    onSuccess: async () => { await utils.adminIssues.list.invalidate(); },
    onError: error => toast.error(error.message),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <Card>
        <CardHeader>
          <CardTitle>Problems people are hitting</CardTitle>
          <CardDescription>Collected automatically: server errors, "you do not have access" and "not found" answers, and screens that crashed. No names or request details are kept. The same problem is grouped into one line; the most people affected comes first.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {([7, 14, 30] as const).map(d => <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>Last {d} days</Button>)}
          {(["open", "fixed", "ignored", "all"] as const).map(s => <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)}>{s[0].toUpperCase() + s.slice(1)}</Button>)}
        </CardContent>
      </Card>
      {list.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {list.data && !list.data.length ? <Card><CardContent className="p-6 text-sm text-muted-foreground">Nothing in this view. Collection started with the latest release, so give it a day of real use.</CardContent></Card> : null}
      {list.data?.map(issue => (
        <Card key={issue.id}>
          <CardContent className="space-y-2 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={issue.kind === "server_error" || issue.kind === "client_crash" ? "destructive" : "secondary"}>{KIND_LABEL[issue.kind]}</Badge>
              <span className="font-mono text-xs">{issue.label}</span>
              <span className="text-muted-foreground">{issue.people} {issue.people === 1 ? "person" : "people"} · {issue.occurrences} times · last {new Date(issue.lastSeenAt).toLocaleString("en-KE")}</span>
            </div>
            <p>{issue.message}</p>
            <div className="flex gap-2">
              {issue.status !== "fixed" ? <Button size="sm" variant="outline" disabled={mark.isPending} onClick={() => mark.mutate({ id: issue.id, status: "fixed" })}>Mark fixed</Button> : null}
              {issue.status !== "ignored" ? <Button size="sm" variant="ghost" disabled={mark.isPending} onClick={() => mark.mutate({ id: issue.id, status: "ignored" })}>Ignore</Button> : null}
              {issue.status !== "open" ? <Button size="sm" variant="ghost" disabled={mark.isPending} onClick={() => mark.mutate({ id: issue.id, status: "open" })}>Reopen</Button> : null}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
