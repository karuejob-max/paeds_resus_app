import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight, CalendarClock } from "lucide-react";
import { cpdEventTypeLabel } from "@shared/cpd-session-list";

function niceDate(iso: string, today: string): string {
  if (iso === today) return "Today";
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/**
 * The learner's view of their hospital's CPD: what's coming in the next two weeks, a
 * register button on the day, and the way into My CPD (points, certificates, NCK codes).
 */
export function MyHospitalCpdCard() {
  const [, setLocation] = useLocation();
  const upcoming = trpc.cpd.myUpcomingSessions.useQuery(undefined, { retry: false, staleTime: 60_000 });
  const certificates = trpc.cpd.myCertificates.useQuery(undefined, { retry: false, staleTime: 60_000 });
  const sessions = upcoming.data?.sessions ?? [];
  const today = upcoming.data?.today ?? "";
  const records: any[] = (certificates.data as any)?.records ?? [];
  if (!upcoming.isSuccess && !certificates.isSuccess) return null;
  if (sessions.length === 0 && records.length === 0) return null;
  const readyToClaim = records.filter(r => r.attendanceStatus === "attendance_verified" && r.cpdCode && (!r.nckClaimByDate || r.nckClaimByDate >= today)).length;

  return (
    <Card className="border-blue-200 bg-blue-50/30">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="h-5 w-5 text-blue-700" />Your hospital's CPD</CardTitle>
        <CardDescription>CNEs and departmental sessions in the next two weeks. Register on the day to have your attendance and points recorded.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {readyToClaim > 0 ? (
          <button type="button" onClick={() => setLocation("/my-cpd")} className="flex w-full items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-left text-sm font-medium text-emerald-900">
            <span>{readyToClaim} NCK code{readyToClaim === 1 ? "" : "s"} ready to claim</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : null}
        {sessions.length ? (
          <ul className="space-y-2">
            {sessions.slice(0, 5).map(s => (
              <li key={s.id} className="rounded-lg border bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{s.name}</p>
                  <Badge variant="outline" className="shrink-0 text-[10px]">{cpdEventTypeLabel(s.eventType)}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {niceDate(s.eventDate, today)}{s.startTime ? ` · ${s.startTime}${s.endTime ? `–${s.endTime}` : ""}` : ""}{s.venue ? ` · ${s.venue}` : s.departmentName ? ` · ${s.departmentName}` : ""}
                </p>
                <p className="text-xs text-slate-500">{[s.presenterName, s.institutionName, s.cpdPoints ? `${Number(s.cpdPoints)} pt${Number(s.cpdPoints) === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}</p>
                {s.registered ? (
                  <p className="mt-2 text-xs font-medium text-emerald-700">You're registered</p>
                ) : s.canRegisterNow ? (
                  <Button size="sm" className="mt-2 w-full" onClick={() => setLocation(`/cpd/register/${s.institutionId}?eventId=${s.id}`)}>Register attendance</Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No sessions scheduled at your hospital in the next two weeks.</p>
        )}
        <Button type="button" variant="outline" className="w-full justify-between" onClick={() => setLocation("/my-cpd")}>My CPD: points, certificates and NCK codes <ArrowRight className="h-4 w-4" /></Button>
      </CardContent>
    </Card>
  );
}
