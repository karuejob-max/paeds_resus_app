import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Circle, HeartPulse } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import type { AdminCourseJourneyView } from "@shared/admin-life-support-journey";

type CourseView = AdminCourseJourneyView;

function when(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function Tick({ met }: { met: boolean }) {
  return met ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Met" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-label="Not met" />;
}

function headline(view: CourseView): { text: string; tone: "default" | "secondary" | "outline" } {
  if (view.phase3Complete) return { text: "Phase 3 done", tone: "default" };
  if (view.phase3Ready) return { text: "Ready for Phase 3", tone: "default" };
  if (view.phase2.complete) return { text: "Phase 2 done", tone: "secondary" };
  return { text: "In progress", tone: "outline" };
}

const SOURCE: Record<string, string> = {
  simulations: "cleared in simulations",
  recorded_by_instructor: "recorded by an instructor",
  signed_off_before_phase2: "signed off before Phase 2 existed",
};

function CourseRow({ view }: { view: CourseView }) {
  const [open, setOpen] = useState(false);
  const status = headline(view);
  const unmet = view.phase3Checks.filter((check) => !check.met);
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-900">{view.title} <span className="font-normal text-slate-500">· {view.percentComplete}%</span></p>
        <Badge variant={status.tone}>{status.text}</Badge>
      </div>
      <div className="mt-2 grid gap-1 text-sm sm:grid-cols-4">
        {view.steps.map((step) => (
          <div key={step.key} className="flex items-start gap-1.5"><Tick met={step.status === "complete"} /><span><span className="font-medium text-slate-800">{step.label}</span><span className="block text-xs text-slate-500">{step.detail}</span></span></div>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-600">
        {view.simulations.passedRuns} of {view.simulations.runs} simulation runs passed{view.simulations.lastRunAt ? `, last on ${when(view.simulations.lastRunAt)}` : ""}
        {view.simulations.rolesRequired ? ` · ${view.simulations.rolesPassed} of ${view.simulations.rolesRequired} code-team roles` : ""}
        {view.phase2.complete && view.phase2.source ? ` · Phase 2 ${SOURCE[view.phase2.source] ?? ""}` : ""}
      </p>
      <p className="mt-1 text-xs text-slate-600">Access: {view.access.label}{view.access.detail ? ` (${view.access.detail})` : ""} · Final exam: {view.finalExam.label}{view.finalExam.detail ? ` (${view.finalExam.detail})` : ""}</p>
      {unmet.length ? (
        <ul className="mt-2 space-y-1 text-sm">
          {unmet.map((check) => <li key={check.key} className="flex items-start gap-1.5 text-orange-900"><Tick met={false} /><span>{check.label}: {check.detail}{check.enforcedAtBooking ? "" : " (not yet checked at booking)"}</span></li>)}
        </ul>
      ) : null}
      {view.phase2.requirements.length ? (
        <button type="button" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}Phase 2 requirements and Phase 3 checks
        </button>
      ) : null}
      {open ? (
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          <ul className="space-y-1 text-sm">
            {view.phase2.requirements.map((req) => (
              <li key={req.id} className="flex items-start gap-1.5"><Tick met={req.complete} /><span><span className="text-slate-800">{req.label}: {req.exempt ? "not needed (Phase 2 was complete before this was added)" : `${req.done} of ${req.required}`}</span>{req.bestScore ? <span className="text-slate-500"> · best {req.bestScore}%</span> : null}{req.missing.length && !req.exempt ? <span className="block text-xs text-slate-500">Still to clear: {req.missing.join(", ")}</span> : null}</span></li>
            ))}
          </ul>
          <ul className="space-y-1 text-sm">
            {view.phase3Checks.map((check) => <li key={check.key} className="flex items-start gap-1.5"><Tick met={check.met} /><span><span className="text-slate-800">{check.label}</span><span className="block text-xs text-slate-500">{check.detail}</span></span></li>)}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Admin-only view of a person's BLS, ACLS, PALS and NRP journey. Read-only: it changes no records. */
export function UserLifeSupportJourneyCard({ userId }: { userId: number }) {
  const journey = trpc.adminStats.getUserLifeSupportJourney.useQuery({ userId }, { retry: false });
  const data = journey.data;
  if (journey.isSuccess && data && data.courses.length === 0) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><HeartPulse className="h-5 w-5 text-teal-700" />Life support journey</CardTitle>
        <CardDescription>Phases, Phase 2 simulations, what Phase 3 booking checks, access and the final exam, per course.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {journey.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {journey.error ? <p className="text-sm text-red-700">The life support journey could not be loaded.</p> : null}
        {data?.unavailable.length ? <p className="text-xs text-orange-800">Could not read: {data.unavailable.join(", ")}. Parts of this view may be incomplete.</p> : null}
        {data?.courses.map((view) => <CourseRow key={view.course} view={view} />)}
      </CardContent>
    </Card>
  );
}
