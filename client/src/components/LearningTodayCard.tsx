import { useMemo } from "react";
import { AlertCircle, CalendarClock, CheckCircle2, ClipboardCheck, FileText, Radio } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Today in Nairobi (UTC+3) as YYYY-MM-DD. */
function todayEat(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

type Item = {
  key: string;
  icon: typeof Radio;
  tone: string;
  title: string;
  detail: string;
  names: string[];
};

/**
 * Learning overview, first thing a role sees: what needs doing in CPD right now,
 * built from the sessions this person may run. Every item opens CPD sessions.
 */
export default function LearningTodayCard({
  institutionId,
  onOpenCpd,
  onNewSession,
}: {
  institutionId: number;
  onOpenCpd: () => void;
  onNewSession: () => void;
}) {
  const events = trpc.cpd.listEvents.useQuery({ institutionId }, { retry: false, staleTime: 30_000 });
  const queue = trpc.institutionLearning.listNckQueue.useQuery({ institutionId }, { retry: false, staleTime: 30_000 });

  const items = useMemo<Item[]>(() => {
    const rows = events.data ?? [];
    const today = todayEat();
    const weekAhead = addDays(today, 7);
    const monthBack = addDays(today, -30);
    const dateOf = (row: { eventDate: string }) => (/^\d{4}-\d{2}-\d{2}/.test(row.eventDate) ? row.eventDate.slice(0, 10) : null);
    const live = rows.filter(row => !["cancelled", "voided", "archived"].includes(row.lifecycleStatus ?? "") && !/\btest\b/i.test(row.name));
    const openNow = live.filter(row => row.isOpen && dateOf(row) === today);
    const awaitingVerification = live.filter(row => (row.attendeeCount ?? 0) > (row.verifiedAttendanceCount ?? 0));
    const upcoming = live.filter(row => {
      const d = dateOf(row);
      return d != null && d > today && d <= weekAhead;
    });
    const forNck = (council: string | null | undefined) => !council || /\bnck\b|nursing council/i.test(council);
    const nck = (queue.data ?? []).filter(row => !/\btest\b/i.test(row.name) && (row.eventDateAt ?? "") >= monthBack && forNck(row.approvingCouncil));
    // NCK is asked weekly, so an incomplete form only matters for the last fortnight; older sessions
    // (or ones that already carry a code, e.g. requested by email before the platform did it) are not a to-do.
    const fortnightBack = addDays(today, -14);
    const needsDetails = nck.filter(row => row.status === "needs_details" && !row.hasCode && (row.eventDateAt ?? "") >= fortnightBack);
    const awaitingCode = nck.filter(row => row.status === "awaiting_code");
    const unverifiedCount = awaitingVerification.reduce((sum, row) => sum + (row.attendeeCount - row.verifiedAttendanceCount), 0);
    const list: Item[] = [];
    if (openNow.length)
      list.push({ key: "open", icon: Radio, tone: "text-emerald-700", title: `${openNow.length} session${openNow.length === 1 ? "" : "s"} running today`, detail: "Each has its own QR code for check-in.", names: openNow.map(row => row.name) });
    if (unverifiedCount)
      list.push({ key: "verify", icon: ClipboardCheck, tone: "text-amber-700", title: `${unverifiedCount} attendance record${unverifiedCount === 1 ? "" : "s"} to verify`, detail: "Only verified attendees get certificates and the NCK code.", names: awaitingVerification.map(row => `${row.name} (${row.attendeeCount - row.verifiedAttendanceCount})`) });
    if (needsDetails.length)
      list.push({ key: "nck-details", icon: FileText, tone: "text-amber-700", title: `${needsDetails.length} NCK form${needsDetails.length === 1 ? "" : "s"} incomplete`, detail: "Complete the NCK details so the code can be requested.", names: needsDetails.map(row => row.name) });
    if (awaitingCode.length)
      list.push({ key: "nck-code", icon: AlertCircle, tone: "text-violet-700", title: `${awaitingCode.length} waiting for an NCK code`, detail: "Record the code and claim-by date when NCK replies; attendees are told automatically.", names: awaitingCode.map(row => row.name) });
    if (upcoming.length)
      list.push({ key: "upcoming", icon: CalendarClock, tone: "text-blue-700", title: `${upcoming.length} session${upcoming.length === 1 ? "" : "s"} in the next 7 days`, detail: "Check presenters and NCK details are complete before the day.", names: upcoming.map(row => `${row.name} · ${row.eventDate}`) });
    return list;
  }, [events.data, queue.data]);

  const loading = events.isLoading || queue.isLoading;
  const unavailable = events.isError && queue.isError;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-base">Learning today</CardTitle>
          <CardDescription>What needs you in the institution's CPD right now. Any role that runs sessions can run them for any department.</CardDescription>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" onClick={onNewSession}>New session</Button>
          <Button size="sm" variant="outline" onClick={onOpenCpd}>All sessions</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : unavailable ? (
          <p className="text-sm text-muted-foreground">CPD activity is shown to the roles that run CPD sessions.</p>
        ) : items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> Nothing waiting. Attendance is verified and every recent session has its NCK details.
          </p>
        ) : (
          items.map(item => (
            <button
              key={item.key}
              type="button"
              onClick={onOpenCpd}
              className="flex w-full items-start gap-3 rounded-lg border p-3 text-left hover:bg-muted/40"
            >
              <item.icon className={`mt-0.5 h-5 w-5 shrink-0 ${item.tone}`} />
              <span className="min-w-0">
                <span className="block font-medium">{item.title}</span>
                <span className="block text-xs text-muted-foreground">{item.detail}</span>
                <span className="mt-1 block truncate text-xs text-muted-foreground">{item.names.slice(0, 3).join(" · ")}{item.names.length > 3 ? ` · +${item.names.length - 3} more` : ""}</span>
              </span>
            </button>
          ))
        )}
      </CardContent>
    </Card>
  );
}
