import { InstitutionDepartmentFile } from "@/components/InstitutionDepartmentFile";
import { Fold } from "@/components/Fold";
import { useEffect, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Users, Link2, Building2, ShieldCheck, ArrowRight, UserRound } from "lucide-react";
import {
  resolveAdministrationLocation,
  buildAdministrationUrl,
  type PeopleView,
  type PeopleFocus,
} from "@shared/institution-administration-location";
import { trpc } from "@/lib/trpc";
import { InstitutionPeopleRolesPanel } from "@/components/InstitutionPeopleRolesPanel";
import { RoleRegister } from "./RoleRegister";
import { InstitutionDepartmentReconciliationPanel } from "@/components/InstitutionDepartmentReconciliationPanel";
import { AccountAdminsWidget } from "@/components/AccountAdminsWidget";
import { InstitutionVerificationCard } from "@/components/InstitutionVerificationCard";
import { LegacyMemberReviewPanel } from "@/components/LegacyMemberReviewPanel";
import { LicenceFollowUpPanel } from "@/components/LicenceFollowUpPanel";
import { LicenceReviewQueue } from "@/components/LicenceReviewQueue";
import { PendingLinkRequestsWidget } from "@/components/PendingLinkRequestsWidget";
import StaffBulkImport from "@/components/StaffBulkImport";
import { AddStaffMember } from "@/components/AddStaffMember";
import { PeopleNeedsAttention } from "./PeopleNeedsAttention";
import { SetupChecklist } from "./SetupChecklist";
import { MismatchInbox } from "./MismatchInbox";
import { choosePeopleAccessView } from "./people-access-navigation";
import { buildRoleRegister } from "@shared/institution-role-register";

function locationFromWindow() {
  return typeof window === "undefined"
    ? { lane: "institution" as const }
    : resolveAdministrationLocation(window.location.search);
}

export function PeopleAccessShell({
  institutionId,
  institutionProfileReady = true,
}: {
  institutionId: number;
  institutionProfileReady?: boolean;
}) {
  const location = locationFromWindow();
  const explicitView = location.peopleView;
  const [view, setView] = useState<PeopleView>(
    choosePeopleAccessView({ explicitView })
  );
  const institutionQueryEnabled = Number.isInteger(institutionId) && institutionId > 0;
  const staffQuery = trpc.institution.getStaffMembers.useQuery(
    { institutionId, includeRemoved: false },
    { enabled: institutionQueryEnabled, retry: 1, staleTime: 30_000 }
  );
  const linksQuery = trpc.institution.getPendingLinkRequests.useQuery(
    { institutionId },
    { enabled: institutionQueryEnabled, retry: 1, staleTime: 30_000 }
  );
  const mismatchQuery = trpc.institution.getDepartmentMismatchReports.useQuery(
    { institutionId },
    { enabled: institutionQueryEnabled, retry: 1, staleTime: 30_000 }
  );
  const departmentsQuery = trpc.institution.getFacilityDepartments.useQuery(
    { institutionId },
    { enabled: institutionQueryEnabled, retry: 1, staleTime: 60_000 }
  );
  const productRolesQuery = trpc.institutionProducts.listProductRoles.useQuery(
    { institutionId },
    { staleTime: 30_000 }
  );
  const consumedFocus = useRef(false);
  const [focus, setFocus] = useState(location.focus);
  const setPeopleView = (next: PeopleView, nextFocus?: PeopleFocus) => {
    setView(next);
    if (typeof window !== "undefined")
      window.history.replaceState(
        null,
        "",
        buildAdministrationUrl({
          institutionId,
          lane: "institution",
          peopleView: next,
          focus: nextFocus,
        })
      );
  };
  useEffect(() => {
    if (
      !explicitView &&
      !consumedFocus.current &&
      !location.focus &&
      !staffQuery.isLoading &&
      !linksQuery.isLoading &&
      !mismatchQuery.isLoading &&
      !staffQuery.isError &&
      !linksQuery.isError &&
      !mismatchQuery.isError
    ) {
      const missingDepartments = (staffQuery.data ?? []).filter(
        row =>
          !row.removedAt &&
          row.membershipStatus !== "ended" &&
          !row.department?.trim()
      ).length;
      setView(
        choosePeopleAccessView({
          explicitView,
          attentionCount:
            (linksQuery.data?.length ?? 0) +
            (mismatchQuery.data?.length ?? 0) +
            missingDepartments,
        })
      );
    }
    if (consumedFocus.current || !location.focus) return;
    consumedFocus.current = true;
    setView(
      location.focus.kind === "link-request" ||
        location.focus.kind === "mismatch"
        ? "inbox"
        : "roles"
    );
    setFocus(location.focus);
  }, [
    explicitView,
    location.focus,
    staffQuery.data,
    staffQuery.isError,
    staffQuery.isLoading,
    linksQuery.data,
    linksQuery.isError,
    linksQuery.isLoading,
    mismatchQuery.data,
    mismatchQuery.isError,
    mismatchQuery.isLoading,
  ]);
  const focusTarget =
    focus?.kind === "link-request" || focus?.kind === "mismatch"
      ? focus
      : undefined;
  const productRolesReady =
    !productRolesQuery.isError && !productRolesQuery.isLoading;
  const roleRegister = buildRoleRegister({
    departments: { unavailable: true },
    admins: { unavailable: true },
    productRoles: productRolesReady ? productRolesQuery.data ?? [] : { unavailable: true },
    heads: { unavailable: true },
    ercos: { unavailable: true },
    cpdCoordinators: { unavailable: true },
  });
  const requiredInstitutionRoles = roleRegister.institutionWide.filter(slot =>
    slot.kind === "iers_coordinator" || slot.kind === "cpd_coordinator"
  );
  const keyRolesComplete =
    requiredInstitutionRoles.length === 2 &&
    requiredInstitutionRoles.every(slot =>
      slot.status === "active" || slot.status === "pending_acceptance"
    );
  const checklistInputs = {
    institutionProfile: institutionProfileReady,
    staffRoster: staffQuery.isError || staffQuery.isLoading ? null : (staffQuery.data?.length ?? 0) > 0,
    peopleAccess: productRolesQuery.isError || productRolesQuery.isLoading ? null : keyRolesComplete,
    departments: departmentsQuery.isError || departmentsQuery.isLoading ? null : (departmentsQuery.data?.length ?? 0) > 0,
    accessLinks: linksQuery.isError || linksQuery.isLoading ? null : (linksQuery.data?.length ?? 0) === 0,
  } as const;
  return (
    <main aria-labelledby="people-access-title" className="min-w-0 space-y-5 overflow-x-hidden">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="people-access-title" className="text-xl font-semibold">People & access</h2>
          <p className="text-sm text-muted-foreground">
            Maintain the institutional directory, responsibilities, departments,
            and account access.
          </p>
        </div>
        <Badge variant="outline" className="w-fit">
          Institution-scoped
        </Badge>
      </div>
      <div className="flex flex-col gap-4 rounded-xl border border-teal-200 bg-gradient-to-r from-teal-50 via-white to-orange-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-teal-700 p-2 text-white"><UserRound className="h-5 w-5" /></div>
          <div>
            <p className="font-semibold">Staff directory &amp; Staff 360</p>
            <p className="text-sm text-muted-foreground">Find a staff member, review what needs attention, and keep your search context.</p>
          </div>
        </div>
        <Button type="button" className="w-full shrink-0 sm:w-auto" onClick={() => { window.location.assign(`/institution/staff?institutionId=${institutionId}`); }}>
          Open Staff 360 <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
      <SetupChecklist activeView={view} inputs={checklistInputs} />
      <nav aria-label="People and access views">
      <Tabs
        value={view}
        onValueChange={value => setPeopleView(value as PeopleView)}
        className="min-w-0 space-y-5"
      >
        <TabsList className="grid h-auto w-full grid-cols-1 gap-1 min-[420px]:grid-cols-2 md:grid-cols-5">
          <TabsTrigger
            value="inbox"
            className="min-w-0 whitespace-normal px-2 py-2 text-xs sm:text-sm"
          >
            <Link2 className="mr-1.5 hidden h-4 w-4 sm:block" />
            Needs attention
          </TabsTrigger>
          <TabsTrigger
            value="roles"
            className="min-w-0 whitespace-normal px-2 py-2 text-xs sm:text-sm"
          >
            <ShieldCheck className="mr-1.5 hidden h-4 w-4 sm:block" />
            Roles
          </TabsTrigger>
          <TabsTrigger
            value="directory"
            className="min-w-0 whitespace-normal px-2 py-2 text-xs sm:text-sm"
          >
            <Users className="mr-1.5 hidden h-4 w-4 sm:block" />
            Staff directory
          </TabsTrigger>
          <TabsTrigger
            value="departments"
            className="min-w-0 whitespace-normal px-2 py-2 text-xs sm:text-sm"
          >
            <Building2 className="mr-1.5 hidden h-4 w-4 sm:block" />
            Departments
          </TabsTrigger>
          <TabsTrigger
            value="admins"
            className="min-w-0 whitespace-normal px-2 py-2 text-xs sm:text-sm"
          >
            <ShieldCheck className="mr-1.5 hidden h-4 w-4 sm:block" />
            Admins & access
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="mt-0 space-y-5">
          <PeopleNeedsAttention
            institutionId={institutionId}
            onOpen={setPeopleView}
          />
          <MismatchInbox institutionId={institutionId} focus={focusTarget} />
        </TabsContent>
        <TabsContent value="roles" className="mt-0">
          <RoleRegister institutionId={institutionId} focus={focus?.kind === "role" ? focus : undefined} />
          <details className="mt-5 rounded-lg border bg-muted/10 p-4">
            <summary className="cursor-pointer text-sm font-medium">Advanced access and responsibilities</summary>
            <div className="mt-4">
              <InstitutionPeopleRolesPanel institutionId={institutionId} initialSection="assignments" />
            </div>
          </details>
        </TabsContent>
        <TabsContent value="directory" className="mt-0 space-y-5">
          <LegacyMemberReviewPanel institutionId={institutionId} />
          <LicenceReviewQueue institutionId={institutionId} />
          <LicenceFollowUpPanel institutionId={institutionId} />
          <InstitutionPeopleRolesPanel
            institutionId={institutionId}
            initialSection="roster"
            hideSectionNavigation
          />
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Import staff</p>
              <p className="text-sm text-muted-foreground">
                Add roster-only people from the existing CSV workflow; access is
                never granted automatically.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                document
                  .getElementById("people-access-import")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              Open import
            </Button>
          </div>
          <div id="people-access-import" className="space-y-4">
            <AddStaffMember institutionId={institutionId} />
            <StaffBulkImport institutionId={institutionId} />
          </div>
        </TabsContent>
        <TabsContent value="departments" className="mt-0">
          <div className="space-y-6">
            <InstitutionDepartmentFile institutionId={institutionId} />
            <Fold id="department-reconciliation" title="Department names and mapping" hint="Fix department labels and map unrecognised ones">
              <InstitutionDepartmentReconciliationPanel
                institutionId={institutionId}
              />
            </Fold>
          </div>
        </TabsContent>
        <TabsContent
          value="admins"
          className="mt-0 grid min-w-0 gap-6 xl:grid-cols-2"
        >
          <AccountAdminsWidget institutionId={institutionId} />
          <InstitutionVerificationCard institutionId={institutionId} />
          <PendingLinkRequestsWidget
            institutionId={institutionId}
            focusRequestId={
              focus?.kind === "link-request" ? focus.id : undefined
            }
          />
        </TabsContent>
      </Tabs>
      </nav>
      <div aria-live="polite" aria-atomic="true" className="sr-only">People and access updates are announced here.</div>
    </main>
  );
}
