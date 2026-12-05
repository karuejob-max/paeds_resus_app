import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { askReason } from "@/lib/ask-reason";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, ClipboardCheck, Siren, XCircle, ScanLine, Lightbulb, Users } from "lucide-react";
import { toast } from "sonner";
import { ERT_ROLES } from "@shared/duty-rota-ert";

const when = (v: Date | string | null | undefined) => (v ? new Date(v).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "Open-ended");
const hours = (s?: string | null, e?: string | null, off?: number | null) => (s && e ? `${s.slice(0, 5)}–${e.slice(0, 5)}${off === 1 ? " (+1 day)" : ""}` : "exact hours to be confirmed");
const decline = () => askReason("Why are you declining? This helps the institution arrange cover.", { title: "Decline this duty", confirmLabel: "Decline" });

const ROLE_HELP: Record<string, string> = {
  team_leader: "Leads the response, keeps the team calm and on task.",
  airway_lead: "Opens and protects the airway.",
  breathing_lead: "Supports breathing and ventilation.",
  circulation_lead: "Runs compressions and circulation support.",
  medications_lead: "Gets IV/IO access and prepares medicines.",
  documentation_lead: "Records what happens and when.",
  resus_recorder: "Keeps the timer and runs ResusGPS.",
  safety_observer: "Watches for safety issues and speaks up.",
  runner: "Fetches equipment and supplies.",
};

export default function UtlDutyAccept() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.institution.getMyProviderDutyAssignments.useQuery(undefined, { enabled: !!user, staleTime: 10_000 });
  const done = () => { void utils.institution.getMyProviderDutyAssignments.invalidate(); void utils.iers.getMyShiftReadiness.invalidate(); };
  const respondUtl = trpc.institution.respondToShiftUtlRoster.useMutation({
    onSuccess: (_r, v) => { toast.success(v.response === "accept" ? "Thank you. You are confirmed as the unit team leader for this shift." : "Your decline was recorded. The department will arrange cover."); done(); },
    onError: e => toast.error(e.message || "Could not record your response."),
  });
  const respondErtl = trpc.institution.respondToWeeklyErtlRotation.useMutation({
    onSuccess: (_r, v) => { toast.success(v.response === "accept" ? "Thank you. You are confirmed as ERT leader." : "Your decline was recorded."); done(); },
    onError: e => toast.error(e.message || "Could not record your response."),
  });

  const utl = [...(data?.utl ?? [])].sort((a, b) => new Date(a.shiftDate).getTime() - new Date(b.shiftDate).getTime());
  const pending = utl.filter(d => d.assignmentStatus === "pending_acceptance");
  const upcoming = utl.filter(d => d.assignmentStatus === "active");
  const ertlPending = (data?.ertl ?? []).filter((d: any) => d.assignmentStatus === "pending_acceptance" || d.status === "pending_acceptance");

  const Actions = ({ onAccept, onDecline, busy, label }: { onAccept: () => void; onDecline: () => void; busy: boolean; label: string }) => (
    <div className="mt-3 flex flex-wrap gap-2">
      <Button onClick={onAccept} disabled={busy}><CheckCircle2 className="mr-1.5 h-4 w-4" />{label}</Button>
      <Button variant="outline" onClick={onDecline} disabled={busy}><XCircle className="mr-1.5 h-4 w-4" />Decline with a reason</Button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:py-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">Your duty</p>
          <h1 className="text-2xl font-bold sm:text-3xl">Unit team leader (UTL) duty</h1>
          <p className="mt-1 text-muted-foreground">Please accept the duty, or decline with a reason so your department can find cover. A leader who has not accepted cannot lead.</p>
        </div>

        <Card id="accept" className="border-primary/40">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Waiting for your response</CardTitle>
            <CardDescription>{isLoading ? "Loading your duties…" : pending.length ? `${pending.length} duty${pending.length > 1 ? " duties" : ""} need your answer.` : "Nothing is waiting for your response."}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pending.map(d => (
              <div key={d.id} className="rounded-lg border bg-background p-4">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div>
                    <p className="font-semibold">{d.isShiftErtl ? "Shift ERT leader" : "Unit team leader"} · {d.departmentName ?? `Department ${d.departmentId}`}</p>
                    <p className="text-sm text-muted-foreground">{d.poleName ? `${d.poleName} · ` : ""}{when(d.shiftDate)} · {d.shiftType} · {hours(d.shiftStartTime, d.shiftEndTime, d.shiftEndDayOffset)}</p>
                  </div>
                  <Badge variant="secondary">Response required</Badge>
                </div>
                <Actions label="Accept this duty" busy={respondUtl.isPending} onAccept={() => respondUtl.mutate({ rosterId: d.id, response: "accept" })} onDecline={async () => { const reason = await decline(); if (reason) respondUtl.mutate({ rosterId: d.id, response: "decline", declineReason: reason }); }} />
              </div>
            ))}
            {ertlPending.map((d: any) => (
              <div key={`ertl-${d.id}`} className="rounded-lg border bg-background p-4">
                <p className="font-semibold">ERT leader (ERTL) rotation</p>
                <Actions label="Accept ERTL duty" busy={respondErtl.isPending} onAccept={() => respondErtl.mutate({ rotationId: d.id, response: "accept" })} onDecline={async () => { const reason = await decline(); if (reason) respondErtl.mutate({ rotationId: d.id, response: "decline", declineReason: reason }); }} />
              </div>
            ))}
            {!isLoading && upcoming.length > 0 && (
              <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
                <p className="font-semibold">Already accepted</p>
                <ul className="mt-1 list-disc pl-5">{upcoming.slice(0, 6).map(d => <li key={d.id}>{d.departmentName ?? `Department ${d.departmentId}`} · {when(d.shiftDate)} · {d.shiftType}</li>)}</ul>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Lightbulb className="h-5 w-5 text-amber-600" />What this role means</CardTitle>
            <CardDescription>The unit team leader (UTL) is the named leader for your unit on that shift. When an emergency is called, everyone should already know who leads. The role is for the shift and department assigned to you, and accepting it does not mean you are responding to a specific event.</CardDescription></CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">What is expected of you, step by step</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex gap-3"><span className="font-bold text-primary">1</span><div><p className="font-semibold">Accept or decline</p><p className="text-muted-foreground">Answer above. If you cannot work the shift, decline with a reason so cover can be arranged in time.</p></div></div>
            <div className="flex gap-3"><span className="font-bold text-primary">2</span><div>
              <p className="font-semibold">Start of shift: check readiness and the crash cart</p>
              <p className="text-muted-foreground">Confirm your shift&apos;s people, equipment, escalation route and handover. Then do the crash-cart check: seal intact; airways and ETT in paediatric and adult sizes; bag-valve-mask with reservoir in infant, paediatric and adult sizes; IO needles and driver; defibrillator pads and cables for paediatric and adult patients; and suction catheters in all sizes. Check only what is physically there; a missing item is recorded as a visible gap and is not a failure on your part.</p>
              <Button asChild size="sm" className="mt-2"><Link href="/my-shift?tab=readiness"><ClipboardCheck className="mr-1.5 h-4 w-4" />Open readiness and crash-cart check</Link></Button></div></div>
            <div className="flex gap-3"><span className="font-bold text-primary">3</span><div>
              <p className="font-semibold">During the shift: receive ERT activations</p>
              <p className="text-muted-foreground">When the hospital activates the emergency response team, you are notified. Open the live response, mark that you have received and acknowledged it, or decline if you cannot respond. Turn on your notification channels on My Shift so you are reached quickly. You can also scan the case QR shown in ResusGPS to link your arrival to the same case.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline"><Link href="/my-shift?tab=respond"><Siren className="mr-1.5 h-4 w-4" />Open live responses</Link></Button>
                <Button asChild size="sm" variant="outline"><Link href="/activation-scan"><ScanLine className="mr-1.5 h-4 w-4" />Scan case QR</Link></Button>
              </div></div></div>
            <div className="flex gap-3"><span className="font-bold text-primary">4</span><div>
              <p className="font-semibold">After an event: help the unit learn</p>
              <p className="text-muted-foreground">Record evidence and corrective actions without blame. Psychological safety is our first team rule. To report an event or near miss, start with the patient&apos;s age and we will take you to the right form.</p>
              <Button asChild size="sm" className="mt-2"><Link href="/report-event">Report an event or near miss</Link></Button>
              <Button asChild size="sm" variant="outline" className="mt-2"><Link href="/my-shift?tab=improve">Open improvement actions</Link></Button></div></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Users className="h-5 w-5 text-primary" />Your place in the emergency response team (ERT)</CardTitle>
            <CardDescription>The ERT is a small team with clear roles so nobody has to guess. The team leader is the ERTL; other members rotate through the roles below so everyone learns them.</CardDescription></CardHeader>
          <CardContent>
            <ul className="grid gap-2 sm:grid-cols-2">
              {ERT_ROLES.map(r => <li key={r.key} className="rounded-md border bg-background p-3 text-sm"><p className="font-semibold">{r.label}</p><p className="text-muted-foreground">{ROLE_HELP[r.key] ?? ""}</p></li>)}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">Your exact ERT role for a day is shown on My Shift under Team &amp; duties. Always follow your hospital protocols and senior clinical judgement.</p>
            <Button asChild variant="outline" className="mt-3"><Link href="/my-shift">Open my full shift page</Link></Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
