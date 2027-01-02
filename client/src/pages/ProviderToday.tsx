import { HideWhenSwitched } from "@/components/HideWhenSwitched";
import { useEffect, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { useWorkspaceAccess } from "@/hooks/useWorkspaceAccess";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { getOfflineSnapshot, getOfflineSnapshotFreshness, offlineStoreKeys, saveOfflineSnapshot, type OfflineSnapshotFreshness } from "@/lib/offline/platformOfflineStore";
import { getIerpNextAction, getProviderCourseDestination } from "@/lib/providerCourseRoutes";
import ProviderTodayActivationCard from "@/components/ProviderTodayActivationCard";
import { MyDutiesCard } from "@/components/MyDutiesCard";
import { MyReadinessBrief } from "@/components/ReadinessBriefView";
import { LifeSupportPrompt } from "@/components/LifeSupportPrompt";
import { ProviderOrientationActionCentre } from "@/components/OrientationActionCentre";
import { ContextHeader } from "@/components/ContextHeader";
import IersNotificationSetup from "@/components/IersNotificationSetup";
import { ProgramJourneyCard } from "@/components/ProgramJourneyCard";
import { LeaveProgramLink } from "@/components/LeaveProgramLink";
import { MyRolesStrip } from "@/components/MyRolesStrip";
import ProviderInstitutionRoleAssignmentsCard from "@/components/ProviderInstitutionRoleAssignmentsCard";
import ShareCommunityButton from "@/components/ShareCommunityButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  WifiOff,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FlaskConical,
  HeartPulse,
  Loader2,
  Siren,
  Users,
  ScanLine,
} from "lucide-react";

function formatDutyDate(value: Date | string | null | undefined) {
  if (!value) return "Date pending";
  return new Date(value).toLocaleDateString();
}

function formatDutyTime(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
  endDayOffset: number | null | undefined,
) {
  if (!startTime || !endTime) return "Exact hours pending";
  return `${startTime.slice(0, 5)}–${endTime.slice(0, 5)}${endDayOffset === 1 ? " (+1 day)" : ""}`;
}

export type Attention = {
  eyebrow: string;
  title: string;
  detail: string;
  action: string;
  destination: string;
  tone: "red" | "amber" | "blue" | "teal";
};

type DutySummary = {
  departmentName?: string | null;
  shiftDate?: Date | string | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  shiftStartTime?: string | null;
  shiftEndTime?: string | null;
  shiftEndDayOffset?: number | null;
};

export type ProviderTodaySignals = {
  activeActivation: { location: string; department?: string | null; activationType?: string | null; priority?: string | null; bedNumber?: string | null; institution?: string | null; triggeredAt?: Date | string | null } | null;
  pendingMembership: { companyName: string } | null;
  currentPendingRole: { roleScope: string; roleKey: string } | null;
  pendingReadiness: boolean;
  nextUtl: DutySummary | null;
  nextErtl: DutySummary | null;
  /** The signed-in provider's own licence to-do, when their institution needs one. */
  licenceTask?: { institutionName: string; identityMissing: boolean; overdue: boolean; dueAt: Date | string | null; state: string } | null;
};

export function buildProviderTodayUnverifiedAttention(): Attention {
  return {
    eyebrow: "Workplace status unverified",
    title: "We could not verify workplace actions",
    detail: "A workplace source failed to load. Retry My Shift before treating this as an empty action list.",
    action: "Retry workplace status",
    destination: "/my-shift",
    tone: "amber",
  };
}

export function buildProviderTodayAttention(signals: ProviderTodaySignals): Attention {
  const { activeActivation, pendingMembership, currentPendingRole, pendingReadiness, nextUtl, nextErtl, licenceTask } = signals;
  const nextDuty = nextUtl ?? nextErtl;

  if (activeActivation) {
    return {
      eyebrow: "Live action",
      title: `${activeActivation.activationType ? activeActivation.activationType.replaceAll("_", " ").replace(/^./, c => c.toUpperCase()) : "Emergency activation"}${activeActivation.priority ? ` (${activeActivation.priority})` : ""} needs your response`,
      detail: [activeActivation.institution, activeActivation.department, activeActivation.location, activeActivation.bedNumber ? `bed ${activeActivation.bedNumber}` : null, activeActivation.triggeredAt ? `called ${new Date(activeActivation.triggeredAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : null].filter(Boolean).join(" · "),
      action: "Open activation response",
      destination: "/my-shift?tab=respond",
      tone: "red",
    };
  }
  if (pendingMembership) {
    return {
      eyebrow: "Institutional responsibility",
      title: `Confirm your responsibility at ${pendingMembership.companyName}`,
      detail: "Accept the institutional invitation before using any governance or dated shift controls.",
      action: "Review invitation",
      destination: "/my-shift?tab=team",
      tone: "amber",
    };
  }
  if (currentPendingRole) {
    return {
      eyebrow: "Shift responsibility",
      title: `A dated ${currentPendingRole.roleScope === "ertl" ? "ERTL / Scene Commander" : currentPendingRole.roleKey.replaceAll("_", " ")} responsibility needs your response`,
      detail: "Accept the dated responsibility or decline it with a reason. Acceptance does not prove that you are at the scene.",
      action: "Open My Shift",
      destination: "/my-shift?tab=team",
      tone: "amber",
    };
  }
  if (pendingReadiness) {
    return {
      eyebrow: "Readiness",
      title: "A shift readiness check is waiting",
      detail: "Open the exact dated task and confirm only what you have actually checked.",
      action: "Open readiness",
      destination: "/my-shift?tab=readiness",
      tone: "blue",
    };
  }
  if (licenceTask) {
    const due = licenceTask.dueAt ? new Date(licenceTask.dueAt).toLocaleDateString() : null;
    if (licenceTask.identityMissing) {
      return {
        eyebrow: "Your profile",
        title: "Tell us your professional role",
        detail: `${licenceTask.institutionName} needs to know your role to tell whether a licence applies to you.`,
        action: "Set my role",
        destination: "/provider-profile#identity",
        tone: "amber",
      };
    }
    return {
      eyebrow: licenceTask.overdue ? "Overdue" : "Your licence",
      title: licenceTask.state === "expired" ? "Your professional licence has expired" : licenceTask.state === "rejected" || licenceTask.state === "revoked" ? "Your licence needs to be submitted again" : "Add your professional licence",
      detail: `${licenceTask.institutionName} tracks licences so renewals never lapse. A verified licence unlocks emergency-response roles and shows you as duty-ready.${due ? ` ${licenceTask.overdue ? "It was due" : "Please add it by"} ${due}.` : ""}`,
      action: "Add my licence",
      destination: "/provider-profile#professional-credentials",
      tone: licenceTask.overdue ? "red" : "amber",
    };
  }
  if (nextDuty) {
    const isErtl = Boolean(nextDuty.startDate);
    return {
      eyebrow: "Next shift",
      title: isErtl ? "Your next ERTL duty is scheduled" : "Your next UTL duty is scheduled",
      detail: isErtl
        ? `${nextDuty.departmentName ?? "Department"} · ${formatDutyDate(nextDuty.startDate)}–${formatDutyDate(nextDuty.endDate)}`
        : `${nextDuty.departmentName ?? "Department"} · ${formatDutyDate(nextDuty.shiftDate)} · ${formatDutyTime(nextDuty.shiftStartTime, nextDuty.shiftEndTime, nextDuty.shiftEndDayOffset)}`,
      action: "Open My Shift",
      destination: "/my-shift?tab=team",
      tone: "teal",
    };
  }
  return {
    eyebrow: "Ready when needed",
    title: "Open ResusGPS for bedside guidance",
    detail: "Use the structured emergency workflow when a seriously ill child needs assessment and action.",
    action: "Open ResusGPS",
    destination: "/resus",
    tone: "teal",
  };
}

function toneClasses(tone: Attention["tone"]) {
  return {
    red: "border-red-200 bg-red-50 text-red-950",
    amber: "border-amber-200 bg-amber-50 text-amber-950",
    blue: "border-blue-200 bg-blue-50 text-blue-950",
    teal: "border-teal-200 bg-teal-50 text-teal-950",
  }[tone];
}

export default function ProviderToday() {
  const { user, loading, isAuthenticated } = useAuth();
  const { hasInstitutionAccess } = useWorkspaceAccess();
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();
  const [offlineTeams, setOfflineTeams] = useState<any[] | null>(null);
  const [offlineDuties, setOfflineDuties] = useState<any | null>(null);
  const [offlineSnapshotAt, setOfflineSnapshotAt] = useState<number | null>(null);
  const [offlineSnapshotFreshness, setOfflineSnapshotFreshness] = useState<OfflineSnapshotFreshness | null>(null);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);

  useEffect(() => {
    const refreshOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", refreshOnline);
    window.addEventListener("offline", refreshOnline);
    return () => {
      window.removeEventListener("online", refreshOnline);
      window.removeEventListener("offline", refreshOnline);
    };
  }, []);

  const { data: nerpJourney } = trpc.nerp.getJourneyStatus.useQuery(undefined, {
    enabled: isAuthenticated,
    staleTime: 30_000,
    retry: 1,
  });
  const ierpSummaryQuery = trpc.ierp.getSummary.useQuery(undefined, {
    enabled: isAuthenticated,
    staleTime: 30_000,
    retry: 1,
  });
  const ahaEnrollmentsQuery = trpc.courses.getMyAhaEnrollments.useQuery(undefined, {
    enabled: isAuthenticated,
    staleTime: 30_000,
    retry: 1,
  });

  const membershipsQuery = trpc.institution.getMyMemberships.useQuery(undefined, {
    enabled: isAuthenticated,
    staleTime: 30_000,
    retry: 1,
  });
  const hasActiveMembership = Boolean(membershipsQuery.data?.some((membership) => membership.membershipStatus === "active"));
  const [secondaryQueriesReady, setSecondaryQueriesReady] = useState(false);
  useEffect(() => {
    if (!isAuthenticated || !hasActiveMembership) {
      setSecondaryQueriesReady(false);
      return;
    }
    const timer = window.setTimeout(() => setSecondaryQueriesReady(true), 250);
    return () => window.clearTimeout(timer);
  }, [hasActiveMembership, isAuthenticated]);
  const activationsQuery = trpc.iers.getMyActivations.useQuery(undefined, {
    enabled: isAuthenticated && hasActiveMembership,
    staleTime: 15_000,
    // ProviderActivationAlert owns the urgent five-second poll globally. This
    // observer reads the shared cache without starting a second timer.
    refetchInterval: false,
    retry: 1,
  });
  const dutiesQuery = trpc.institution.getMyProviderDutyAssignments.useQuery(undefined, {
    enabled: isAuthenticated && hasActiveMembership && secondaryQueriesReady,
    staleTime: 15_000,
    retry: 1,
  });
  const teamsQuery = trpc.iersShiftTeam.listMyShiftTeams.useQuery({ horizonDays: 0 }, {
    enabled: isAuthenticated && hasActiveMembership,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });
  const licenceTasksQuery = trpc.institutionLicenceFollowup.myTasks.useQuery(undefined, { staleTime: 60_000, retry: 1 });
  const readinessQuery = trpc.iers.getMyShiftReadiness.useQuery(undefined, {
    enabled: isAuthenticated && hasActiveMembership && secondaryQueriesReady,
    staleTime: 30_000,
    retry: 1,
  });

  useEffect(() => {
    if (!user?.id || !teamsQuery.data) return;
    const savedAt = Date.now();
    void saveOfflineSnapshot({
      key: offlineStoreKeys.providerTeams(user.id, 0),
      kind: "iers_shift_snapshot",
      aggregateId: String(user.id),
      actorId: user.id,
      version: savedAt.toString(),
      payload: teamsQuery.data,
      savedAt,
      staleAfterMs: 15 * 60 * 1000,
      expiresAt: savedAt + 8 * 60 * 60 * 1000,
      lastServerSyncAt: savedAt,
    });
  }, [teamsQuery.data, user?.id]);

  useEffect(() => {
    if (!user?.id || !dutiesQuery.data) return;
    const savedAt = Date.now();
    void saveOfflineSnapshot({
      key: offlineStoreKeys.providerDuties(user.id),
      kind: "iers_shift_snapshot",
      aggregateId: String(user.id),
      actorId: user.id,
      version: savedAt.toString(),
      payload: dutiesQuery.data,
      savedAt,
      staleAfterMs: 15 * 60 * 1000,
      expiresAt: savedAt + 8 * 60 * 60 * 1000,
      lastServerSyncAt: savedAt,
    });
  }, [dutiesQuery.data, user?.id]);

  useEffect(() => {
    if (!user?.id || (teamsQuery.data && dutiesQuery.data)) return;
    let cancelled = false;
    void Promise.all([
      getOfflineSnapshot<any[]>(offlineStoreKeys.providerTeams(user.id, 0), user.id),
      getOfflineSnapshot<any>(offlineStoreKeys.providerDuties(user.id), user.id),
    ]).then(([teamsSnapshot, dutiesSnapshot]) => {
      if (cancelled) return;
      const teamFreshness = teamsSnapshot ? getOfflineSnapshotFreshness(teamsSnapshot, Date.now(), 15 * 60 * 1000) : null;
      const dutyFreshness = dutiesSnapshot ? getOfflineSnapshotFreshness(dutiesSnapshot, Date.now(), 15 * 60 * 1000) : null;
      const usableTeamSnapshot = teamsSnapshot && teamFreshness !== "expired" ? teamsSnapshot : null;
      const usableDutySnapshot = dutiesSnapshot && dutyFreshness !== "expired" ? dutiesSnapshot : null;
      const freshness = [teamFreshness, dutyFreshness].includes("stale") ? "stale" : (usableTeamSnapshot || usableDutySnapshot ? "fresh" : null);
      setOfflineSnapshotFreshness(freshness as OfflineSnapshotFreshness | null);
      if (usableTeamSnapshot?.payload) {
        setOfflineTeams(usableTeamSnapshot.payload);
        setOfflineSnapshotAt(Math.max(usableTeamSnapshot.savedAt, usableDutySnapshot?.savedAt ?? 0));
      }
      if (usableDutySnapshot?.payload) {
        setOfflineDuties(usableDutySnapshot.payload);
        setOfflineSnapshotAt((current) => Math.max(current ?? 0, usableDutySnapshot.savedAt));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dutiesQuery.data, teamsQuery.data, user?.id]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-xl">
          <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Preparing your provider workspace…
          </CardContent>
        </Card>
      </div>
    );
  }

  const displayTeams = teamsQuery.data ?? offlineTeams ?? [];
  const displayDuties = dutiesQuery.data ?? offlineDuties;
  const hasOfflineSnapshot = !isOnline && (Boolean(offlineTeams) || Boolean(offlineDuties));
  const activeMemberships = (membershipsQuery.data ?? []).filter(
    (membership) => membership.membershipStatus === "active",
  );
  const primaryMembership = activeMemberships[0];
  const myWorkspaceQuery = trpc.institutionAccountability.getMyWorkspace.useQuery(
    { institutionId: primaryMembership?.institutionalAccountId },
    { enabled: isAuthenticated && Boolean(primaryMembership), staleTime: 60_000, retry: 1 },
  );
  const pendingMembership = (membershipsQuery.data ?? []).find((membership) => membership.isPendingInvite);
  const activeActivations = activationsQuery.data ?? [];
  const teams = displayTeams;
  const currentTeam = teams.find((team) => team.teamState === "current") ?? null;
  const currentPendingRole = teams
    .flatMap((team) => team.assignments)
    .find(
      (assignment) =>
        assignment.isCurrentUser &&
        ["approved", "pending_acceptance"].includes(assignment.assignmentStatus),
    );
  const pendingReadiness = (readinessQuery.data ?? []).some((shift) => !shift.readinessSignOffAt);
  const nextUtl = displayDuties?.nextUtl ?? null;
  const nextErtl = displayDuties?.nextErtl ?? null;
  const nextDuty = nextUtl ?? nextErtl;
  // An expired licence blocks the live-activation list on purpose (safety). That is a licence problem, not a system failure.
  const activationsLicenceBlocked = (activationsQuery.error as { data?: { code?: string } } | null)?.data?.code === "PRECONDITION_FAILED";
  const authoritativeWorkplaceError = [
    membershipsQuery,
    ...(activationsLicenceBlocked ? [] : [activationsQuery]),
    dutiesQuery,
    teamsQuery,
    readinessQuery,
  ].some((query) => query.isError);
  const workplaceDataLoading = membershipsQuery.isLoading || (hasActiveMembership && (!secondaryQueriesReady || [activationsQuery, dutiesQuery, teamsQuery, readinessQuery].some((query) => query.isLoading && !hasOfflineSnapshot)));
  const attention = authoritativeWorkplaceError
    ? buildProviderTodayUnverifiedAttention()
    : activationsLicenceBlocked
    ? {
        eyebrow: "Your licence",
        title: "Renew your nursing licence to see emergency activations",
        detail: "Your licence is expired, so live emergency activations are hidden from you until a current licence is verified. Your emergency tools remain available.",
        action: "Update my licence",
        destination: "/provider-profile#professional-credentials",
        tone: "amber" as const,
      }
    : workplaceDataLoading
    ? {
        eyebrow: "Checking your workspace",
        title: "Checking for a provider action",
        detail: "Your emergency tools are ready. We are checking for any dated duty, activation, or readiness task.",
        action: "Open ResusGPS",
        destination: "/resus",
        tone: "teal" as const,
      }
    : buildProviderTodayAttention({
        activeActivation: activeActivations[0] ? { location: activeActivations[0].location, department: activeActivations[0].department, activationType: activeActivations[0].activationType, priority: activeActivations[0].priority, bedNumber: activeActivations[0].bedNumber, institution: activeActivations[0].companyName, triggeredAt: activeActivations[0].triggeredAt } : null,
        pendingMembership: pendingMembership ? { companyName: pendingMembership.companyName } : null,
        currentPendingRole: currentPendingRole ? { roleScope: currentPendingRole.roleScope, roleKey: currentPendingRole.roleKey } : null,
        pendingReadiness,
        nextUtl,
        nextErtl,
        licenceTask: licenceTasksQuery.data?.[0] ?? null,
      });

  const ierpSummary = ierpSummaryQuery.data;
  const ierpBlsEnrollment = ierpSummary?.aha.find((entry) => entry.programType === "bls");
  const ierpAclsEnrollment = ierpSummary?.aha.find((entry) => entry.programType === "acls");
  const ierpNextAction = ierpSummary
    ? getIerpNextAction({
        bls: ierpBlsEnrollment
          ? { id: ierpBlsEnrollment.id, courseId: ierpBlsEnrollment.courseId, cognitiveComplete: !!ierpBlsEnrollment.cognitiveModulesComplete }
          : undefined,
        acls: ierpAclsEnrollment
          ? { id: ierpAclsEnrollment.id, courseId: ierpAclsEnrollment.courseId, cognitiveComplete: !!ierpAclsEnrollment.cognitiveModulesComplete }
          : undefined,
        phaseStatus: ierpSummary.phaseStatus,
        phase1Complete: ierpSummary.phase1Complete,
        paymentComplete: ierpSummary.payment.status === "paid_in_full",
        lifecycleStatus: ierpSummary.lifecycleStatus,
      })
    : null;
  const ierpCoursePath = ierpNextAction?.destination ?? (ierpBlsEnrollment
    ? `${getProviderCourseDestination("bls", ierpBlsEnrollment.id, "/learner-dashboard", ierpBlsEnrollment.courseId ?? undefined)}&pathway=ierp`
    : null);
  const ierpCourseLabel = ierpNextAction?.label === "Continue IERP ACLS learning"
    ? "Continue ACLS coursework"
    : ierpNextAction?.label === "Submit IERP Phase 1 evidence"
      ? "Upload Life Support certificates"
      : ierpNextAction?.label === "Continue IERP Phase 2 simulations"
        ? "Open IERP simulations"
        : ierpBlsEnrollment?.cognitiveModulesComplete
          ? "Continue ACLS coursework"
          : ierpBlsEnrollment
            ? "Continue BLS coursework"
            : "Start BLS coursework";
  const ierpAccessLocked = ierpSummary?.payment.cognitiveAccessLocked ?? false;
  const activeSimulationEnrollment = (ahaEnrollmentsQuery.data ?? []).find(
    (enrollment) => Number(enrollment.progressPercentage ?? 0) < 100 || !enrollment.practicalSkillsSignedOff,
  );
  const simulationCourseLabel = activeSimulationEnrollment
    ? activeSimulationEnrollment.programType.toUpperCase()
    : null;

  const isRefreshing =
    membershipsQuery.isFetching ||
    activationsQuery.isFetching ||
    dutiesQuery.isFetching ||
    teamsQuery.isFetching ||
    readinessQuery.isFetching;

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-5 sm:py-7">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold text-slate-950">
              Welcome back{user.name ? `, ${user.name.split(" ")[0]}` : ""}
            </h1>
          </div>
          {isRefreshing && <Loader2 className="mt-2 h-4 w-4 shrink-0 animate-spin text-slate-400" aria-label="Refreshing" />}
        </header>

        {/* A role the institution has offered must never be hidden: answer it from the top of Today. */}
        <ProviderInstitutionRoleAssignmentsCard pendingOnly />

        <div className="space-y-3" data-testid="today-front-door">
          <div className="rounded-xl border-2 border-teal-300 bg-white p-4 text-left shadow-sm">
            <button type="button" onClick={() => setLocation("/code-ready/home")} className="block w-full text-left transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">
              <p className="text-base font-semibold text-slate-900">Code Ready — your main readiness pathway</p>
              <p className="mt-1 text-sm text-slate-500">Build BLS and ACLS readiness, practise with your team, and see the next action from one dashboard.</p>
            </button>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <a href="/code-ready-community" className="inline-flex min-h-10 items-center rounded-md border border-teal-300 px-3 text-xs font-semibold text-teal-800 hover:bg-teal-50">Free community simulations</a>
              <ShareCommunityButton compact />
            </div>
          </div>
          <details className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">Looking for an AHA course directly?</summary>
            <p className="mt-2 text-xs text-slate-500">AHA Direct remains available for learners who specifically need a standalone BLS, ACLS, PALS or NRP course. Code Ready is the recommended route for hospital readiness.</p>
            <button type="button" onClick={() => setLocation("/aha-courses")} className="mt-3 min-h-10 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Open AHA Direct</button>
          </details>
        </div>

        {!hasInstitutionAccess && !hasActiveMembership ? (
          <button type="button" onClick={() => setLocation("/institutional-onboarding")} className="block w-full rounded-xl border border-dashed border-slate-300 bg-white p-3 text-left text-sm text-slate-700 hover:border-slate-400" data-testid="add-institution-entry">
            <span className="font-medium">Run a hospital or training team?</span> Set up your institution's workspace with this same account.
          </button>
        ) : null}

        <ContextHeader
          workspace="Today"
          title="Overview"
          description="Your personal starting point for duty, readiness, credentials, learning, and safe response."
          institution={primaryMembership?.companyName ?? (activeMemberships.length > 1 ? `${activeMemberships.length} active institutions` : null)}
          department={activeMemberships.length === 1 ? primaryMembership?.department : null}
          scope={activeMemberships.length === 1 ? (primaryMembership?.staffRole && primaryMembership.staffRole !== "other" ? primaryMembership.staffRole.replaceAll("_", " ") : null) : "Confirm scope before institution-sensitive actions"}
          status={isRefreshing ? "Refreshing" : activeMemberships.length > 1 ? "Multiple institutions" : primaryMembership ? "Current workplace" : "No workplace linked"}
        />

        {activeMemberships.length === 1 ? <MyRolesStrip roles={myWorkspaceQuery.data?.myRoles} className="-mt-2 px-1" /> : null}

        <ProviderOrientationActionCentre
          attention={attention}
          hasActiveMembership={hasActiveMembership}
          activeMembershipCount={activeMemberships.length}
          hasPendingMembership={Boolean(pendingMembership)}
          onOpenProfile={() => setLocation("/provider-profile")}
          onOpenShift={() => setLocation("/my-shift")}
          onOpenLearn={() => setLocation("/learn")}
          onOpenRecords={() => setLocation("/workplaces")}
          onOpenResus={() => setLocation("/resus")}
        />

        {hasOfflineSnapshot && (
          <Alert className="border-amber-200 bg-amber-50 text-amber-950">
            <WifiOff className="h-4 w-4" />
            <AlertTitle>{offlineSnapshotFreshness === "stale" ? "Showing a stale shift snapshot" : "Showing the last saved shift snapshot"}</AlertTitle>
            <AlertDescription>
              {offlineSnapshotAt ? `Saved ${new Date(offlineSnapshotAt).toLocaleString()}. ` : ""}This is read-only offline information and may no longer match the live roster. Activations, notifications, role acceptance, staffing changes, and readiness sign-off require a live connection.
            </AlertDescription>
          </Alert>
        )}

        <IersNotificationSetup enabled={hasActiveMembership && isOnline} />

        <HideWhenSwitched>
        {nerpJourney ? (
          <div className="space-y-2">
            <ProgramJourneyCard title={nerpJourney.programName} subtitle="Programme progress is an orientation aid, not a clinical competence score." percentComplete={nerpJourney.percentComplete} phases={nerpJourney.phases} nextAction={nerpJourney.nextAction} compact />
            <LeaveProgramLink program="nerp" />
          </div>
        ) : null}
        </HideWhenSwitched>

        <HideWhenSwitched>
        {ierpSummaryQuery.isLoading || ierpSummaryQuery.isError || ierpSummaryQuery.data ? (
        <Card className="border-2 border-indigo-300 bg-indigo-50 shadow-sm">
          <CardHeader className="pb-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Intern Emergency Readiness</p>
            <CardTitle className="text-lg text-indigo-950">IERP coursework</CardTitle>
            <CardDescription className="text-indigo-900/75">
              One guided route: BLS → ACLS → AHA evidence → online simulations.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {ierpSummaryQuery.isLoading ? (
              <p className="flex items-center gap-2 text-sm text-indigo-900">
                <Loader2 className="h-4 w-4 animate-spin" /> Checking your IERP learning status…
              </p>
            ) : ierpSummaryQuery.isError ? (
              <div className="space-y-2">
                <p className="text-sm text-indigo-950">We could not confirm your IERP enrolment or learning progress. No course access or progress has been changed.</p>
                <Button type="button" variant="outline" onClick={() => void ierpSummaryQuery.refetch()}>
                  Retry IERP progress check
                </Button>
              </div>
            ) : !ierpSummaryQuery.data ? (
              <Button type="button" className="bg-indigo-700 text-white hover:bg-indigo-800" onClick={() => setLocation("/programs/ierp/enroll")}>
                Open IERP enrollment <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            ) : ierpAccessLocked ? (
              <div className="space-y-2">
                <p className="text-sm text-indigo-950">IERP learning is currently payment-locked. Open the programme page to complete the required payment.</p>
                <Button type="button" className="bg-indigo-700 text-white hover:bg-indigo-800" onClick={() => setLocation("/programs/ierp/enroll")}>
                  Open IERP payment <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            ) : ierpCoursePath ? (
              <Button type="button" className="bg-indigo-700 text-white hover:bg-indigo-800" onClick={() => setLocation(ierpCoursePath)}>
                {ierpCourseLabel} <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            ) : (
              <Button type="button" className="bg-indigo-700 text-white hover:bg-indigo-800" onClick={() => setLocation("/programs/ierp/enroll")}>
                Open IERP programme <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            )}
            {ierpSummaryQuery.data ? <div className="mt-3"><LeaveProgramLink program="ierp" /></div> : null}
          </CardContent>
        </Card>
        ) : null}
        </HideWhenSwitched>

        <Card className="border-2 border-violet-300 bg-violet-50 shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-violet-700" />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">
                  {simulationCourseLabel ? `${simulationCourseLabel} simulation` : "Simulation practice"}
                </p>
                <p className="font-semibold text-violet-950">
                  {simulationCourseLabel ? `Continue your ${simulationCourseLabel} simulation` : "Explore the Simulation Hub"}
                </p>
                <p className="mt-0.5 text-xs text-violet-900/75">
                  Practise changing emergency scenarios before your practical session. Saved attempts stay attached to the selected course.
                </p>
              </div>
            </div>
            <Button type="button" className="shrink-0 bg-violet-700 text-white hover:bg-violet-800" onClick={() => setLocation("/simulation-hub")}>
              {simulationCourseLabel ? "Continue mission" : "Explore simulations"} <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>

        <MyReadinessBrief />

        <MyDutiesCard days={7} compact />

        {hasActiveMembership ? <LifeSupportPrompt /> : null}

        <ProviderTodayActivationCard
          currentTeam={currentTeam ? { teamId: currentTeam.teamId, institutionId: currentTeam.institutionId, poleName: currentTeam.poleName } : null}
          isLoading={teamsQuery.isLoading || membershipsQuery.isLoading}
          hasActiveMembership={hasActiveMembership}
        />

        <Card className={`overflow-hidden border ${toneClasses(attention.tone)}`}>
          <CardHeader className="pb-3">
            <p className="text-xs font-semibold uppercase tracking-wide opacity-70">{attention.eyebrow}</p>
            <CardTitle className="mt-1 text-lg">{attention.title}</CardTitle>
            <CardDescription className="text-current/75">{attention.detail}</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <Button
              type="button"
              className={attention.tone === "red" ? "bg-red-700 text-white hover:bg-red-800" : "bg-teal-800 text-white hover:bg-teal-900"}
              onClick={() => setLocation(attention.destination)}
            >
              {attention.action} <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>

        {authoritativeWorkplaceError ? (
          <Alert className="border-amber-200 bg-amber-50 text-amber-950">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Workplace actions could not be verified</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center gap-2 text-amber-900/80">
              Do not interpret the action list as empty until the failed source has refreshed. Your emergency tools remain available.
              <Button type="button" size="sm" variant="outline" onClick={() => { void membershipsQuery.refetch(); void activationsQuery.refetch(); void dutiesQuery.refetch(); void teamsQuery.refetch(); void utils.iers.getMyShiftReadiness.invalidate(); }}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        <section aria-labelledby="quick-actions-heading">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="quick-actions-heading" className="text-sm font-semibold text-slate-900">Open a workspace</h2>
            <span className="text-xs text-slate-500">Choose only what you need</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setLocation("/resus")} className="rounded-xl border border-red-200 bg-white p-4 text-left shadow-sm transition hover:border-red-300 hover:bg-red-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500">
              <Siren className="h-5 w-5 text-red-700" />
              <p className="mt-3 text-sm font-semibold text-slate-900">ResusGPS</p>
              <p className="mt-1 text-xs text-slate-500">Bedside emergency guidance</p>
            </button>
            <button type="button" onClick={() => setLocation("/my-shift")} className="rounded-xl border border-teal-200 bg-white p-4 text-left shadow-sm transition hover:border-teal-300 hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">
              <Users className="h-5 w-5 text-teal-700" />
              <p className="mt-3 text-sm font-semibold text-slate-900">My Shift</p>
              <p className="mt-1 text-xs text-slate-500">ERT, duties, readiness, reports</p>
            </button>
            <button type="button" onClick={() => setLocation("/learn")} className="rounded-xl border border-violet-200 bg-white p-4 text-left shadow-sm transition hover:border-violet-300 hover:bg-violet-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
              <BookOpen className="h-5 w-5 text-violet-700" />
              <p className="mt-3 text-sm font-semibold text-slate-900">Learn</p>
              <p className="mt-1 text-xs text-slate-500">Fellowship and AHA training</p>
            </button>
            <button type="button" onClick={() => setLocation("/my-progress")} className="rounded-xl border border-blue-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-300 hover:bg-blue-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <FileText className="h-5 w-5 text-blue-700" />
              <p className="mt-3 text-sm font-semibold text-slate-900">Progress & records</p>
              <p className="mt-1 text-xs text-slate-500">Life support, CPD, goals, certificates</p>
            </button>
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-3">
          <Button type="button" variant="outline" className="h-auto justify-start gap-2 bg-white py-3" onClick={() => setLocation("/care-signal")}>
            <HeartPulse className="h-4 w-4 text-blue-700" /> Report to Care Signal
          </Button>
          <Button type="button" variant="outline" className="h-auto justify-start gap-2 bg-white py-3" onClick={() => setLocation("/code-signal")}>
            <BellRing className="h-4 w-4 text-amber-700" /> Anonymous Code Signal
          </Button>
          <Button type="button" variant="outline" className="h-auto justify-start gap-2 bg-white py-3" onClick={() => setLocation("/iers/orientation")}>
            <ClipboardCheck className="h-4 w-4 text-teal-700" /> IERS guide
          </Button>
          <Button type="button" variant="outline" className="h-auto justify-start gap-2 bg-white py-3" onClick={() => setLocation("/learning/guide")}>
            <BookOpen className="h-4 w-4 text-violet-700" /> Learning guide
          </Button>
          <Button type="button" variant="outline" className="h-auto justify-start gap-2 bg-white py-3" onClick={() => setLocation("/activation-scan")}>
            <ScanLine className="h-4 w-4 text-red-700" /> Scan case QR
          </Button>
        </div>

        {!membershipsQuery.isLoading && !membershipsQuery.isError && activeMemberships.length === 0 ? (
          <p className="text-center text-xs text-slate-500">No active facility workspace is linked yet. You can still use ResusGPS, Learn, and My Records.</p>
        ) : null}

        {(teams.length > 0 || nextDuty || pendingReadiness) && (
          <p className="flex items-center justify-center gap-2 text-center text-xs text-slate-500">
            <CalendarClock className="h-3.5 w-3.5" />
            Your full dated rota and operational controls are in My Shift.
          </p>
        )}

        {!workplaceDataLoading && !authoritativeWorkplaceError && !activeActivations.length && !currentPendingRole && !pendingReadiness && !nextDuty && !teams.length ? (
          <div className="flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> No provider action is waiting right now.
          </div>
        ) : null}
      </div>
    </div>
  );
}
