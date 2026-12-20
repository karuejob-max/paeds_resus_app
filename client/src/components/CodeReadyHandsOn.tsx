import { KENYA_COUNTIES } from "@shared/kenya-counties";
import { useState } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

/** What the learner has finished, with a link to the next thing to do. */
export function CodeReadyStepsCard() {
  const steps = trpc.codeReady.mySteps.useQuery(undefined, { retry: false });
  if (!steps.data?.length) return null;
  const next = steps.data.find((s) => !s.done && s.key !== "hands-on")?.key;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Your steps</CardTitle>
        <CardDescription>Each one opens when its payment and the step before it are done.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1 text-sm">
          {steps.data.map((s) => (
            <li key={s.key} className="flex min-h-9 items-center gap-2">
              {s.done ? <CheckCircle2 className="h-4 w-4 text-primary" aria-label="Done" /> : <Circle className="h-4 w-4 text-muted-foreground" aria-label="Not done" />}
              <a className={`underline ${s.key === next ? "font-semibold" : ""}`} href={s.href}>{s.label}</a>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

const dayText = (d: string | Date | null) => (d ? new Date(d).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" }) : "a date to be confirmed");
const dateOnly = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });

export function CodeReadyHandsOnCard() {
  const utils = trpc.useUtils();
  const q = trpc.codeReady.myHandsOnDay.useQuery(undefined, { retry: false });
  const [preferredDate, setDate] = useState("");
  const [venue, setVenue] = useState("");
  const [county, setCounty] = useState("");
  const [note, setNote] = useState("");
  const refresh = () => Promise.all([utils.codeReady.myHandsOnDay.invalidate(), utils.codeReady.me.invalidate()]);
  const ask = trpc.codeReady.requestHandsOnDay.useMutation({ onSuccess: refresh });
  const join = trpc.codeReady.joinHandsOnDay.useMutation({ onSuccess: refresh });
  const leave = trpc.codeReady.leaveHandsOnDay.useMutation({ onSuccess: refresh });
  const data = q.data;
  if (!data) return null;
  const day = data.day;
  const blsOnly = data.track === "bls_only";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Hands-on day</CardTitle>
        <CardDescription>
          {blsOnly ? "One day with an instructor. You join the BLS station of a scheduled Code Ready hands-on day." : "One day with an instructor. A team is welcome, but you can book it on your own."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {day?.status === "scheduled" ? (
          <>
            <p>Set for {dayText(day.scheduledFor)} at {day.venue}{day.instructorName ? ` with ${day.instructorName}` : ""}. Your instructor records a short video of your {blsOnly ? "compressions" : "compressions and team run"}.</p>
            {data.isGuest ? <Button size="sm" variant="outline" disabled={leave.isPending} onClick={() => leave.mutate()}>Leave this day</Button> : null}
            {leave.error ? <p className="text-destructive" role="alert">{leave.error.message}</p> : null}
          </>
        ) : day?.status === "requested" ? (
          <p>You asked for {day.preferredDate} at {day.venue}. We will confirm the date and instructor.</p>
        ) : day?.status === "completed" ? (
          <p>Your hands-on day is done.</p>
        ) : !data.ready ? (
          <p data-testid="hands-on-locked">{data.readyLine}</p>
        ) : (
          <>
            {!blsOnly && data.isOrganiser ? (
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); ask.mutate({ preferredDate, venue: `${venue.trim()} (${county})`, note: note || undefined }); }}>
                <p>Ask for a day{data.hasTeam ? " for your team" : ""}. You do not need other people to pay first.</p>
                <div><Label htmlFor="day-date">Preferred date</Label><Input id="day-date" type="date" required value={preferredDate} onChange={(e) => setDate(e.target.value)} /></div>
                <div><Label htmlFor="day-venue">Where</Label><Input id="day-venue" required minLength={3} value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Hospital or hall, and room" /></div>
                <div><Label htmlFor="day-county">County</Label>
                  <select id="day-county" required className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={county} onChange={(e) => setCounty(e.target.value)}>
                    <option value="">Choose the county</option>
                    {KENYA_COUNTIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select></div>
                <div><Label htmlFor="day-note">Anything else (manikin, times)</Label><Input id="day-note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
                <Button type="submit" disabled={ask.isPending}>Ask for this day</Button>
                {ask.error ? <p className="text-destructive" role="alert">{ask.error.message}</p> : null}
              </form>
            ) : !blsOnly ? <p>Your team organiser can ask for the team's day, or you can join a day that is already scheduled.</p> : null}
            <div className="space-y-1" data-testid="joinable-days">
              <p className="font-medium">{blsOnly ? "Scheduled days you can join" : "Or join a day that is already scheduled"}</p>
              {data.joinable.length ? data.joinable.map((d) => (
                <div key={d.dayId} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                  <span>{dayText(d.scheduledFor)}{d.venue ? `, ${d.venue}` : ""}</span>
                  <Button size="sm" variant="outline" disabled={join.isPending} onClick={() => join.mutate({ dayId: d.dayId })}>Join this day</Button>
                </div>
              )) : <p className="text-muted-foreground">No day is scheduled yet. Days appear here as soon as they are set.</p>}
              {join.error ? <p className="text-destructive" role="alert">{join.error.message}</p> : null}
            </div>
          </>
        )}
        {data.cardPaidBy ? <p>For your AHA card, the full fee for your bundle must be in by {dateOnly(data.cardPaidBy)}. The card is issued only after you pass the AHA skills test.</p> : null}
      </CardContent>
    </Card>
  );
}
