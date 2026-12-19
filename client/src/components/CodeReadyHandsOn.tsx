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

export function CodeReadyHandsOnCard() {
  const utils = trpc.useUtils();
  const q = trpc.codeReady.myHandsOnDay.useQuery(undefined, { retry: false });
  const [preferredDate, setDate] = useState("");
  const [venue, setVenue] = useState("");
  const [county, setCounty] = useState("");
  const [note, setNote] = useState("");
  const ask = trpc.codeReady.requestHandsOnDay.useMutation({ onSuccess: () => utils.codeReady.myHandsOnDay.invalidate() });
  const data = q.data;
  if (!data) return null;
  const day = data.day;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Hands-on day</CardTitle>
        <CardDescription>One day where your team can gather, with one instructor. Finish your online steps first.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {day?.status === "scheduled" ? (
          <p>Set for {day.scheduledFor ? new Date(day.scheduledFor).toLocaleString() : "a date to be confirmed"} at {day.venue}{day.instructorName ? ` with ${day.instructorName}` : ""}. Your instructor records a short video of your compressions and team run.</p>
        ) : day?.status === "requested" ? (
          <p>You asked for {day.preferredDate} at {day.venue}. We will confirm the date and instructor.</p>
        ) : day?.status === "completed" ? (
          <p>Your team's hands-on day is done.</p>
        ) : !data.ready ? (
          <p>The day is booked once at least 4 of your team have paid in full. {data.readyLine}</p>
        ) : !data.isOrganiser ? (
          <p>Your team organiser can now ask for the day.</p>
        ) : (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); ask.mutate({ preferredDate, venue: `${venue.trim()} (${county})`, note: note || undefined }); }}>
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
        )}
      </CardContent>
    </Card>
  );
}
