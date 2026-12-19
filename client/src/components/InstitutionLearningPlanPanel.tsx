import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, BookOpenCheck, ExternalLink, ListChecks, Presentation, UsersRound } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

function trendLabel(value: string) {
  if (value === "up") return "Improving";
  if (value === "down") return "Needs a reset";
  if (value === "steady") return "Steady";
  return "Starting point";
}

export default function InstitutionLearningPlanPanel({ institutionId }: { institutionId: number }) {
  const [periodType, setPeriodType] = useState<"monthly" | "quarterly" | "annual">("quarterly");
  const [viewMode, setViewMode] = useState<"department" | "comparison">("department");
  const [departmentId, setDepartmentId] = useState<string>("");
  const departments = trpc.institutionLearning.listDepartments.useQuery(
    { institutionId },
    { enabled: Boolean(institutionId), staleTime: 60_000 },
  );
  const plan = trpc.institutionLearning.getPlanningView.useQuery(
    { institutionId, periodType, departmentId: Number(departmentId) },
    { enabled: Boolean(institutionId && departmentId && viewMode === "department"), staleTime: 30_000 },
  );
  const comparison = trpc.institutionLearning.getPlanningComparison.useQuery(
    { institutionId, periodType },
    { enabled: Boolean(institutionId && viewMode === "comparison"), staleTime: 30_000 },
  );
  useEffect(() => {
    if (!departmentId && departments.data?.length) setDepartmentId(String(departments.data[0].id));
  }, [departmentId, departments.data]);
  const staff = useMemo(() => (plan.data?.staff ?? []).slice().sort((a, b) => {
    if (a.supportNeeded !== b.supportNeeded) return a.supportNeeded ? -1 : 1;
    return a.name.localeCompare(b.name);
  }), [plan.data?.staff]);

  if (viewMode === "comparison") {
    if (comparison.isLoading) return <Card><CardContent className="py-8 text-sm text-muted-foreground">Loading institution comparison…</CardContent></Card>;
    if (comparison.isError || !comparison.data) return <Card className="border-amber-200 bg-amber-50/50"><CardHeader><CardTitle className="text-base">Institution comparison unavailable</CardTitle><CardDescription>No comparison conclusion should be drawn while this data is unavailable.</CardDescription></CardHeader><CardContent><button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => comparison.refetch()}>Try again</button></CardContent></Card>;
    return <InstitutionComparison data={comparison.data} periodType={periodType} setPeriodType={setPeriodType} onBack={() => setViewMode("department")} />;
  }
  if (plan.isLoading || !departmentId) {
    return <Card><CardContent className="py-8 text-sm text-muted-foreground">Loading planning view…</CardContent></Card>;
  }
  if (plan.isError || !plan.data) {
    return <Card className="border-amber-200 bg-amber-50/50"><CardHeader><CardTitle className="text-base">Planning view unavailable</CardTitle><CardDescription>No learning conclusion should be drawn while this data is unavailable.</CardDescription></CardHeader><CardContent><button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => plan.refetch()}>Try again</button></CardContent></Card>;
  }
  const data = plan.data;

  return (
    <div className="space-y-6">
      <Card className="border-indigo-200 bg-gradient-to-br from-indigo-50 to-white dark:border-indigo-900 dark:from-indigo-950/30 dark:to-background">
        <CardHeader className="gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><BookOpenCheck className="h-5 w-5 text-indigo-700" />Department learning plan</CardTitle>
            <CardDescription className="mt-1 max-w-3xl">Start with your assigned department. Use institution comparison for context without exposing other teams’ staff-level data.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="h-9 rounded-md border bg-indigo-700 px-3 text-sm text-white" onClick={() => setViewMode("department")}>Department detail</button>
            <button type="button" className="h-9 rounded-md border bg-background px-3 text-sm" onClick={() => setViewMode("comparison")}>Institution comparison</button>
            <select aria-label="Planning period" className="h-9 rounded-md border bg-background px-3 text-sm" value={periodType} onChange={event => setPeriodType(event.target.value as typeof periodType)}>
              <option value="monthly">This month</option><option value="quarterly">This quarter</option><option value="annual">This year</option>
            </select>
            <select aria-label="Planning department" className="h-9 max-w-full rounded-md border bg-background px-3 text-sm" value={departmentId} onChange={event => setDepartmentId(event.target.value)}>
              {(departments.data ?? []).map(department => <option key={department.id} value={department.id}>{department.departmentName}</option>)}
            </select>
          </div>
        </CardHeader>
        <CardContent>
          <p className="rounded-lg border border-indigo-200/70 bg-white/70 p-3 text-sm text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/20 dark:text-indigo-100">{data.departmentName} · {data.period.periodStart} to {data.period.periodEnd}. Goals are suggestions for improvement, not a leaderboard, competence rating, or disciplinary score.</p>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <PlanMetric label="Sessions conducted" value={data.summary.sessions} detail="In selected period" />
        <PlanMetric label="Verified attendance" value={data.summary.verifiedAttendance} detail="Attendance records" />
        <PlanMetric label="People presenting" value={data.summary.presenters} detail="Lead or co-presenter" />
        <PlanMetric label="Not yet presented" value={data.notYetPresented.length} detail="Use for rotation planning" />
        <PlanMetric label="Support conversations" value={data.summary.supportCount} detail="No verified attendance yet" />
      </div>

      <Card className="border-teal-200 bg-teal-50/40 dark:border-teal-900 dark:bg-teal-950/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><ListChecks className="h-4 w-4 text-teal-700" />Next planning actions</CardTitle>
          <CardDescription>Turn the learning signals into a practical next step. These recommendations are administrative prompts, not competence or disciplinary judgements.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {data.recommendedActions.map(action => (
            <div key={action.key} className="rounded-lg border border-teal-200 bg-white p-3 dark:border-teal-800 dark:bg-background">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{action.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{action.detail}</p>
                </div>
                <Badge variant={action.priority === "high" ? "destructive" : action.priority === "medium" ? "secondary" : "outline"}>{action.priority}</Badge>
              </div>
              <a className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-teal-800 underline-offset-4 hover:underline dark:text-teal-300" href={learningActionHref(action.kind, institutionId)}>
                {learningActionLabel(action.kind)} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Presentation className="h-4 w-4 text-indigo-700" />Sessions and what was taught</CardTitle><CardDescription>Use the record to plan the next month, quarter, or year. Missing teaching details remain visible instead of being guessed.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {data.sessions.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No sessions were recorded in this period.</p> : data.sessions.map((session: (typeof data.sessions)[number]) => <div key={session.id} className="rounded-lg border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{session.name}</p><p className="text-xs text-muted-foreground">{session.date} · {session.eventType.replaceAll("_", " ")} · {session.cpdPoints} CPD points</p></div><Badge variant="outline">{session.verifiedAttendance} verified</Badge></div><p className="mt-2 text-sm text-slate-700">{session.taught.outcome || "Outcome not recorded."}</p>{session.taught.objectives.length > 0 ? <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">{session.taught.objectives.slice(0, 3).map((objective: string, index: number) => <li key={`${session.id}-${index}`}>{objective}</li>)}</ul> : <p className="mt-2 text-xs text-muted-foreground">Learning objectives not recorded.</p>}<p className="mt-2 text-xs text-muted-foreground">Presenter: {session.presenter}{session.coPresenters.length ? ` · Co-presenters: ${session.coPresenters.join(", ")}` : ""}</p></div>)}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card><CardHeader><CardTitle className="text-base">Presenter rotation</CardTitle><CardDescription>Invite people who have not yet presented, rather than repeatedly relying on the same voices.</CardDescription></CardHeader><CardContent>{data.notYetPresented.length ? <div className="flex flex-wrap gap-2">{data.notYetPresented.map(person => <Badge key={person.userId} variant="outline">{person.name}</Badge>)}</div> : <p className="text-sm text-emerald-700">Everyone in the selected staff view has presented or co-presented in this period.</p>}</CardContent></Card>
          <Card className="border-amber-200 bg-amber-50/40"><CardHeader><CardTitle className="text-base">Support to follow up</CardTitle><CardDescription>These are participation signals only. Confirm workload, leave, shift pattern, access, and record linkage before acting.</CardDescription></CardHeader><CardContent>{data.supportNeeded.length ? <div className="space-y-2">{data.supportNeeded.map(person => <div key={person.userId} className="rounded-md border border-amber-200 bg-white p-2 text-sm"><p className="font-medium">{person.name}</p><p className="text-xs text-muted-foreground">{person.reason}</p></div>)}</div> : <p className="text-sm text-emerald-700">No attendance support signal in the selected period.</p>}</CardContent></Card>
        </div>
      </div>

      <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><UsersRound className="h-4 w-4 text-indigo-700" />Individual progress and next goals</CardTitle><CardDescription>Each goal compares the person with their own previous period. It does not rank colleagues or claim clinical competence.</CardDescription></CardHeader><CardContent><div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[780px] text-sm"><thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-3">Person</th><th className="px-3 py-3">Current</th><th className="px-3 py-3">Previous</th><th className="px-3 py-3">Trend</th><th className="px-3 py-3">Next goal</th></tr></thead><tbody>{staff.map(person => <tr key={person.userId} className="border-b last:border-0"><td className="px-3 py-3 font-medium">{person.name}<span className="block text-xs font-normal text-muted-foreground">{person.department}</span></td><td className="px-3 py-3">{person.current.attendedSessions} attended · {person.current.sessionsPresented} presented<br /><span className="text-xs text-muted-foreground">{person.current.cpdPoints} points</span></td><td className="px-3 py-3">{person.previous.attendedSessions} attended · {person.previous.sessionsPresented} presented<br /><span className="text-xs text-muted-foreground">{person.previous.cpdPoints} points</span></td><td className="px-3 py-3"><Badge variant={person.goal.trend === "down" ? "destructive" : person.goal.trend === "up" ? "default" : "outline"}>{trendLabel(person.goal.trend)}</Badge></td><td className="px-3 py-3"><p>{person.goal.attendanceLabel}</p><p className="mt-1 text-xs text-muted-foreground">{person.goal.presentationLabel}</p><p className="mt-1 text-xs text-muted-foreground">{person.goal.pointsLabel}</p>{person.supportNeeded ? <p className="mt-1 text-xs font-medium text-amber-700">Support conversation suggested</p> : null}</td></tr>)}</tbody></table></div>{staff.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No active institution members are available for this scope.</p> : null}<p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground"><ArrowUpRight className="h-3.5 w-3.5" />A rising learning trend is useful for planning; it is not evidence of competence or readiness.</p></CardContent></Card>
    </div>
  );
}

type InstitutionComparisonData = {
  period: { periodType: "monthly" | "quarterly" | "annual"; periodStart: string; periodEnd: string };
  current: Array<{ id: number | null; name: string; sessions: number; verifiedAttendance: number; presenters: number }>;
};

function InstitutionComparison({ data, periodType, setPeriodType, onBack }: { data: InstitutionComparisonData; periodType: "monthly" | "quarterly" | "annual"; setPeriodType: (value: "monthly" | "quarterly" | "annual") => void; onBack: () => void }) {
  return <div className="space-y-6">
    <Card className="border-slate-300 bg-slate-50/60">
      <CardHeader className="gap-4 md:flex-row md:items-start md:justify-between">
        <div><CardTitle>Institution comparison</CardTitle><CardDescription>Aggregate context for planning. Other departments’ staff names, goals, and support signals are intentionally not shown.</CardDescription></div>
        <div className="flex flex-wrap gap-2"><button type="button" className="h-9 rounded-md border bg-background px-3 text-sm" onClick={onBack}>Back to department detail</button><select aria-label="Comparison period" className="h-9 rounded-md border bg-background px-3 text-sm" value={periodType} onChange={event => setPeriodType(event.target.value as typeof periodType)}><option value="monthly">This month</option><option value="quarterly">This quarter</option><option value="annual">This year</option></select></div>
      </CardHeader>
      <CardContent><p className="rounded-lg border bg-white p-3 text-sm">{data.period.periodStart} to {data.period.periodEnd}. Use this view to understand relative activity, then return to your department for action.</p></CardContent>
    </Card>
    <Card><CardHeader><CardTitle className="text-base">Department activity comparison</CardTitle><CardDescription>Counts are administrative learning signals, not rankings or competence judgments.</CardDescription></CardHeader><CardContent><div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[620px] text-sm"><thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-3">Department</th><th className="px-3 py-3">Sessions</th><th className="px-3 py-3">Verified attendance</th><th className="px-3 py-3">Presenters</th></tr></thead><tbody>{data.current.map(row => <tr key={row.id ?? "unassigned"} className="border-b last:border-0"><td className="px-3 py-3 font-medium">{row.name}</td><td className="px-3 py-3">{row.sessions}</td><td className="px-3 py-3">{row.verifiedAttendance}</td><td className="px-3 py-3">{row.presenters}</td></tr>)}</tbody></table></div></CardContent></Card>
  </div>;
}

function PlanMetric({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return <Card><CardContent className="pt-5"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p><Progress value={typeof value === "number" ? Math.min(value * 10, 100) : 0} className="mt-3 h-1.5" /></CardContent></Card>;
}

function learningActionHref(kind: string, institutionId: number) {
  if (kind === "support_follow_up") return `/institution?section=accountability&institutionId=${institutionId}`;
  if (kind === "review_goals") return `/institution?section=learning&learningTab=governance&institutionId=${institutionId}`;
  return `/institution?section=learning&learningTab=cpd&cpdTab=${kind === "complete_teaching_record" ? "sessions" : "new_session"}&institutionId=${institutionId}`;
}

function learningActionLabel(kind: string) {
  if (kind === "support_follow_up") return "Open staff review queue";
  if (kind === "review_goals") return "Open people and targets";
  if (kind === "complete_teaching_record") return "Open session records";
  if (kind === "presenter_rotation") return "Create rotation session";
  return "Create CPD session";
}
