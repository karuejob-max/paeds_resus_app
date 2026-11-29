import { useState } from "react";
import { Loader2, Search, ShieldCheck, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";

const TIERS = [
  ["provisional", "Provisional"],
  ["qualified", "Qualified"],
  ["lead_instructor", "Lead instructor"],
] as const;

export default function AdminTeam() {
  const utils = trpc.useUtils();
  const team = trpc.adminTeam.list.useQuery();
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const search = trpc.adminTeam.searchUsers.useQuery({ query: submitted }, { enabled: submitted.length >= 2 });

  const refresh = async () => { await Promise.all([utils.adminTeam.list.invalidate(), utils.adminTeam.searchUsers.invalidate()]); };
  const setAdmin = trpc.adminTeam.setAdmin.useMutation({
    onSuccess: async (_r, v) => { toast.success(v.isAdmin ? "Platform admin added" : "Admin access removed"); await refresh(); },
    onError: e => toast.error(e.message),
  });
  const approve = trpc.adminStats.setInstructorApproval.useMutation({
    onSuccess: async (_r, v) => { toast.success(v.approved ? "Instructor approved" : "Instructor approval removed"); await refresh(); },
    onError: e => toast.error(e.message),
  });
  const setTier = trpc.adminTeam.setInstructorTier.useMutation({
    onSuccess: async () => { toast.success("Instructor tier saved"); await refresh(); },
    onError: e => toast.error(e.message),
  });

  const data = team.data;
  const busy = setAdmin.isPending || approve.isPending || setTier.isPending;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Admins &amp; instructors</h1>
        <p className="text-sm text-muted-foreground">Everything you do here is recorded in the admin audit log.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Search className="h-4 w-4" />Find a person</CardTitle>
          <CardDescription>Search by name, email or phone, then make them an admin or approve them as an instructor.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setSubmitted(query.trim()); }}>
            <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Name, email or phone" aria-label="Search users" />
            <Button type="submit" disabled={query.trim().length < 2}>Search</Button>
          </form>
          {search.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {submitted && !search.isFetching && (search.data?.length ?? 0) === 0 ? <p className="text-sm text-muted-foreground">No one matched “{submitted}”.</p> : null}
          <ul className="divide-y">
            {(search.data ?? []).map(u => (
              <li key={u.id} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{u.name || "Unnamed"} {u.role === "admin" ? <Badge className="ml-1">Admin</Badge> : null}{u.instructorApprovedAt ? <Badge variant="secondary" className="ml-1">Instructor</Badge> : null}</p>
                  <p className="truncate text-xs text-muted-foreground">{u.email || u.phone || `User ${u.id}`}</p>
                </div>
                {u.role !== "admin" ? (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Make ${u.name || u.email} a platform admin? They will have full admin access.`)) setAdmin.mutate({ userId: u.id, isAdmin: true }); }}>
                    <UserPlus className="mr-1 h-4 w-4" />Make admin
                  </Button>
                ) : null}
                {!u.instructorApprovedAt ? (
                  <Button size="sm" variant="outline" disabled={busy || !u.instructorCertifiedAt || !u.instructorNumber} title={!u.instructorCertifiedAt ? "Needs the Instructor Course certificate first" : undefined} onClick={() => approve.mutate({ userId: u.id, approved: true })}>
                    Approve instructor
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4" />Platform admins ({data?.admins.length ?? "…"})</CardTitle>
          <CardDescription>Admins can see and change everything on the platform. Keep this list short. There must always be at least one.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {(data?.admins ?? []).map(a => (
              <li key={a.id} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.name || "Unnamed"}{a.id === data?.currentUserId ? " (you)" : ""}</p>
                  <p className="truncate text-xs text-muted-foreground">{a.email || a.phone}</p>
                </div>
                {a.id !== data?.currentUserId ? (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Remove admin access for ${a.name || a.email}?`)) setAdmin.mutate({ userId: a.id, isAdmin: false }); }}>
                    <UserMinus className="mr-1 h-4 w-4" />Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Instructors ({data?.instructors.length ?? "…"})</CardTitle>
          <CardDescription>Approved instructors can be assigned to sessions. Tier moves provisional → qualified → lead instructor.</CardDescription>
        </CardHeader>
        <CardContent>
          {(data?.instructors.length ?? 0) === 0 ? <p className="text-sm text-muted-foreground">No instructors yet. Search above to approve someone who has completed the Instructor Course.</p> : null}
          <ul className="divide-y">
            {(data?.instructors ?? []).map(i => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{i.name || "Unnamed"} {i.instructorNumber ? <span className="text-xs text-muted-foreground">#{i.instructorNumber}</span> : null}</p>
                  <p className="truncate text-xs text-muted-foreground">{i.instructorApprovedAt ? "Approved" : i.instructorCertifiedAt ? "Certified, awaiting approval" : "Not yet certified"} · {i.email || i.phone}</p>
                </div>
                {i.instructorApprovedAt ? (
                  <Select value={i.instructorTier ?? ""} onValueChange={v => setTier.mutate({ userId: i.id, tier: v as (typeof TIERS)[number][0] })}>
                    <SelectTrigger className="h-9 w-44"><SelectValue placeholder="Set tier" /></SelectTrigger>
                    <SelectContent>{TIERS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                ) : null}
                {i.instructorApprovedAt ? (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Remove instructor approval for ${i.name || i.email}?`)) approve.mutate({ userId: i.id, approved: false }); }}>Remove approval</Button>
                ) : (
                  <Button size="sm" disabled={busy || !i.instructorCertifiedAt || !i.instructorNumber} onClick={() => approve.mutate({ userId: i.id, approved: true })}>Approve</Button>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
