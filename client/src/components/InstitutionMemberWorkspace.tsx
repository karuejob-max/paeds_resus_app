import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { ArrowRight, Building2, CalendarDays, CheckCircle2, GraduationCap, Radio, ShieldCheck, Siren, Users, XCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { MyDutiesCard } from "@/components/MyDutiesCard";
import { useRevealOnOpen } from "@/hooks/useRevealOnOpen";
import ProviderDutyAcceptCard from "@/components/ProviderDutyAcceptCard";
import ProviderInstitutionRoleAssignmentsCard from "@/components/ProviderInstitutionRoleAssignmentsCard";
import { DECLINE_CATEGORIES, SKILL_FOLLOWUP_DAYS } from "@shared/ert-role-decline";

function dateLabel(value: string | Date | null | undefined): string {
  if (!value) return "Date not recorded";
  return new Date(value).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function roleLabel(roleScope: string, roleKey: string): string {
  if (roleScope === "ertl") return "ERTL / Scene Commander";
  if (roleScope === "utl") return "UTL";
  return roleKey.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "accepted") return "default";
  if (["pending_acceptance", "approved"].includes(status)) return "secondary";
  if (status === "declined") return "destructive";
  return "outline";
}

function statusLabel(status: string): string {
  if (status === "accepted") return "Accepted";
  if (status === "declined") return "Declined";
  return "Pending acceptance";
}

function assignmentOrder(assignment: { roleScope: string }): number {
  if (assignment.roleScope === "ertl") return 0;
  if (assignment.roleScope === "utl") return 1;
  return 2;
}

function isoDay(value: string | Date): string {
  return typeof value === "string" ? value.slice(0, 10) : new Date(value).toISOString().slice(0, 10);
}

const AWAITING_RESPONSE = ["pending_acceptance", "approved"];
const INACTIVE_ASSIGNMENT = ["superseded", "expired", "ended"];

/**
 * One line per person, team leader first. Someone who is both ERTL and UTL on a shift appears once with both roles,
 * so the list reads as people to call, not as role records.
 */
function teamLines(assignments: any[]): Array<{ key: string; providerName: string; isCurrentUser: boolean; roles: any[]; order: number }> {
  const byPerson = new Map<number, { key: string; providerName: string; isCurrentUser: boolean; roles: any[]; order: number }>();
  for (const assignment of assignments) {
    if (INACTIVE_ASSIGNMENT.includes(assignment.assignmentStatus)) continue;
    const line = byPerson.get(assignment.providerUserId) ?? { key: `p-${assignment.providerUserId}`, providerName: assignment.providerName, isCurrentUser: assignment.isCurrentUser, roles: [] as any[], order: 9 };
    line.roles.push(assignment);
    line.order = Math.min(line.order, assignmentOrder(assignment));
    byPerson.set(assignment.providerUserId, line);
  }
  return [...byPerson.values()]
    .map(line => ({ ...line, roles: [...line.roles].sort((left, right) => assignmentOrder(left) - assignmentOrder(right)) }))
    .sort((left, right) => left.order - right.order || left.providerName.localeCompare(right.providerName));
}

function periodLabel(value: string): string {
  return value === "monthly" ? "Monthly" : value === "quarterly" ? "Quarterly" : "Annual";
}

export default function InstitutionMemberWorkspace({ institutionId, institutionName }: { institutionId: number; institutionName: string }) {
  const [, navigate] = useLocation();
  const [activeTab, setActiveTab] = useState("today");
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);
  const [activationTeamId, setActivationTeamId] = useState<number | null>(null);
  const [activationLocation, setActivationLocation] = useState("");
  const [activationBed, setActivationBed] = useState("");
  const [activationNotes, setActivationNotes] = useState("");
  const teamsQuery = trpc.iersShiftTeam.listMyShiftTeams.useQuery({ institutionId, horizonDays: 14 }, { staleTime: 30_000, retry: 1 });
  // The nurse's own rota at this hospital. The shift teams above are the whole area's teams, not proof that this person works them.
  const dutiesQuery = trpc.dutyRota.myDuties.useQuery({ days: 14, institutionId }, { staleTime: 60_000, retry: 1 });
  const emergencyNotEnabled = teamsQuery.error?.data?.code === "FORBIDDEN";
  const cpdQuery = trpc.cpd.myUpcomingSessions.useQuery({ institutionId }, { staleTime: 60_000, retry: 1 });
  const learningQuery = trpc.institutionLearning.getMyLearningPlan.useQuery({ institutionId }, { staleTime: 60_000, retry: 1 });
  const activate = trpc.iers.triggerActivation.useMutation({
    onSuccess: result => {
      toast.success("ERT activated. Opening ResusGPS.");
      setActivationTeamId(null);
      navigate(`/resus?activationId=${result.activationEventId}`);
    },
    onError: error => toast.error(error.message || "The ERT could not be activated."),
  });

  const teams = useMemo(() => (teamsQuery.data ?? []).filter(team => team.teamState !== "past"), [teamsQuery.data]);
  const currentTeam = teams.find(team => team.teamState === "current") ?? null;
  const nextTeams = teams;
  const selectedTeam = teams.find(team => team.teamId === selectedTeamId) ?? currentTeam ?? nextTeams[0] ?? null;
  useEffect(() => {
    setSelectedTeamId(previous => previous != null && teams.some(team => team.teamId === previous) ? previous : currentTeam?.teamId ?? nextTeams[0]?.teamId ?? null);
  }, [currentTeam?.teamId, nextTeams, teams]);
  const nextCpd = cpdQuery.data?.sessions?.[0] ?? null;
  const nextDuty = (dutiesQuery.data?.duties ?? []).find(duty => duty.kind === "work") ?? null;
  const today = dutiesQuery.data?.today;
  const todaysDuties = (dutiesQuery.data?.duties ?? []).filter(duty => duty.kind === "work" && duty.date === today);
  // The team for the nurse's own shift today; if they are not working, the team on duty now, so they know who to call.
  const myTeamToday = todaysDuties.map(duty => teams.find(team => isoDay(team.shiftDate) === today && team.shiftType === duty.period)).find(Boolean) ?? null;
  const todayTeam = myTeamToday ?? currentTeam;
  // A UTL role that came from the UTL rota is answered on the duty card above (both stay in step), so it is not asked twice.
  // Alerts link here with ?focus=role-<id>; once the Today answers have loaded, bring them into view.
  const focus = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("focus");
  const [focusDone, setFocusDone] = useState(false);
  useEffect(() => {
    if (!focus || focusDone || teamsQuery.isLoading) return;
    setFocusDone(true);
    setActiveTab("today");
    window.setTimeout(() => (document.getElementById(focus === "role-offer" ? "focus-role-offers" : "focus-roles") ?? document.getElementById("focus-roles") ?? document.getElementById("focus-duty"))?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, [focus, focusDone, teamsQuery.isLoading]);
  const rolesAwaitingMe = teams.flatMap(team => team.assignments.filter((assignment: any) => assignment.isCurrentUser && AWAITING_RESPONSE.includes(assignment.assignmentStatus) && !(assignment.roleScope === "utl" && assignment.shiftUtlRosterId != null)).map((assignment: any) => ({ assignment, team })));
  const nextDutyValue = dutiesQuery.isLoading ? "Loading…" : nextDuty ? `${nextDuty.date === today ? "Today" : dateLabel(nextDuty.date)} · ${nextDuty.label}` : "Not on the rota";
  const nextDutyDetail = dutiesQuery.isError ? "Your shifts could not be loaded. Refresh and try again." : nextDuty ? [nextDuty.startTime && nextDuty.endTime ? `${nextDuty.startTime}–${nextDuty.endTime}` : null, nextDuty.departmentName].filter(Boolean).join(" · ") || "Scheduled" : `No shift for you on ${institutionName}'s published rota in the next 14 days.`;

  return (
    <Card className="border-slate-200 bg-white shadow-sm">
      <CardHeader className="border-b bg-slate-50/70 pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-5 w-5 text-teal-700" />My institutional workspace</CardTitle>
        <CardDescription>Your shifts, your team and your learning at {institutionName}. Nothing from your other hospitals is shown here.</CardDescription>
      </CardHeader>
      <CardContent className="p-4 sm:p-6">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <TabsList className="grid h-auto w-full grid-cols-3 gap-1 bg-slate-100 p-1">
            <TabsTrigger value="today" className="min-h-10 gap-1.5 text-xs sm:text-sm">Today</TabsTrigger>
            <TabsTrigger value="shift" className="min-h-10 gap-1.5 text-xs sm:text-sm"><CalendarDays className="h-4 w-4" />All shifts</TabsTrigger>
            <TabsTrigger value="data" className="min-h-10 gap-1.5 text-xs sm:text-sm"><ShieldCheck className="h-4 w-4" />My data</TabsTrigger>
          </TabsList>

          <TabsContent value="today" className="space-y-4">
            <ProviderDutyAcceptCard institutionId={institutionId} onOpenReadiness={() => navigate("/my-shift?tab=readiness")} />
            {rolesAwaitingMe.length > 0 ? <RoleResponses items={rolesAwaitingMe} /> : null}
            {/* Departmental Head, Deputy, ERCo and CPD Coordinator appointments at this hospital are answered here, not in the individual portal. */}
            <ProviderInstitutionRoleAssignmentsCard pendingOnly institutionId={institutionId} />
            <TodayStatus loading={dutiesQuery.isLoading} failed={dutiesQuery.isError} duties={todaysDuties} institutionName={institutionName} />
            {emergencyNotEnabled ? <EmptyState text={`${institutionName} does not use emergency teams on Paeds Resus yet, so there is no team to show.`} /> : teamsQuery.isLoading ? <Loading text="Loading today's team…" /> : teamsQuery.isError ? <ErrorState text="Today's team could not be loaded. Refresh and try again." /> : todayTeam ? <>
              <p className="flex items-center gap-2 text-sm font-semibold text-slate-950"><Users className="h-4 w-4 text-teal-700" />{myTeamToday ? "Your team today" : "Team on duty now"}</p>
              <ShiftCard key={todayTeam.teamId} team={todayTeam} activationTeamId={activationTeamId} onActivate={() => { setActivationTeamId(todayTeam.teamId); setActivationLocation(todayTeam.poleName); setActiveTab("shift"); setSelectedTeamId(todayTeam.teamId); }} />
            </> : <EmptyState text="No emergency team has been published for today in your area." />}
            <div className="grid gap-3 md:grid-cols-3">
              <SummaryCard icon={<CalendarDays className="h-4 w-4" />} title="Your next shift" value={nextDutyValue} detail={nextDutyDetail} />
              <SummaryCard icon={<GraduationCap className="h-4 w-4" />} title="Next CPD" value={nextCpd?.name ?? "Not scheduled"} detail={nextCpd ? `${dateLabel(nextCpd.eventDate)} · ${nextCpd.departmentName ?? "Institution session"}` : "No upcoming session is recorded for this institution."} />
              <SummaryCard icon={<Siren className="h-4 w-4" />} title="Emergency team" value={emergencyNotEnabled ? "Not set up here" : currentTeam ? "Team on duty now" : "No team on duty now"} detail={emergencyNotEnabled ? `${institutionName} does not use emergency teams on Paeds Resus yet.` : currentTeam ? currentTeam.poleName : "Open All shifts to see the next published team."} />
            </div>
            <MyDutiesCard days={14} compact institutionId={institutionId} />
          </TabsContent>

          <TabsContent value="shift" className="space-y-4">
            <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">All shifts</h2><p className="text-sm text-muted-foreground">The shift happening now is shown first. Pick another shift to see who is on the ward and who is on the emergency team.</p></div><Button type="button" variant="outline" size="sm" onClick={() => void teamsQuery.refetch()} disabled={teamsQuery.isFetching}>Refresh</Button></div>
            {teamsQuery.isLoading ? <Loading text="Loading your institution shifts…" /> : emergencyNotEnabled ? <EmptyState text={`${institutionName} does not use emergency teams on Paeds Resus yet, so there are no shift teams to show. Your own shifts are on Today.`} /> : teamsQuery.isError ? <ErrorState text="Shifts could not be loaded. Refresh and try again." /> : nextTeams.length === 0 ? <EmptyState text="No shift team has been published for your area yet." /> : <>
              <label className="block text-sm font-medium" htmlFor="institution-member-shift-choice">Choose a shift</label>
              <select id="institution-member-shift-choice" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={selectedTeam?.teamId ?? ""} onChange={event => setSelectedTeamId(Number(event.target.value))}>
                {nextTeams.map(team => <option key={team.teamId} value={team.teamId}>{team.teamState === "current" ? "Current · " : ""}{dateLabel(team.shiftDate)} · {team.shiftType} · {team.poleName}</option>)}
              </select>
              {selectedTeam ? <ShiftCard key={selectedTeam.teamId} team={selectedTeam} activationTeamId={activationTeamId} onActivate={() => { setActivationTeamId(selectedTeam.teamId); setActivationLocation(selectedTeam.poleName); }} /> : null}
            </>}
            {activationTeamId != null && <ActivationForm team={teams.find(team => team.teamId === activationTeamId) ?? null} location={activationLocation} bed={activationBed} notes={activationNotes} setLocation={setActivationLocation} setBed={setActivationBed} setNotes={setActivationNotes} onCancel={() => setActivationTeamId(null)} onSubmit={() => { const team = teams.find(item => item.teamId === activationTeamId); if (!team || activationLocation.trim().length < 2) return; activate.mutate({ institutionId, teamId: team.teamId, activationType: "code_blue", location: activationLocation.trim(), bedNumber: activationBed.trim() || undefined, priority: "critical", notes: activationNotes.trim() || undefined }); }} pending={activate.isPending} />}
          </TabsContent>

          <TabsContent value="data" className="space-y-4">
            <div><h2 className="text-lg font-semibold">My data from {institutionName}</h2><p className="text-sm text-muted-foreground">Sessions you attended or presented at {institutionName}, and the CPD points they earned.</p></div>
            {learningQuery.isLoading ? <Loading text="Loading your institution-linked learning data…" /> : learningQuery.isError ? <ErrorState text="Your institution-linked learning data could not be loaded." /> : !learningQuery.data ? <EmptyState text="No institution-linked learning data is available yet." /> : <div className="grid gap-3 md:grid-cols-3">{learningQuery.data.periods.map(period => <Card key={period.period.periodType} className="border-indigo-200"><CardHeader className="pb-2"><CardTitle className="text-sm">{periodLabel(period.period.periodType)}</CardTitle></CardHeader><CardContent className="space-y-2 text-xs"><p>{period.current?.attendedSessions ?? 0} verified sessions attended</p><p>{period.current?.sessionsPresented ?? 0} sessions presented</p><p>{period.current?.cpdPoints ?? 0} CPD points</p>{period.goal ? <p className="border-t pt-2 text-indigo-900">Next step: {period.goal.attendanceLabel}</p> : null}</CardContent></Card>)}</div>}
            <Button type="button" variant="outline" onClick={() => navigate("/my-cpd")}>Open my CPD records <ArrowRight className="ml-2 h-4 w-4" /></Button>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

function SummaryCard({ icon, title, value, detail }: { icon: ReactNode; title: string; value: string; detail: string }) {
  return <Card className="border-slate-200"><CardContent className="space-y-2 p-4"><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{icon}{title}</p><p className="line-clamp-2 text-sm font-semibold text-slate-950">{value}</p><p className="text-xs text-muted-foreground">{detail}</p></CardContent></Card>;
}

function ShiftCard({ team, activationTeamId, onActivate }: { team: any; activationTeamId: number | null; onActivate: () => void }) {
  const ownAssignments = team.assignments.filter((assignment: any) => assignment.isCurrentUser);
  const isCurrent = team.teamState === "current";
  const lines = teamLines(team.assignments);
  return <Card className={isCurrent ? "border-red-300 bg-red-50/30" : "border-slate-200"}><CardHeader className="pb-2"><div className="flex flex-wrap items-start justify-between gap-2"><div><CardTitle className="text-sm">{dateLabel(team.shiftDate)} · {team.shiftType} shift</CardTitle><CardDescription>{team.poleName} · {team.shiftStartTime.slice(0, 5)}–{team.shiftEndTime.slice(0, 5)}{team.shiftEndDayOffset === 1 ? " (+1 day)" : ""}</CardDescription></div><Badge variant={isCurrent ? "destructive" : "outline"}>{isCurrent ? "Current" : "Upcoming"}</Badge></div></CardHeader><CardContent className="space-y-4 text-sm"><section><h3 className="font-semibold text-slate-950">Your ward roster</h3><p className="mt-1 text-xs text-muted-foreground">Staff scheduled to work in your linked ward(s) for this shift. This is a schedule, not proof that someone has arrived.</p>{team.wardRoster?.length ? <ul className="mt-2 divide-y rounded-md border bg-white">{team.wardRoster.map((person: any) => <li key={person.entryId} className="flex flex-wrap items-center justify-between gap-2 p-2"><div><p className="font-medium">{person.staffName}{person.isCurrentUser ? " (you)" : person.userId == null ? " (no Paeds Resus account)" : ""}</p><p className="text-xs text-muted-foreground">{person.departmentName ?? "Ward"}{person.staffRole ? ` · ${person.staffRole}` : ""}</p></div><span className="text-xs text-muted-foreground">{person.startTime && person.endTime ? `${person.startTime}–${person.endTime}${person.endDayOffset === 1 ? " (+1 day)" : ""}` : "Scheduled"}</span></li>)}</ul> : <p className="mt-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">No published ward rota is available for this shift.</p>}</section><section><h3 className="font-semibold text-slate-950">Emergency response team</h3><p className="mt-1 text-xs text-muted-foreground">Team leader (ERTL) first, then the unit team leader (UTL) and the other roles. Each person's badge shows whether they have accepted.</p>{lines.length ? <ul className="mt-2 space-y-2">{lines.map(line => <li key={line.key} className={`rounded-md border p-2 ${line.order === 0 ? "border-red-200 bg-red-50" : "bg-white"}`}><p className="font-medium">{line.providerName}{line.isCurrentUser ? " (you)" : ""}</p><div className="mt-1 space-y-1">{line.roles.map((assignment: any) => <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{roleLabel(assignment.roleScope, assignment.roleKey)}{assignment.departmentName ? ` · ${assignment.departmentName}` : ""}</p><Badge variant={statusVariant(assignment.assignmentStatus)}>{statusLabel(assignment.assignmentStatus)}</Badge></div>)}</div></li>)}</ul> : <p className="mt-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">No ERT roles have been assigned to this shift yet.</p>}</section>{ownAssignments.length > 0 ? <div className="rounded-md border border-teal-200 bg-teal-50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-teal-800">Your responsibility</p><div className="mt-1 flex flex-wrap gap-1">{ownAssignments.map((assignment: any) => <Badge key={assignment.id} variant={statusVariant(assignment.assignmentStatus)}>{roleLabel(assignment.roleScope, assignment.roleKey)} · {statusLabel(assignment.assignmentStatus)}</Badge>)}</div></div> : <p className="text-xs text-muted-foreground">You have no emergency team role on this shift. The team is shown so you know who to call.</p>}{isCurrent ? <Button type="button" className="w-full bg-red-600 text-white hover:bg-red-700" onClick={onActivate} disabled={activationTeamId === team.teamId}><Siren className="mr-2 h-4 w-4" />Activate ERT for this pole</Button> : null}</CardContent></Card>;
}

function TodayStatus({ loading, failed, duties, institutionName }: { loading: boolean; failed: boolean; duties: Array<{ entryId: number; label: string; startTime: string | null; endTime: string | null; departmentName: string | null; confirmed: boolean }>; institutionName: string }) {
  const utils = trpc.useUtils();
  const confirm = trpc.dutyRota.confirmDuty.useMutation({ onSuccess: () => { toast.success("Thanks. Your unit can see you are on shift."); void utils.dutyRota.myDuties.invalidate(); }, onError: error => toast.error(error.message) });
  if (loading) return <Loading text="Checking today's rota…" />;
  if (failed) return <ErrorState text="Your shifts could not be loaded. Refresh and try again." />;
  if (duties.length === 0) return <Card className="border-slate-200"><CardContent className="p-4"><p className="text-sm font-semibold text-slate-950">You are not on the rota today</p><p className="mt-1 text-xs text-muted-foreground">Nothing is scheduled for you today on {institutionName}'s published rota.</p></CardContent></Card>;
  return <Card className="border-teal-300 bg-teal-50/60"><CardContent className="space-y-2 p-4">{duties.map(duty => <div key={duty.entryId} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-teal-950">You are on today: {duty.label}</p><p className="text-xs text-teal-900/75">{[duty.startTime && duty.endTime ? `${duty.startTime}–${duty.endTime}` : null, duty.departmentName].filter(Boolean).join(" · ") || "Scheduled"}</p></div>{duty.confirmed ? <span className="text-xs font-medium text-emerald-700">✓ You said you are on shift</span> : <Button type="button" size="sm" disabled={confirm.isPending} onClick={() => confirm.mutate({ entryId: duty.entryId })}>I am on shift</Button>}</div>)}</CardContent></Card>;
}

/** Emergency team roles waiting for this person's yes or no, at this hospital only. */
function RoleResponses({ items }: { items: Array<{ assignment: any; team: any }> }) {
  const utils = trpc.useUtils();
  const [decliningId, setDecliningId] = useState<number | null>(null);
  const [category, setCategory] = useState("");
  const [reason, setReason] = useState("");
  const respond = trpc.iersShiftTeam.respondToRole.useMutation({
    onSuccess: (_result, variables) => {
      toast.success(variables.decision === "accepted" ? "Role accepted. Thank you." : "Your answer was recorded so cover can be arranged.");
      setDecliningId(null); setCategory(""); setReason("");
      void utils.iersShiftTeam.listMyShiftTeams.invalidate();
      void utils.institution.getMyProviderDutyAssignments.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  return <div id="focus-roles" className="space-y-3">{items.map(({ assignment, team }) => <Card key={assignment.id} className="border-amber-300 bg-amber-50/60"><CardContent className="space-y-3 p-4"><div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold text-amber-950">{roleLabel(assignment.roleScope, assignment.roleKey)}{assignment.departmentName ? ` · ${assignment.departmentName}` : ""}</p><p className="mt-1 text-xs text-amber-900/80">{dateLabel(team.shiftDate)} · {team.shiftType} · {team.shiftStartTime.slice(0, 5)}–{team.shiftEndTime.slice(0, 5)}{team.shiftEndDayOffset === 1 ? " (+1 day)" : ""} · {team.poleName}</p></div><Badge variant="secondary">Your answer needed</Badge></div>{decliningId === assignment.id ? <div className="space-y-2"><select className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={category} onChange={event => setCategory(event.target.value)}><option value="">Why can't you take this role?</option>{DECLINE_CATEGORIES.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select>{category === "competency_gap" ? <p className="text-xs text-amber-800">That is fine this time. You will be asked to practise this skill within {SKILL_FOLLOWUP_DAYS} days and offered the role again.</p> : null}{category === "other" ? <Textarea value={reason} onChange={event => setReason(event.target.value)} placeholder="Explain briefly" rows={2} /> : null}<div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="destructive" disabled={respond.isPending || !category || (category === "other" && reason.trim().length < 3)} onClick={() => respond.mutate({ assignmentId: assignment.id, decision: "declined", reasonCategory: category, reason: category === "other" ? reason.trim() : undefined })}>Confirm decline</Button><Button type="button" size="sm" variant="outline" onClick={() => setDecliningId(null)}>Back</Button></div></div> : <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={respond.isPending} onClick={() => respond.mutate({ assignmentId: assignment.id, decision: "accepted" })}><CheckCircle2 className="mr-1.5 h-4 w-4" />Accept</Button><Button type="button" size="sm" variant="outline" disabled={respond.isPending} onClick={() => { setDecliningId(assignment.id); setCategory(""); setReason(""); }}><XCircle className="mr-1.5 h-4 w-4" />Decline</Button></div>}</CardContent></Card>)}</div>;
}

function ActivationForm({ team, location, bed, notes, setLocation, setBed, setNotes, onCancel, onSubmit, pending }: { team: any; location: string; bed: string; notes: string; setLocation: (value: string) => void; setBed: (value: string) => void; setNotes: (value: string) => void; onCancel: () => void; onSubmit: () => void; pending: boolean }) {
  const revealRef = useRevealOnOpen<HTMLDivElement>(team != null);
  if (!team) return null;
  return <div ref={revealRef} role="alertdialog" aria-label="Confirm ERT activation" className="scroll-mt-4"><Card className="border-red-300 bg-red-50"><CardHeader className="pb-2"><CardTitle className="text-base text-red-950">Confirm ERT activation</CardTitle><CardDescription className="text-red-900/75">This will notify the published {team.poleName} team and open ResusGPS. Confirm the location before sending.</CardDescription></CardHeader><CardContent className="space-y-3"><div className="grid gap-2 sm:grid-cols-2"><Input value={location} onChange={event => setLocation(event.target.value)} placeholder="Ward / room / location" /><Input value={bed} onChange={event => setBed(event.target.value)} placeholder="Bed number (optional)" /></div><Textarea value={notes} onChange={event => setNotes(event.target.value)} placeholder="Urgent access or resource note (optional)" rows={2} /><div className="flex flex-wrap gap-2"><Button type="button" className="bg-red-600 text-white hover:bg-red-700" onClick={onSubmit} disabled={pending || location.trim().length < 2}>{pending ? "Activating…" : "Confirm and activate ERT"}</Button><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button></div></CardContent></Card></div>;
}

function Loading({ text }: { text: string }) { return <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">{text}</div>; }
function EmptyState({ text }: { text: string }) { return <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">{text}</div>; }
function ErrorState({ text }: { text: string }) { return <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-900"><Radio className="mb-2 h-4 w-4" />{text}</div>; }
