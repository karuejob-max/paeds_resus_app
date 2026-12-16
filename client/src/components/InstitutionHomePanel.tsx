import { useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  UsersRound,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { InstitutionOrientationActionCentre } from "@/components/OrientationActionCentre";
import { InstitutionTrialBanner } from "@/components/InstitutionTrialBanner";
import { OnDutyTodayCard } from "@/components/DutyRotaPanel";
import { DepartmentAlertsCard } from "@/components/DepartmentAlertsCard";
import { RoleHelpCard } from "@/components/RoleHelpCard";
import type { MyRoleLine } from "@/components/MyRolesStrip";
import { WORKSPACE_LABEL, type WorkspaceKind } from "@shared/institution-workspaces";
import { IlspProgrammeCard } from "@/components/IlspProgrammeCard";
import { InstitutionPerformanceSnapshot } from "@/components/InstitutionPerformanceSnapshot";

export default function InstitutionHomePanel({
  institutionId,
  onOpenLearning,
  onOpenReadiness,
  onOpenQuality,
  onOpenAdministration,
  iersEnabled,
  onOpenAccountability,
  isInstitutionAdmin,
  roleKeys,
  canViewAccountability,
  hasCpdRole,
  myRoles,
  workspace,
  onOpenTeam,
}: {
  institutionId: number;
  onOpenLearning: () => void;
  onOpenReadiness: () => void;
  onOpenQuality?: () => void;
  onOpenAdministration: () => void;
  iersEnabled: boolean;
  onOpenAccountability: () => void;
  isInstitutionAdmin: boolean;
  roleKeys: string[];
  canViewAccountability: boolean;
  hasCpdRole: boolean;
  myRoles?: MyRoleLine[];
  /** The workspace the person is working in. Institution-wide figures only belong to the workspaces that cover the whole institution. */
  workspace?: WorkspaceKind;
  onOpenTeam?: () => void;
}) {
  const institutionWide = !workspace || workspace === "admin" || workspace === "iers_chair" || workspace === "cpd_chair";
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
  } = trpc.institution.getStats.useQuery({ institutionId });
  const {
    data: schedules,
    isLoading: schedulesLoading,
    isError: schedulesError,
  } = trpc.institution.getTrainingSchedules.useQuery(
    { institutionId },
    { enabled: iersEnabled }
  );
  const { data: qiReports, isLoading: qiLoading, isError: qiError } = trpc.institutionalQi.listReports.useQuery(
    { institutionalAccountId: institutionId, limit: 50 },
    { enabled: iersEnabled }
  );

  const nextSession = useMemo(() => {
    const now = Date.now();
    return (schedules ?? [])
      .filter(
        session =>
          session.status !== "cancelled" &&
          new Date(session.scheduledDate).getTime() >= now
      )
      .sort(
        (a, b) =>
          new Date(a.scheduledDate).getTime() -
          new Date(b.scheduledDate).getTime()
      )[0];
  }, [schedules]);

  const completionRate = stats?.completionRate ?? 0;
  // Institution-wide roster, learning and scheduling figures are administrator views. For a department-scoped
  // role those requests are refused by design, so the tiles are hidden instead of showing zeros or "unavailable".
  const showInstitutionTiles = (isInstitutionAdmin || (!statsError && Boolean(stats))) && institutionWide;
  const showScheduleTile = isInstitutionAdmin || (iersEnabled && !schedulesError && Boolean(schedules));
  const showSignalError = isInstitutionAdmin && (statsError || (iersEnabled && (schedulesError || qiError)));
  const attentionItems = [
    qiReports?.filter(report => ["severe", "critical"].includes(report.severity) && report.status !== "closed").length
      ? {
          label: "Review high-severity quality reports",
          detail: `${qiReports.filter(report => ["severe", "critical"].includes(report.severity) && report.status !== "closed").length} report(s) need governed review or action tracking.`,
          action: onOpenQuality ?? onOpenReadiness,
          actionLabel: "Open QI review",
          icon: AlertTriangle,
        }
      : null,
    stats && stats.totalStaff === 0
      ? {
          label: "Add your institutional roster",
          detail:
            "Link or import staff before assigning learning or readiness work.",
          action: onOpenAdministration,
          actionLabel: "Open people & access",
          icon: UsersRound,
        }
      : null,
    stats && stats.totalStaff > 0 && stats.enrolledStaff < stats.totalStaff
      ? {
          label: "Enrol the remaining roster",
          detail: `${stats.totalStaff - stats.enrolledStaff} staff member(s) are not enrolled in the institutional learning roster.`,
          action: onOpenLearning,
          actionLabel: "Open learning operations",
          icon: ClipboardCheck,
        }
      : null,
    iersEnabled && !schedulesLoading && !schedulesError && !nextSession
      ? {
          label: "Schedule the next competency session",
          detail:
            "No future institutional competency session is currently scheduled.",
          action: onOpenLearning,
          actionLabel: "Schedule competency",
          icon: CalendarClock,
        }
      : null,
  ].filter(Boolean) as Array<{
    label: string;
    detail: string;
    action: () => void;
    actionLabel: string;
    icon: typeof UsersRound;
  }>;

  return (
    <div className="space-y-6">
      {workspace === "member" ? (
        <Card data-member-home>
          <CardHeader className="pb-2"><CardTitle className="text-base">Your work is in your personal portal</CardTitle><CardDescription>Your shifts, drills and learning are there. An administrator can appoint you to a role if you should do more here.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap gap-2"><Button asChild size="sm"><a href="/my-shift">My shift</a></Button><Button asChild size="sm" variant="outline"><a href="/learner-dashboard">My learning</a></Button></CardContent>
        </Card>
      ) : null}
      {!isInstitutionAdmin && workspace !== "member" ? <RoleHelpCard roles={myRoles} onOpenTeam={onOpenTeam} onOpenReadiness={onOpenReadiness} onOpenLearning={onOpenLearning} onOpenQuality={onOpenQuality} /> : null}
      {isInstitutionAdmin ? (
        <InstitutionTrialBanner institutionId={institutionId} onOpenAdministration={onOpenAdministration} />
      ) : null}
      {isInstitutionAdmin ? <IlspProgrammeCard institutionId={institutionId} onOpen={onOpenLearning} /> : null}
      {workspace === "head" || workspace === "erco" ? <DepartmentAlertsCard institutionId={institutionId} /> : null}
      {iersEnabled ? <OnDutyTodayCard institutionId={institutionId} /> : null}
      <InstitutionOrientationActionCentre
        institutionId={institutionId}
        isInstitutionAdmin={isInstitutionAdmin}
        roleKeys={roleKeys}
        canViewAccountability={canViewAccountability}
        hasIersRole={iersEnabled}
        hasCpdRole={hasCpdRole}
        roleLabel={workspace ? WORKSPACE_LABEL[workspace] : undefined}
        onOpenAccountability={onOpenAccountability}
        onOpenLearning={onOpenLearning}
        onOpenReadiness={onOpenReadiness}
        onOpenAdministration={onOpenAdministration}
      />
      {canViewAccountability ? (
        <InstitutionPerformanceSnapshot
          institutionId={institutionId}
          enabled={canViewAccountability}
          departmentScoped={!institutionWide}
          onOpenAccountability={onOpenAccountability}
          onOpenLearning={onOpenLearning}
          onOpenReadiness={onOpenReadiness}
          onOpenAdministration={onOpenAdministration}
        />
      ) : null}
      {institutionWide ? <Card>
        <CardHeader>
          <CardTitle>Institutional attention</CardTitle>
          <CardDescription>
            Start with the next decision that keeps people, training, learning,
            and readiness moving. This is an institutional view; bedside
            response remains in the individual portal.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {showSignalError ? (
            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/20">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  Current attention signals are unavailable
                </p>
                <p className="mt-1 text-muted-foreground">
                  Open the relevant lane directly; no action is inferred while
                  the summary is unavailable.
                </p>
              </div>
            </div>
          ) : !isInstitutionAdmin && (statsError || (iersEnabled && (schedulesError || qiError))) ? (
            <p className="text-sm text-muted-foreground">
              Your view is limited to your department. Use Accountability, Learning or Readiness for the work assigned to you.
            </p>
          ) : statsLoading || schedulesLoading || (iersEnabled && qiLoading) ? (
            <p className="text-sm text-muted-foreground">
              Loading current institutional signals…
            </p>
          ) : attentionItems.length === 0 ? (
            <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950/20">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <div>
                <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                  No setup blocker detected
                </p>
                <p className="mt-1 text-emerald-900/80 dark:text-emerald-100/80">
                  Review Readiness and Learning for operational exceptions,
                  evidence, and overdue actions.
                </p>
              </div>
            </div>
          ) : (
            attentionItems.map(
              ({ label, detail, action, actionLabel, icon: Icon }) => (
                <div
                  key={label}
                  className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900 dark:bg-amber-950/20"
                >
                  <div className="flex items-start gap-3">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                    <div>
                      <p className="font-semibold">{label}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {detail}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    className="shrink-0"
                    onClick={action}
                  >
                    {actionLabel}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              )
            )
          )}
        </CardContent>
      </Card> : null}

      <div className="grid gap-4 md:grid-cols-3">
        {showInstitutionTiles && <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              Institutional roster
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">
              {statsLoading ? "—" : (stats?.totalStaff ?? 0)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              staff in the institution roster
            </p>
          </CardContent>
        </Card>}
        {showInstitutionTiles && <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              Learning completion
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">
              {statsLoading ? "—" : String(completionRate) + "%"}
            </p>
            <Progress value={completionRate} className="mt-3 h-2" />
            <p className="mt-2 text-xs text-muted-foreground">
              completed roster learning records; not a competency or emergency authorization score
            </p>
          </CardContent>
        </Card>}
        {showScheduleTile && <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              {institutionWide ? "Next competency session" : "Next hospital competency session"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!iersEnabled ? (
              <p className="text-sm text-muted-foreground">
                Enable IERS to schedule competency sessions.
              </p>
            ) : schedulesError ? (
              <p className="text-sm text-muted-foreground">
                Schedule data unavailable.
              </p>
            ) : schedulesLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : nextSession ? (
              <>
                <p className="font-semibold">
                  {(nextSession.programType ?? "competency").toUpperCase()} · {""}
                  {new Date(nextSession.scheduledDate).toLocaleDateString()}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {nextSession.location || "Location not recorded"}
                </p>
              </>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                No future session scheduled
              </p>
            )}
          </CardContent>
        </Card>}
      </div>

    </div>
  );
}
