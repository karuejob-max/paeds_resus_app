import { AlertCircle, CheckCircle2, Clock3, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const GAP_LABELS: Record<string, string> = {
  no_team: "No published team",
  no_ertl: "No ERTL",
  ertl_pending: "ERTL acceptance pending",
  ertl_declined: "ERTL declined",
  no_utl: "No UTL",
  utl_pending: "UTL acceptance pending",
  utl_declined: "UTL declined",
  ert_member_gaps: "ERT member coverage incomplete",
};

function dateLabel(value: string | Date) {
  return new Date(value).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function statusLabel(value: { status: string; name?: string | null }) {
  if (value.status === "accepted") return value.name ? `Accepted — ${value.name}` : "Accepted";
  if (value.status === "pending") return "Acceptance pending";
  if (value.status === "declined") return "Declined";
  return "Missing";
}

export function IersCoverageOrientationPanel({ institutionId }: { institutionId: number }) {
  const coverage = trpc.iersShiftTeam.readinessCoverage.useQuery({ institutionId, horizonDays: 7 });
  if (coverage.isLoading) {
    return <Card><CardContent className="py-6 text-sm text-muted-foreground">Loading pole coverage…</CardContent></Card>;
  }
  if (coverage.isError || !coverage.data) return null;

  const poles = coverage.data.poles;
  const shiftCount = poles.reduce((total, pole) => total + pole.shifts.length, 0);
  const gapCount = poles.reduce((total, pole) => total + pole.shifts.reduce((count, shift) => count + shift.gaps.length, 0), 0);
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" />Emergency team coverage</CardTitle>
        <CardDescription>
          Published and active ERTL, UTL, and ERT member assignments for the previous day and next 7 days. This is an operational coverage view, not a competence or accreditation judgement.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge variant="outline">{poles.length} pole{poles.length === 1 ? "" : "s"}</Badge>
          <Badge variant="outline">{shiftCount} shift team{shiftCount === 1 ? "" : "s"}</Badge>
          <Badge variant={gapCount > 0 ? "destructive" : "outline"}>{gapCount} coverage gap{gapCount === 1 ? "" : "s"}</Badge>
        </div>
        {poles.length === 0 ? <p className="text-sm text-muted-foreground">No operational pole is currently within your authorised scope.</p> : null}
        {poles.map((pole) => (
          <section key={pole.poleId} className="rounded-lg border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold">{pole.poleName}</h3>
                <p className="text-xs text-muted-foreground">{pole.departments.map((department) => department.name).join(", ") || "No linked department in scope"}</p>
              </div>
              {pole.shifts.length === 0 ? <Badge variant="destructive"><AlertCircle className="mr-1 h-3 w-3" />No recent published coverage</Badge> : null}
            </div>
            <div className="space-y-2">
              {pole.shifts.map((shift) => (
                <div key={shift.teamId} className="rounded border bg-muted/20 p-3 text-sm">
                  <div className="mb-2 flex flex-wrap items-center gap-2 font-medium">
                    <span>{dateLabel(shift.shiftDate)}</span><span>·</span><span className="capitalize">{shift.shiftType}</span>
                    {shift.teamState === "current" ? <Badge className="bg-emerald-600"><CheckCircle2 className="mr-1 h-3 w-3" />Current</Badge> : <Badge variant="outline"><Clock3 className="mr-1 h-3 w-3" />{shift.teamState}</Badge>}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div><span className="text-xs text-muted-foreground">ERTL</span><div>{statusLabel(shift.ertl)}</div></div>
                    <div><span className="text-xs text-muted-foreground">UTL</span><div>{statusLabel(shift.utl)}</div></div>
                    <div><span className="text-xs text-muted-foreground">ERT members</span><div>{shift.ertMembers.accepted} accepted · {shift.ertMembers.pending} pending · {shift.ertMembers.declined} declined</div></div>
                  </div>
                  {shift.gaps.length > 0 ? <div className="mt-2 flex flex-wrap gap-1">{shift.gaps.map((gap) => <Badge key={gap} variant="destructive" className="font-normal">{GAP_LABELS[gap] ?? gap}</Badge>)}</div> : <p className="mt-2 text-xs text-emerald-700">No recorded assignment gap for this published team.</p>}
                </div>
              ))}
            </div>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
