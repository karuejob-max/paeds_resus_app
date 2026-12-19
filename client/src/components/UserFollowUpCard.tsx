import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CalendarCheck, Loader2, MailCheck } from "lucide-react";

const COURSE: Record<string, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };
const STAGE: Record<string, string> = { phase_1: "Phase 1", phase_2: "Phase 2", phase_3: "Phase 3", final_exam: "Final exam" };
const fmt = (d: unknown) => (d ? new Date(d as string).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" }) : "–");

/** User 360: hands-on bookings, Phase 3 days asked for, what we have sent them, what they switched off, exam attempts. */
export function UserFollowUpCard({ userId }: { userId: number }) {
  const q = trpc.lifeSupportProgress.adminUserFollowUp.useQuery({ userId }, { retry: false, staleTime: 15_000 });
  if (q.isLoading) return <Card><CardContent className="flex items-center gap-2 p-5 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading bookings and messages…</CardContent></Card>;
  if (!q.data) return null;
  const d = q.data;
  const off = [!d.emailSettings.email && "all email", !d.emailSettings.courseUpdates && "course updates (next-step reminders)", !d.emailSettings.achievements && "achievements (stage emails)"].filter(Boolean);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><CalendarCheck className="h-5 w-5 text-teal-700" />Hands-on sessions and Phase 3 days</CardTitle><CardDescription>Bookings, and the days the learner said they could attend.</CardDescription></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {d.bookings.length === 0 ? <p className="text-slate-500">No hands-on or simulation session booked.</p> : d.bookings.map(b => (
            <div key={b.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 p-3">
              <div><p className="font-semibold text-slate-900">{COURSE[b.course] ?? b.course} · {fmt(b.sessionDate)}{b.startTime ? ` ${b.startTime}` : ""}</p><p className="text-xs text-slate-500">{b.trainingType.replace("_", "-")} · {b.location || "Location not recorded"} · booked {fmt(b.bookedAt)}</p></div>
              <div className="flex gap-1"><Badge variant="outline">{b.status}</Badge>{b.sessionStatus !== "scheduled" ? <Badge variant="secondary">{b.sessionStatus}</Badge> : null}</div>
            </div>
          ))}
          {d.phase3Request && d.phase3Request.status === "open" ? (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
              <p className="font-semibold text-slate-900">Phase 3 days asked for ({d.phase3Request.courses.map(c => COURSE[c] ?? c).join(", ")}, {d.phase3Request.timePref === "any" ? "any time" : d.phase3Request.timePref})</p>
              <p className="mt-1 text-xs text-slate-600">{d.phase3Request.dates.map(x => fmt(`${x}T12:00:00+03:00`)).join(", ")}</p>
              {d.phase3Request.note ? <p className="mt-1 text-xs text-slate-600">Note: {d.phase3Request.note}</p> : null}
            </div>
          ) : <p className="text-slate-500">No Phase 3 days asked for.</p>}
          {d.examAttempts.length ? (
            <div><p className="font-medium text-slate-900">Life Support exam attempts</p>{d.examAttempts.map((e, i) => <p key={i} className="text-xs text-slate-600">{COURSE[e.course] ?? e.course} · {fmt(e.startedAt)} · {e.submittedAt ? `${e.score}% ${e.passed ? "passed" : "not passed"}` : "not submitted"}</p>)}</div>
          ) : null}
          {d.lastActivity.length ? <p className="text-xs text-slate-500">Last course activity: {d.lastActivity.map(a => `${COURSE[a.course] ?? a.course} ${fmt(a.lastActivityAt)}`).join(" · ")}</p> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><MailCheck className="h-5 w-5 text-teal-700" />Messages we have sent</CardTitle><CardDescription>{off.length ? `Switched off: ${off.join(", ")}.` : "All email notifications are on."}</CardDescription></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {d.stageEmails.length ? <p className="text-xs text-slate-600">Stages congratulated: {d.stageEmails.filter(s => s.sentAt).map(s => `${COURSE[s.course] ?? s.course} ${STAGE[s.stage] ?? s.stage} (${fmt(s.sentAt)})`).join(", ") || "none yet"}</p> : null}
          {d.messages.length === 0 ? <p className="text-slate-500">No in-app notifications yet.</p> : d.messages.map((m, i) => (
            <div key={i} className="flex items-start justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
              <div><p className="text-slate-900">{m.title}</p><p className="text-xs text-slate-500">{m.type} · {fmt(m.createdAt)}</p></div>
              <Badge variant={m.read ? "secondary" : "outline"}>{m.read ? "read" : "unread"}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
