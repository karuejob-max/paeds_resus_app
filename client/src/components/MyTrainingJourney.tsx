import { CheckCircle2, Circle, LockKeyhole } from "lucide-react";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

/** At-a-glance view of where the learner is in each life support course, what to do today and what is left. */
export function MyTrainingJourney() {
  const { data, isLoading } = trpc.trainingJourney.getMine.useQuery(undefined, { retry: false });
  const ierp = trpc.ierp.getMyEnrollment.useQuery(undefined, { retry: false });
  // IERP interns have their own journey card.
  if (isLoading || ierp.isLoading || ierp.data || !data?.length) return null;
  const today = data.find(j => j.next);
  return (
    <Card className="md:col-span-3 border-indigo-200 bg-white shadow-sm" aria-label="My training journey">
      <CardHeader className="pb-2">
        <CardTitle className="text-slate-950">My training journey</CardTitle>
        {today?.next ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-indigo-50 p-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Today's priority</p>
              <p className="text-sm font-medium text-slate-900">{today.title}: {today.next.label}</p>
            </div>
            <Button asChild size="sm" className="bg-indigo-700 text-white hover:bg-indigo-800"><Link href={today.next.destination}>{today.next.label}</Link></Button>
          </div>
        ) : <p className="text-sm text-slate-600">Nothing needs you today. We will tell you when the next step opens.</p>}
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        {data.map(j => (
          <div key={j.course} className="space-y-3 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-slate-900">{j.title}</p>
              <Badge variant="secondary">{j.percentComplete}% complete</Badge>
            </div>
            <div role="progressbar" aria-valuenow={j.percentComplete} aria-valuemin={0} aria-valuemax={100} aria-label={`${j.title} progress`} className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-indigo-600" style={{ width: `${j.percentComplete}%` }} />
            </div>
            <ul className="space-y-1.5">
              {j.steps.map(step => (
                <li key={step.key} className="flex items-start gap-2 text-xs">
                  {step.status === "complete" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /> : step.status === "locked" ? <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />}
                  <span><span className="font-medium text-slate-900">{step.label}.</span> <span className="text-slate-600">{step.detail}</span></span>
                </li>
              ))}
            </ul>
            {j.next ? <Button asChild size="sm" variant="outline"><Link href={j.next.destination}>{j.next.label}</Link></Button> : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
