import { useAuth } from "@/_core/hooks/useAuth";
import { askReason } from "@/lib/ask-reason";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CalendarClock, CheckCircle2, ClipboardCheck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDutyDate } from "@/lib/format-duty-date";

function formatShiftInterval(start?: string | null, end?: string | null, offset?: number | null) {
  if (!start || !end) return "Exact hours pending";
  return `${start.slice(0, 5)}–${end.slice(0, 5)}${offset === 1 ? " (+1 day)" : ""}`;
}

/**
 * Top of My Shift: the dated duty that needs a yes or no, so the person never has to hunt for it.
 * Reminders link here. After accepting, one tap goes to the readiness check.
 */
export default function ProviderDutyAcceptCard({ onOpenReadiness, institutionId }: { onOpenReadiness: () => void; institutionId?: number }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const { data } = trpc.institution.getMyProviderDutyAssignments.useQuery(undefined, { enabled: !!user, staleTime: 15_000 });
  const refresh = () => {
    void utils.institution.getMyProviderDutyAssignments.invalidate();
    void utils.iers.getMyShiftReadiness.invalidate();
    void utils.iersShiftTeam.listMyShiftTeams.invalidate();
  };
  const respondUtl = trpc.institution.respondToShiftUtlRoster.useMutation({
    onSuccess: (_r, vars) => { toast.success(vars.response === "accept" ? "Duty accepted. Thank you." : "Your response was recorded."); refresh(); },
    onError: (error) => toast.error(error.message || "Could not record your response."),
  });
  const respondErtl = trpc.institution.respondToWeeklyErtlRotation.useMutation({
    onSuccess: (_r, vars) => { toast.success(vars.response === "accept" ? "Duty accepted. Thank you." : "Your response was recorded."); refresh(); },
    onError: (error) => toast.error(error.message || "Could not record your response."),
  });
  const decline = () => askReason("Why are you declining? This helps the institution arrange cover.", { title: "Decline this duty", confirmLabel: "Decline" });

  // In an institution's member workspace only that hospital's duties are shown; the individual portal shows all.
  const atThisHospital = (row: { institutionId: number }) => institutionId == null || row.institutionId === institutionId;
  const pendingUtl = (data?.utl ?? []).filter((d) => d.assignmentStatus === "pending_acceptance" && atThisHospital(d));
  const pendingErtl = (data?.ertl ?? []).filter((d) => d.assignmentStatus === "pending_acceptance" && atThisHospital(d));
  const acceptedNext = data?.nextUtl && data.nextUtl.assignmentStatus === "active" && !data.nextUtl.readinessSignOffAt && atThisHospital(data.nextUtl) ? data.nextUtl : null;
  if (!pendingUtl.length && !pendingErtl.length && !acceptedNext) return null;
  const busy = respondUtl.isPending || respondErtl.isPending;

  return (
    <div id="focus-duty" className="space-y-3">
      {pendingUtl.map((d) => (
        <Card key={`utl-${d.id}`} className="border-amber-300 bg-amber-50/60">
          <CardContent className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-950"><CalendarClock className="h-4 w-4" />{d.isShiftErtl ? "Shift ERTL" : "Unit Team Leader (UTL)"} · {d.departmentName ?? `Department ${d.departmentId}`}</p>
                <p className="mt-1 text-xs text-amber-900/80">{formatDutyDate(d.shiftDate)} · {d.shiftType} · {formatShiftInterval(d.shiftStartTime, d.shiftEndTime, d.shiftEndDayOffset)}</p>
              </div>
              <Badge variant="secondary">Response needed</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => respondUtl.mutate({ rosterId: d.id, response: "accept" })}><CheckCircle2 className="mr-1.5 h-4 w-4" />Accept UTL duty</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={async () => { const reason = await decline(); if (reason) respondUtl.mutate({ rosterId: d.id, response: "decline", declineReason: reason }); }}><XCircle className="mr-1.5 h-4 w-4" />Decline</Button>
            </div>
          </CardContent>
        </Card>
      ))}
      {pendingErtl.map((d) => (
        <Card key={`ertl-${d.id}`} className="border-amber-300 bg-amber-50/60">
          <CardContent className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-950"><CalendarClock className="h-4 w-4" />Emergency Response Team Leader (ERTL) · {d.departmentName ?? `Department ${d.departmentId}`}</p>
                <p className="mt-1 text-xs text-amber-900/80">{formatDutyDate(d.startDate)} – {formatDutyDate(d.endDate)}</p>
              </div>
              <Badge variant="secondary">Response needed</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => respondErtl.mutate({ rotationId: d.id, response: "accept" })}><CheckCircle2 className="mr-1.5 h-4 w-4" />Accept ERTL duty</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={async () => { const reason = await decline(); if (reason) respondErtl.mutate({ rotationId: d.id, response: "decline", declineReason: reason }); }}><XCircle className="mr-1.5 h-4 w-4" />Decline</Button>
            </div>
          </CardContent>
        </Card>
      ))}
      {acceptedNext && !pendingUtl.length && (
        <Card className="border-emerald-200 bg-emerald-50/50">
          <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-emerald-950"><span className="font-semibold">You are UTL</span> · {acceptedNext.departmentName ?? ""} · {formatDutyDate(acceptedNext.shiftDate)} · {formatShiftInterval(acceptedNext.shiftStartTime, acceptedNext.shiftEndTime, acceptedNext.shiftEndDayOffset)}</p>
            <Button size="sm" variant="outline" onClick={onOpenReadiness}><ClipboardCheck className="mr-1.5 h-4 w-4" />Shift readiness</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
