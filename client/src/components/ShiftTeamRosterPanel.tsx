import { CheckCircle2, Clock3, Users, XCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { assignmentLabel, groupAssignmentsByProvider } from "@/components/ProviderIersShiftTeamCard";

function statusOf(status: string): { label: string; className: string; icon: "ok" | "wait" | "no" } {
  if (status === "accepted") return { label: "Accepted", className: "border-emerald-200 bg-emerald-50 text-emerald-800", icon: "ok" };
  if (status === "declined") return { label: "Declined", className: "border-red-200 bg-red-50 text-red-800", icon: "no" };
  return { label: "Not yet accepted", className: "border-amber-200 bg-amber-50 text-amber-800", icon: "wait" };
}

/** Read-only: everyone on the shift's emergency team, their roles and whether they have accepted, so the team can hold each other accountable. */
export default function ShiftTeamRosterPanel() {
  const teamsQuery = trpc.iersShiftTeam.listMyShiftTeams.useQuery({ horizonDays: 1 }, { staleTime: 60_000, refetchOnWindowFocus: false });
  const teams = teamsQuery.data ?? [];
  if (teamsQuery.isLoading || teamsQuery.isError || teams.length === 0) return null;
  return (
    <Card className="border-teal-200 overflow-hidden">
      <CardHeader className="border-b border-teal-100 bg-teal-50 pb-3">
        <CardTitle className="flex items-center gap-2 text-base text-teal-950"><Users className="h-5 w-5" />Who is on this shift</CardTitle>
        <CardDescription className="text-teal-900/75">The ERTL, UTL and ERT members for your shift, with their roles. Know who has accepted and who has not, and follow up with each other.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 p-4">
        {teams.map((team) => {
          const people = groupAssignmentsByProvider(team.assignments.filter((a) => !["superseded", "expired", "ended"].includes(a.assignmentStatus)));
          const accepted = people.filter((group) => group.every((a) => a.assignmentStatus === "accepted")).length;
          return (
            <div key={team.teamId} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">{team.poleName} · {new Date(team.shiftDate).toLocaleDateString()} · {team.shiftType}</p>
                <span className="text-xs text-slate-600">{accepted} of {people.length} accepted</span>
              </div>
              {people.length === 0 ? <p className="text-xs text-slate-600">No one has been assigned to this team yet.</p> : (
                <ul className="space-y-1.5">
                  {people.map((group) => {
                    const lead = group[0];
                    const allAccepted = group.every((a) => a.assignmentStatus === "accepted");
                    const declined = group.some((a) => a.assignmentStatus === "declined");
                    const st = statusOf(declined ? "declined" : allAccepted ? "accepted" : "pending");
                    return (
                      <li key={lead.providerUserId} className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm ${lead.isCurrentUser ? "border-rose-300 bg-rose-50/60" : "bg-white"}`}>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">{lead.providerName}{lead.isCurrentUser ? " (you)" : ""}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {group.map((a) => <Badge key={a.id} variant={a.roleScope === "ertl" ? "default" : "outline"} className="whitespace-normal text-left text-[11px]">{assignmentLabel(a)}</Badge>)}
                          </div>
                        </div>
                        <Badge variant="outline" className={`gap-1 ${st.className}`}>
                          {st.icon === "ok" ? <CheckCircle2 className="h-3 w-3" /> : st.icon === "no" ? <XCircle className="h-3 w-3" /> : <Clock3 className="h-3 w-3" />}{st.label}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
