import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

/** Admin: confirm hands-on days, lift review holds and record instructor pay sent by hand. */
export function CodeReadyHandsOnAdmin() {
  const utils = trpc.useUtils();
  const q = trpc.codeReady.adminHandsOn.useQuery(undefined, { retry: false });
  const [teamId, setTeamId] = useState("");
  const [instructorId, setInstructorId] = useState("");
  const [when, setWhen] = useState("");
  const [venue, setVenue] = useState("");
  const refresh = () => utils.codeReady.adminHandsOn.invalidate();
  const schedule = trpc.codeReady.adminScheduleDay.useMutation({ onSuccess: refresh });
  const status = trpc.codeReady.adminSetDayStatus.useMutation({ onSuccess: refresh });
  const paid = trpc.codeReady.adminMarkInstructorPaid.useMutation({ onSuccess: refresh });
  const lift = trpc.codeReady.adminLiftHold.useMutation({ onSuccess: refresh });
  if (!q.data) return q.error ? <p className="text-sm text-destructive">{q.error.message}</p> : null;
  const { days, teams, instructors, holds, pay } = q.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Hands-on days</CardTitle>
        <CardDescription>
          Confirm a team's date and instructor. Scheduling here also works for a team with fewer than 4 paid, for a test run.{" "}
          <a className="underline" href="/code-ready/instructor">Instructor page and reviews</a>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {days.map((d: any) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
            <span>{d.teamName}: {d.status}. {d.status === "requested" ? `Asked for ${d.preferredDate} at ${d.venue}. ${d.note ?? ""}` : `${d.scheduledFor ? new Date(d.scheduledFor).toLocaleString() : ""} at ${d.venue} with ${d.instructorName ?? "no instructor"}`}</span>
            <span className="flex gap-2">
              {d.status === "requested" ? <Button size="sm" variant="outline" onClick={() => { setTeamId(String(d.teamId)); setVenue(d.venue ?? ""); setWhen(d.preferredDate ? `${d.preferredDate}T09:00` : ""); }}>Fill in below</Button> : null}
              {d.status === "scheduled" ? <Button size="sm" variant="outline" onClick={() => status.mutate({ dayId: d.id, status: "completed" })}>Close day</Button> : null}
              {d.status !== "completed" ? <Button size="sm" variant="ghost" onClick={() => status.mutate({ dayId: d.id, status: "cancelled" })}>Cancel</Button> : null}
            </span>
          </div>
        ))}
        <form className="grid gap-2 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); schedule.mutate({ teamId: Number(teamId), instructorUserId: Number(instructorId), scheduledFor: new Date(when), venue }); }}>
          <select aria-label="Team" required className="h-9 rounded border bg-background px-2" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="">Team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select aria-label="Instructor" required className="h-9 rounded border bg-background px-2" value={instructorId} onChange={(e) => setInstructorId(e.target.value)}>
            <option value="">Instructor</option>{instructors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
          <Input aria-label="Date and time" type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} />
          <Input aria-label="Venue" required minLength={3} placeholder="Venue" value={venue} onChange={(e) => setVenue(e.target.value)} />
          <Button type="submit" disabled={schedule.isPending}>Confirm day</Button>
        </form>
        {pay.map((p) => (
          <div key={p.instructorUserId} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
            <span>Owed to {p.name}: KES {p.amountKes.toLocaleString("en-KE")} for {p.learners} learner(s)</span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" disabled={paid.isPending} onClick={() => window.confirm(`Have you sent ${p.name} KES ${p.amountKes.toLocaleString("en-KE")}? This only records it.`) && paid.mutate({ instructorUserId: p.instructorUserId, upToResultId: p.upToResultId })}>I have paid this</Button>
            </span>
          </div>
        ))}
        {holds.map((h) => (
          <div key={h.instructorUserId} className="flex flex-wrap items-center justify-between gap-2 rounded border border-destructive p-2">
            <span>{h.name} cannot sign off: a reviewed day failed.</span>
            <Button size="sm" variant="outline" onClick={() => lift.mutate({ instructorUserId: h.instructorUserId })}>Retrained: lift hold</Button>
          </div>
        ))}
        {[schedule.error, status.error, paid.error, lift.error].filter(Boolean).map((e, i) => <p key={i} className="text-destructive" role="alert">{e!.message}</p>)}
      </CardContent>
    </Card>
  );
}
