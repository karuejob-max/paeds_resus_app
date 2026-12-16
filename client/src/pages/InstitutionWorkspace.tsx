import { InstitutionBanner } from "@/components/InstitutionBrand";
import { InviteColleagues } from "@/components/InviteColleagues";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import ProviderInstitutionRoleAssignmentsCard from "@/components/ProviderInstitutionRoleAssignmentsCard";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Activity,
  ArrowRight,
  Building2,
  CreditCard,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  GraduationCap,
  FileText,
  HeartPulse,
  LayoutDashboard,
  LockKeyhole,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  ShieldCheck,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import InstitutionHomePanel from "@/components/InstitutionHomePanel";
import { Fold } from "@/components/Fold";
import { WorkspaceSwitcher } from "@/components/WorkspaceSwitcher";
import { setActiveWorkspaceLens } from "@/lib/workspace-lens-store";
import { applyWorkspaceToAccess, deriveWorkspaces, landingSection, WORKSPACE_LABEL, WORKSPACE_ORDER, type WorkspaceKind, type WorkspaceLens } from "@shared/institution-workspaces";
import { StepSwitcher } from "@/components/StepSwitcher";
import { IersWorkforceTab, resolveIersTab, workforceAnchor } from "@/lib/institution-readiness-navigation";
import { deriveInstitutionWorkspaceAccess } from "@/lib/institution-workspace-access";
import { buildAdministrationUrl, resolveAdministrationLocation } from "@shared/institution-administration-location";
import InstitutionMemberWorkspace from "@/components/InstitutionMemberWorkspace";
import { DepartmentAlertsCard } from "@/components/DepartmentAlertsCard";


// Each workspace area loads its own code when first opened, so the first screen arrives sooner
// (the whole workspace used to be one ~1 MB bundle). The rest is fetched in the background once idle.
const workspaceChunkLoaders = {
  DepartmentRolesPanel: () => import("@/components/DepartmentRolesPanel"),
  IersActivationPanel: () => import("@/components/IersActivationPanel"),
  IersDrillPanel: () => import("@/components/IersDrillPanel"),
  IersEvidencePanel: () => import("@/components/IersEvidencePanel"),
  IersExecutiveReportPanel: () => import("@/components/IersExecutiveReportPanel"),
  IersImplementationPlanPanel: () => import("@/components/IersImplementationPlanPanel"),
  ErtRosterPanel: () => import("@/components/ErtRosterPanel"),
  EquipmentAuditPanel: () => import("@/components/EquipmentAuditPanel"),
  InstitutionErcoGovernancePanel: () => import("@/components/InstitutionErcoGovernancePanel"),
  IersDepartmentSetupPanel: () => import("@/components/IersDepartmentSetupPanel"),
  InstitutionAccountabilityPanel: () => import("@/components/InstitutionAccountabilityPanel"),
  InstitutionReadinessBrief: () => import("@/components/ReadinessBriefView"),
  IersCoverageOrientationPanel: () => import("@/components/IersCoverageOrientationPanel"),
  InstitutionReportsInsightsCenter: () => import("@/components/InstitutionReportsInsightsCenter"),
  InstitutionalQualityBillingPanel: () => import("@/components/InstitutionalQualityBillingPanel"),
  DepartmentPeopleBrowser: () => import("@/components/DepartmentPeopleBrowser"),
  InternPlacementsPanel: () => import("@/components/InternPlacementsPanel"),
  IersReadinessTemplateAdminPanel: () => import("@/components/IersReadinessTemplateAdminPanel"),
  IersAdaptiveLearningPanel: () => import("@/components/IersAdaptiveLearningPanel"),
  InstitutionAdministrationPanel: () => import("@/components/InstitutionAdministrationPanel"),
  InstitutionConnectedServicesPanel: () => import("@/components/InstitutionConnectedServicesPanel"),
  InstitutionLearningOperationsPanel: () => import("@/components/InstitutionLearningOperationsPanel"),
  InstitutionalQiImprovementPanel: () => import("@/components/InstitutionalQiImprovementPanel"),
  DutyRotaPanel: () => import("@/components/DutyRotaPanel"),
} as const;
const DepartmentRolesPanel = lazy(() => workspaceChunkLoaders.DepartmentRolesPanel().then(m => ({ default: m.DepartmentRolesPanel })));
const IersActivationPanel = lazy(() => workspaceChunkLoaders.IersActivationPanel().then(m => ({ default: m.IersActivationPanel })));
const IersDrillPanel = lazy(() => workspaceChunkLoaders.IersDrillPanel().then(m => ({ default: m.IersDrillPanel })));
const IersEvidencePanel = lazy(() => workspaceChunkLoaders.IersEvidencePanel().then(m => ({ default: m.IersEvidencePanel })));
const IersExecutiveReportPanel = lazy(() => workspaceChunkLoaders.IersExecutiveReportPanel().then(m => ({ default: m.IersExecutiveReportPanel })));
const IersImplementationPlanPanel = lazy(() => workspaceChunkLoaders.IersImplementationPlanPanel().then(m => ({ default: m.IersImplementationPlanPanel })));
const ErtRosterPanel = lazy(() => workspaceChunkLoaders.ErtRosterPanel().then(m => ({ default: m.ErtRosterPanel })));
const EquipmentAuditPanel = lazy(() => workspaceChunkLoaders.EquipmentAuditPanel().then(m => ({ default: m.EquipmentAuditPanel })));
const InstitutionErcoGovernancePanel = lazy(() => workspaceChunkLoaders.InstitutionErcoGovernancePanel().then(m => ({ default: m.InstitutionErcoGovernancePanel })));
const IersDepartmentSetupPanel = lazy(() => workspaceChunkLoaders.IersDepartmentSetupPanel().then(m => ({ default: m.IersDepartmentSetupPanel })));
const InstitutionAccountabilityPanel = lazy(() => workspaceChunkLoaders.InstitutionAccountabilityPanel().then(m => ({ default: m.InstitutionAccountabilityPanel })));
const InstitutionReadinessBrief = lazy(() => workspaceChunkLoaders.InstitutionReadinessBrief().then(m => ({ default: m.InstitutionReadinessBrief })));
const IersCoverageOrientationPanel = lazy(() => workspaceChunkLoaders.IersCoverageOrientationPanel().then(m => ({ default: m.IersCoverageOrientationPanel })));
const InstitutionReportsInsightsCenter = lazy(() => workspaceChunkLoaders.InstitutionReportsInsightsCenter().then(m => ({ default: m.InstitutionReportsInsightsCenter })));
const InstitutionalQualityBillingPanel = lazy(() => workspaceChunkLoaders.InstitutionalQualityBillingPanel().then(m => ({ default: m.InstitutionalQualityBillingPanel })));
const DepartmentPeopleBrowser = lazy(() => workspaceChunkLoaders.DepartmentPeopleBrowser().then(m => ({ default: m.DepartmentPeopleBrowser })));
const InternPlacementsPanel = lazy(() => workspaceChunkLoaders.InternPlacementsPanel().then(m => ({ default: m.InternPlacementsPanel })));
const IersReadinessTemplateAdminPanel = lazy(workspaceChunkLoaders.IersReadinessTemplateAdminPanel);
const IersAdaptiveLearningPanel = lazy(workspaceChunkLoaders.IersAdaptiveLearningPanel);
const InstitutionAdministrationPanel = lazy(workspaceChunkLoaders.InstitutionAdministrationPanel);
const InstitutionConnectedServicesPanel = lazy(workspaceChunkLoaders.InstitutionConnectedServicesPanel);
const InstitutionLearningOperationsPanel = lazy(workspaceChunkLoaders.InstitutionLearningOperationsPanel);
const InstitutionalQiImprovementPanel = lazy(workspaceChunkLoaders.InstitutionalQiImprovementPanel);
const DutyRotaPanel = lazy(workspaceChunkLoaders.DutyRotaPanel);
function prefetchWorkspaceChunks() {
  for (const load of Object.values(workspaceChunkLoaders)) void load().catch(() => undefined);
}

type ProductKey = "iers" | "cpd_portal" | "ils_program";
type WorkspaceSection = "overview" | "iers" | "learning" | "reports" | "accountability" | "administration" | "connected" | "team";
type LearningNavigationTab = "overview" | "competency" | "cpd" | "intelligence" | "governance";
type AdministrationNavigationTab = "overview" | "institution" | "billing" | "program_operations" | "data_support";
type ProductStatus = "trial" | "active" | "grace" | "past_due" | "expired" | "suspended" | "cancelled" | "legacy_unclassified" | "not_subscribed" | "available";

function getInitialWorkspaceState(): { section: WorkspaceSection; iersTab: string; workforceTab: IersWorkforceTab; learningTab: LearningNavigationTab; adminTab: AdministrationNavigationTab } {
  if (typeof window === "undefined") return { section: "overview", iersTab: "command", workforceTab: "departments", learningTab: "overview", adminTab: "overview" };
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("section");
  const section: WorkspaceSection = requested === "cpd_portal" ? "learning" : requested === "learning" || requested === "iers" || requested === "reports" || requested === "accountability" || requested === "administration" || requested === "connected" || requested === "team" ? requested : "overview";
  const requestedWorkforceTab = params.get("workforceTab");
  const workforceTab: IersWorkforceTab = requestedWorkforceTab === "erco" || requestedWorkforceTab === "roster" || requestedWorkforceTab === "equipment" ? requestedWorkforceTab : "departments";
  const requestedIersTab = params.get("iersTab") || "command";
  const iersTab = resolveIersTab(requestedIersTab, workforceTab);
  const requestedLearningTab = params.get("learningTab");
  const learningTab: LearningNavigationTab = requestedLearningTab === "competency" || requestedLearningTab === "cpd" || requestedLearningTab === "intelligence" || requestedLearningTab === "governance" ? requestedLearningTab : "overview";
  const adminTab = resolveAdministrationLocation(params).lane as AdministrationNavigationTab;
  return { section, iersTab, workforceTab, learningTab, adminTab };
}

function canUseProduct(status: ProductStatus | undefined): boolean {
  return status === "trial" || status === "active" || status === "grace" || status === "past_due" || status === "legacy_unclassified";
}

function statusLabel(status: ProductStatus | undefined): string {
  switch (status) {
    case "active": return "Active";
    case "trial": return "Trial";
    case "grace": return "Grace period";
    case "past_due": return "Payment past due";
    case "expired": return "Expired — history preserved";
    case "suspended": return "Suspended";
    case "cancelled": return "Cancelled";
    case "legacy_unclassified": return "Legacy access — review pending";
    case "not_subscribed": return "Not subscribed";
    case "available": return "Available";
    default: return "Checking access";
  }
}

export default function InstitutionWorkspace() {
  useEffect(() => {
    const idle = (window as any).requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    const handle = idle(() => prefetchWorkspaceChunks());
    return () => { (window as any).cancelIdleCallback?.(handle); };
  }, []);
  const { isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const initialWorkspaceState = getInitialWorkspaceState();
  const [activeSection, setActiveSection] = useState<WorkspaceSection>(initialWorkspaceState.section);
  const [activeIersTab, setActiveIersTab] = useState(initialWorkspaceState.iersTab);
  const [activeLearningTab, setActiveLearningTab] = useState<LearningNavigationTab>(initialWorkspaceState.learningTab);
  const [activeAdminTab, setActiveAdminTab] = useState<AdministrationNavigationTab>(initialWorkspaceState.adminTab);
  const [expandedPortalSection, setExpandedPortalSection] = useState<WorkspaceSection | null>(initialWorkspaceState.section);
  // On a phone the navigation sits above the page. Start it closed so the page is what the person sees and scrolls.
  const [navigationOpen, setNavigationOpen] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches);
  const closeNavigationOnPhone = () => {
    if (typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches) {
      setNavigationOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const value = Number(new URLSearchParams(window.location.search).get("institutionId"));
    return Number.isInteger(value) && value > 0 ? value : null;
  });
  const legacyWorkforceTab = initialWorkspaceState.workforceTab;

  const setSection = (section: WorkspaceSection) => {
    setActiveSection(section);
    setExpandedPortalSection(section);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("section", section);
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    }
  };

  const setIersTab = (tab: string) => {
    setActiveIersTab(tab);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("iersTab", tab);
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    }
  };

  const setLearningTab = (tab: LearningNavigationTab) => {
    setActiveLearningTab(tab);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("section", "learning");
      params.set("learningTab", tab);
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    }
  };

  const setAdminTab = (tab: AdministrationNavigationTab) => {
    setActiveAdminTab(tab);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", buildAdministrationUrl({ institutionId: selectedInstitutionId ?? undefined, lane: tab }));
    }
  };

  const { data: workspacePreview, isLoading: workspacePreviewLoading } = trpc.institutionAccountability.getMyWorkspace.useQuery(undefined, {
    enabled: isAuthenticated,
    staleTime: 30_000,
  });
  const availableInstitutions = workspacePreview?.institutions ?? [];
  const resolvedInstitutionId = availableInstitutions.some(item => item.id === selectedInstitutionId)
    ? selectedInstitutionId
    : workspacePreview?.institution?.id ?? availableInstitutions[0]?.id ?? null;
  const { data: selectedInstitutionWorkspace, isLoading: selectedInstitutionLoading } = trpc.institutionAccountability.getMyWorkspace.useQuery(
    resolvedInstitutionId ? { institutionId: resolvedInstitutionId } : undefined,
    {
      enabled: isAuthenticated && resolvedInstitutionId != null && workspacePreview?.institution?.id !== resolvedInstitutionId,
      staleTime: 30_000,
    }
  );
  const myInstitution = selectedInstitutionWorkspace ?? workspacePreview;
  const institutionId = myInstitution?.institution?.id ?? resolvedInstitutionId;

  useEffect(() => {
    if (!availableInstitutions.length || resolvedInstitutionId == null) return;
    if (selectedInstitutionId === resolvedInstitutionId) return;
    setSelectedInstitutionId(resolvedInstitutionId);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("institutionId", String(resolvedInstitutionId));
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    }
  }, [availableInstitutions, resolvedInstitutionId, selectedInstitutionId]);

  useEffect(() => {
    if (activeIersTab !== "workforce" || legacyWorkforceTab === "departments" || typeof window === "undefined") return;
    window.requestAnimationFrame(() => document.getElementById(workforceAnchor(legacyWorkforceTab))?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [activeIersTab, legacyWorkforceTab]);
  const catalog = (myInstitution?.productAccess ?? []).filter(item => item.institutionId === institutionId);
  const baseAccess = {
    isInstitutionAdmin: myInstitution?.isInstitutionAdmin === true,
    roleKeys: myInstitution?.roleKeys ?? [],
    canViewAccountability: myInstitution?.canViewAccountability === true,
    canManageDepartmentRoles: myInstitution?.canManageDepartmentRoles === true && myInstitution?.isInstitutionAdmin !== true,
  };
  // Workspaces: one working view per capacity the person holds. The chosen one narrows what this page shows and, through a request
  // header, what the server returns. It never grants anything the person does not already have.
  const utils = trpc.useUtils();
  const workspaceStorageKey = resolvedInstitutionId ? `pr.workspace.${resolvedInstitutionId}` : null;
  const [chosenWorkspace, setChosenWorkspace] = useState<{ kind: WorkspaceKind; dept: number | null } | null>(() => {
    if (typeof window === "undefined") return null;
    const fromUrl = new URLSearchParams(window.location.search).get("workspace");
    if (fromUrl && WORKSPACE_ORDER.includes(fromUrl as WorkspaceKind)) return { kind: fromUrl as WorkspaceKind, dept: null };
    return null;
  });
  useEffect(() => {
    if (chosenWorkspace || !workspaceStorageKey) return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(workspaceStorageKey) ?? "null") as { kind?: string; dept?: number | null } | null;
      if (saved?.kind && WORKSPACE_ORDER.includes(saved.kind as WorkspaceKind)) setChosenWorkspace({ kind: saved.kind as WorkspaceKind, dept: saved.dept ?? null });
    } catch { /* a saved choice is a convenience only */ }
  }, [chosenWorkspace, workspaceStorageKey]);
  // A workspace chosen from the link (?workspace=) must stick too, or the next in-portal link drops the person back into another one.
  useEffect(() => {
    if (!chosenWorkspace || !workspaceStorageKey) return;
    try { window.localStorage.setItem(workspaceStorageKey, JSON.stringify(chosenWorkspace)); } catch { /* ignore */ }
  }, [chosenWorkspace, workspaceStorageKey]);
  const derivedWorkspaces = deriveWorkspaces({ roles: myInstitution?.myRoles ?? [], isInstitutionAdmin: baseAccess.isInstitutionAdmin, isPlatformAdmin: myInstitution?.platformAdmin === true });
  const selectedWorkspace = derivedWorkspaces.options.find(option => option.kind === chosenWorkspace?.kind) ?? derivedWorkspaces.options[0];
  const previewDepartmentId = selectedWorkspace?.preview ? chosenWorkspace?.dept ?? null : null;
  const activeLens: WorkspaceLens | null = selectedWorkspace && institutionId
    ? { k: selectedWorkspace.kind, i: institutionId, ...(selectedWorkspace.preview ? { p: true, d: previewDepartmentId ? [previewDepartmentId] : [] } : {}) }
    : null;
  // Set during render so the queries of this render already carry the chosen workspace.
  setActiveWorkspaceLens(activeLens);
  const lensKey = activeLens ? JSON.stringify(activeLens) : "";
  const [lastLensKey, setLastLensKey] = useState(lensKey);
  useEffect(() => {
    if (lensKey === lastLensKey) return;
    setLastLensKey(lensKey);
    if (lastLensKey) void utils.invalidate();
  }, [lensKey, lastLensKey, utils]);
  useEffect(() => () => setActiveWorkspaceLens(null), []);
  const selectWorkspace = (kind: WorkspaceKind) => {
    const next = { kind, dept: kind === chosenWorkspace?.kind ? chosenWorkspace?.dept ?? null : null };
    setChosenWorkspace(next);
    try { if (workspaceStorageKey) window.localStorage.setItem(workspaceStorageKey, JSON.stringify(next)); } catch { /* ignore */ }
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("workspace", kind);
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    }
    setSection(landingSection(kind));
  };
  const choosePreviewDepartment = (dept: number | null) => {
    if (!selectedWorkspace) return;
    const next = { kind: selectedWorkspace.kind, dept };
    setChosenWorkspace(next);
    try { if (workspaceStorageKey) window.localStorage.setItem(workspaceStorageKey, JSON.stringify(next)); } catch { /* ignore */ }
  };
  // The roles that belong to the chosen workspace only, so the Home does not list what you can do in your other capacities.
  const workspaceRoles = selectedWorkspace
    ? selectedWorkspace.preview
      ? [{ key: selectedWorkspace.kind, label: WORKSPACE_LABEL[selectedWorkspace.kind], scope: selectedWorkspace.scopeText }]
      : (myInstitution?.myRoles ?? []).filter(role => role.workspace === selectedWorkspace.kind)
    : myInstitution?.myRoles;
  const { isInstitutionAdmin, roleKeys, canViewAccountability, canManageDepartmentRoles } = selectedWorkspace
    ? applyWorkspaceToAccess(baseAccess, selectedWorkspace.kind, selectedWorkspace.preview)
    : baseAccess;
  const { hasIersRole, hasCpdRole, canOperateIers } = deriveInstitutionWorkspaceAccess(isInstitutionAdmin, roleKeys);
  // A Head or Deputy Head in their own workspace gets one working page: what needs them, their people, their team.
  const headFocused = selectedWorkspace?.kind === "head" && !isInstitutionAdmin;
  const hasInstitutionWideIers = isInstitutionAdmin || roleKeys.some(key => ["iers_chair", "iers_coordinator", "iers_governance"].includes(key));
  const visibleSection = (activeSection === "accountability" && !canViewAccountability) || (activeSection === "reports" && !canViewAccountability) || (activeSection === "connected" && !isInstitutionAdmin) || (activeSection === "team" && (!canManageDepartmentRoles || headFocused)) || (activeSection === "iers" && !hasIersRole) || (activeSection === "learning" && !hasCpdRole && !hasIersRole) ? "overview" : activeSection;
  const setupStatus = trpc.dutyRota.setupStatus.useQuery(
    resolvedInstitutionId ? { institutionId: resolvedInstitutionId } : { institutionId: 0 },
    { enabled: Boolean(resolvedInstitutionId), retry: false, staleTime: 30_000 }
  );
  const { data: adminInstitutionDetails } = trpc.institution.getDetails.useQuery(
    { institutionId: institutionId ?? 0 },
    {
      enabled: isAuthenticated && isInstitutionAdmin && institutionId != null && activeSection === "administration",
      staleTime: 30_000,
    },
  );

  // The shell and selected-tenant identity must become usable before slower
  // administration metadata arrives. Administration renders a safe fallback
  // and replaces it when this query resolves; it must not block Readiness,
  // Learning, or Accountability.
  const workspaceLoading = workspacePreviewLoading || selectedInstitutionLoading;
  const [slowWorkspaceLoad, setSlowWorkspaceLoad] = useState(false);

  useEffect(() => {
    if (!workspaceLoading) {
      setSlowWorkspaceLoad(false);
      return;
    }
    const timeout = window.setTimeout(() => setSlowWorkspaceLoad(true), 8_000);
    return () => window.clearTimeout(timeout);
  }, [workspaceLoading]);

  const productStatus = useMemo(() => {
    const getStatus = (key: ProductKey): ProductStatus | undefined => {
      const row = catalog?.find((item) => item.productKey === key);
      return row?.subscriptionStatus as ProductStatus | undefined;
    };
    return { iers: getStatus("iers"), cpd_portal: getStatus("cpd_portal"), ils_program: "available" as ProductStatus };
  }, [catalog]);

  if (workspaceLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-3">
              <Activity className="h-5 w-5 animate-pulse" />
              Loading the institution workspace…
            </CardTitle>
            <CardDescription>
              Checking your institution access and preparing the facility workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-20 rounded-lg bg-muted animate-pulse" />
            {slowWorkspaceLoad ? (
              <Alert className="border-amber-200 bg-amber-50 text-amber-950">
                <AlertDescription className="flex flex-wrap items-center gap-3">
                  <span>This is taking longer than expected. The workspace has not changed.</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => window.location.reload()}>
                    Retry workspace check
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => navigate("/home")}>
                    Open individual workspace
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!institutionId || !myInstitution?.institution) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle>Finish institution setup</CardTitle>
            <CardDescription>Your account is not linked to an institutional workspace yet.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate("/institutional-onboarding")}>Open institution setup <ArrowRight className="ml-2 h-4 w-4" /></Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const institutionName = myInstitution.institution.companyName || "Your institution";
  const iersEnabled = canUseProduct(productStatus.iers) && hasIersRole;
  const cpdEnabled = canUseProduct(productStatus.cpd_portal) && hasCpdRole;
  const memberWorkspace = selectedWorkspace?.kind === "member";

  return (
    <>
    <style>{`@media print { @page { size: A4; margin: 12mm 10mm; } body { background: #fff !important; } .institution-workspace-shell { min-height: 0 !important; padding: 0 !important; background: #fff !important; } .institution-workspace-content { max-width: none !important; padding: 0 !important; } }`}</style>
    <div className="institution-workspace-shell min-h-screen bg-slate-50/70 pb-20 dark:bg-slate-950/30 md:pb-0">
      <div className="mx-auto min-w-0 max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="institution-workspace-chrome mb-4 flex min-w-0 flex-col justify-between gap-3 md:mb-6 md:flex-row md:items-start md:gap-4 print:hidden">
          <div className="min-w-0">
            <InstitutionBanner
              institutionId={institutionId}
              institutionName={institutionName}
              roleText={selectedWorkspace?.label ?? (isInstitutionAdmin ? "Administrator" : "Scoped access")}
              scopeText={selectedWorkspace ? `${selectedWorkspace.scopeText}${selectedWorkspace.preview ? " (acting as, platform admin)" : ""}` : isInstitutionAdmin ? "Institution-wide administration" : "Assigned institutional responsibilities"}
              // The Working as bar already shows every role, so the chips are only needed when there is no bar to choose from.
              myRoles={derivedWorkspaces.options.length > 1 ? undefined : myInstitution?.myRoles}
            />
            <WorkspaceSwitcher options={derivedWorkspaces.options} selected={selectedWorkspace} waiting={derivedWorkspaces.waiting} previewDepartments={myInstitution?.previewDepartments ?? []} previewDepartmentId={previewDepartmentId} onSelect={selectWorkspace} onPreviewDepartment={choosePreviewDepartment} />
            {availableInstitutions.length > 1 ? (
              <label className="mt-3 flex max-w-md items-center gap-2 text-sm text-muted-foreground">
                <span className="shrink-0">Switch institution</span>
                <select
                  className="min-w-0 rounded-md border bg-background px-3 py-2 text-foreground"
                  value={institutionId ?? ""}
                  onChange={event => {
                    const nextId = Number(event.target.value);
                    if (!availableInstitutions.some(item => item.id === nextId)) return;
                    setSelectedInstitutionId(nextId);
                    const params = new URLSearchParams(window.location.search);
                    params.set("institutionId", String(nextId));
                    // Use the application router, not history.replaceState alone.
                    // The router update refreshes the tenant-scoped tRPC query and
                    // prevents a misleading state where the selector changes but
                    // the heading/data still belong to the previous institution.
                    navigate(`/institution?${params.toString()}`);
                  }}
                >
                  {availableInstitutions.map(item => <option key={item.id} value={item.id}>{item.companyName}</option>)}
                </select>
              </label>
            ) : null}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={navigationOpen}
            aria-controls="institution-workspace-navigation"
            onClick={() => setNavigationOpen(current => !current)}
            className="shrink-0 self-start"
          >
            {navigationOpen ? <PanelLeftClose className="mr-2 h-4 w-4" /> : <PanelLeftOpen className="mr-2 h-4 w-4" />}
            {navigationOpen ? "Hide menu" : "Open menu"}
          </Button>
        </div>

        <Suspense fallback={<div className="rounded-lg border bg-muted/30 p-6 text-sm text-muted-foreground">Opening…</div>}>
        <Tabs value={visibleSection} onValueChange={(value) => setSection(value as WorkspaceSection)} className="min-w-0">
          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:items-start">
            {navigationOpen ? <InstitutionPortalNavigation
              activeSection={visibleSection}
              expandedSection={expandedPortalSection}
              activeIersTab={activeIersTab}
              activeLearningTab={activeLearningTab}
              activeAdminTab={activeAdminTab}
              iersEnabled={iersEnabled}
              cpdEnabled={cpdEnabled}
              canOperateIers={canOperateIers}
              institutionWideIers={hasInstitutionWideIers}
              canViewAccountability={canViewAccountability}
              canManageDepartmentRoles={canManageDepartmentRoles}
              isInstitutionAdmin={isInstitutionAdmin}
              headFocused={headFocused}
              onNavigated={closeNavigationOnPhone}
              onToggleSection={section => setExpandedPortalSection(current => current === section ? null : section)}
              onSelectSection={setSection}
              onSelectIersTab={setIersTab}
              onSelectLearningTab={setLearningTab}
              onSelectAdminTab={setAdminTab}
              onOpenExternal={href => navigate(href)}
            /> : null}
            <div className="institution-workspace-content min-w-0">
              <TabsList className="sr-only">
                <TabsTrigger value="overview">Home</TabsTrigger>
                {canManageDepartmentRoles ? <TabsTrigger value="team">My department team</TabsTrigger> : null}
                {hasIersRole ? <TabsTrigger value="iers">Readiness</TabsTrigger> : null}
                {hasCpdRole || hasIersRole ? <TabsTrigger value="learning">Learning</TabsTrigger> : null}
                {canViewAccountability ? <TabsTrigger value="reports">Reports & Insights</TabsTrigger> : null}
                {canViewAccountability ? <TabsTrigger value="accountability">Accountability</TabsTrigger> : null}
                {isInstitutionAdmin ? <TabsTrigger value="administration">Administration</TabsTrigger> : null}
                {isInstitutionAdmin ? <TabsTrigger value="connected">Connected</TabsTrigger> : null}
              </TabsList>

          <TabsContent value="overview" className="space-y-6">
            {memberWorkspace ? <InstitutionMemberWorkspace institutionId={institutionId} institutionName={institutionName} /> : headFocused ? <>
              {/* Head / Deputy Head: needs you, then people, then team. Readiness, learning and reports sit under More in the menu. */}
              <ProviderInstitutionRoleAssignmentsCard pendingOnly institutionId={institutionId ?? undefined} />
              <DepartmentAlertsCard institutionId={institutionId} />
              <DepartmentRolesPanel institutionId={institutionId} />
            </> : <>
            <ProviderInstitutionRoleAssignmentsCard pendingOnly institutionId={institutionId ?? undefined} />
            {canManageDepartmentRoles ? (
              <Alert className="border-violet-200 bg-violet-50/60">
                <Users className="h-4 w-4" />
                <AlertDescription className="flex flex-wrap items-center gap-3">
                  <span>You are a Departmental Head. Appoint your department's ERCo and CPD Coordinator, or withdraw an invitation, from one place.</span>
                  <Button type="button" size="sm" onClick={() => setSection("team")}>Open My department team</Button>
                </AlertDescription>
              </Alert>
            ) : null}
              <InstitutionHomePanel
              institutionId={institutionId}
              iersEnabled={iersEnabled}
              isInstitutionAdmin={isInstitutionAdmin}
              roleKeys={roleKeys}
              canViewAccountability={canViewAccountability}
              hasCpdRole={hasCpdRole}
              myRoles={workspaceRoles}
              workspace={selectedWorkspace?.kind}
              onOpenTeam={canManageDepartmentRoles ? () => setSection("team") : undefined}
              onOpenLearning={() => setSection("learning")}
              onOpenReadiness={() => { setSection("iers"); setIersTab("command"); }}
              onOpenQuality={() => { setSection("iers"); setIersTab("report"); }}
              onOpenAdministration={() => setSection("administration")}
              onOpenAccountability={() => setSection("accountability")}
            />
            {isInstitutionAdmin && <InviteColleagues title="Invite your team" />}
            {(!iersEnabled || !cpdEnabled) && (
              <Alert>
                <LockKeyhole className="h-4 w-4" />
                <AlertDescription>
                  A product without an active subscription remains visible with its history preserved, but new operations are blocked until the subscription is restored. Active IERS events, response timelines, debriefs, and evidence exports must remain available during renewal resolution.
                </AlertDescription>
              </Alert>
            )}
            </>}
          </TabsContent>

          {canManageDepartmentRoles ? <TabsContent value="team" className="space-y-6"><DepartmentRolesPanel institutionId={institutionId} /></TabsContent> : null}

          <TabsContent value="iers">
            {iersEnabled ? (
              <Tabs value={activeIersTab} onValueChange={setIersTab}>
                <TabsContent value="command" className="space-y-6">
                  {canViewAccountability ? (
                    <section aria-label="Preparedness orientation" className="space-y-2">
                      <div>
                        <h2 className="text-base font-semibold sm:text-lg">Your preparedness orientation</h2>
                        <p className="text-sm text-muted-foreground">A role-scoped summary of the readiness records you can act on. It reports evidence and operational gaps; it is not a competence judgement or accreditation.</p>
                      </div>
                      <InstitutionReadinessBrief institutionId={institutionId} />
                      <IersCoverageOrientationPanel institutionId={institutionId} />
                    </section>
                  ) : null}
                  <IersActivationPanel institutionId={institutionId} />
                </TabsContent>
                <TabsContent value="evidence"><IersEvidencePanel institutionId={institutionId} /></TabsContent>
                <TabsContent value="drills"><IersDrillPanel institutionId={institutionId} /></TabsContent>
                <TabsContent value="workforce" className="mt-4 min-w-0 space-y-10">
                  <StepSwitcher idPrefix="team-setup" ariaLabel="Team and shift setup steps" steps={[
                    { key: "departments", state: setupStatus.data?.departments.state, hint: setupStatus.data?.departments.hint, label: "Departments & poles", content: <><h2 className="text-base font-semibold sm:text-lg">Departments & poles</h2><IersDepartmentSetupPanel institutionId={institutionId} /></> },
                    { key: "erco", state: setupStatus.data?.erco.state, hint: setupStatus.data?.erco.hint, label: "ERCo governance", content: <><h2 className="text-base font-semibold sm:text-lg">ERCo governance</h2><InstitutionErcoGovernancePanel institutionId={institutionId} /></> },
                    { key: "rota", state: setupStatus.data?.rota.state, hint: setupStatus.data?.rota.hint, label: "Duty rota", content: <><h2 className="text-base font-semibold sm:text-lg">Duty rota</h2><DutyRotaPanel institutionId={institutionId} /></> },
                    { key: "people", state: undefined, hint: undefined, label: "People by department", content: <><h2 className="text-base font-semibold sm:text-lg">People by department</h2><DepartmentPeopleBrowser institutionId={institutionId} /></> },
                    { key: "interns", state: undefined, hint: undefined, label: "Interns", content: <><h2 className="text-base font-semibold sm:text-lg">Interns</h2><InternPlacementsPanel institutionId={institutionId} canPlace={hasInstitutionWideIers || isInstitutionAdmin} /></> },
                    { key: "roster", state: setupStatus.data?.roster.state, hint: setupStatus.data?.roster.hint, label: "UTL & ERT assignments", content: <><h2 className="text-base font-semibold sm:text-lg">UTL & ERT assignments</h2><ErtRosterPanel institutionId={institutionId} /></> },
                  ].filter(step => hasInstitutionWideIers || step.key === "rota" || step.key === "roster" || step.key === "interns")} />
                </TabsContent>
                <TabsContent value="equipment" className="mt-4 min-w-0 space-y-8">
                  <section>
                    <h3 className="mb-3 text-sm font-semibold text-muted-foreground">Crash-cart audit</h3>
                    <EquipmentAuditPanel institutionId={institutionId} />
                  </section>
                  {isInstitutionAdmin ? (
                  <section>
                    <h3 className="mb-3 text-sm font-semibold text-muted-foreground">Checklist governance — admin, occasional</h3>
                    <IersReadinessTemplateAdminPanel institutionId={institutionId} />
                  </section>
                  ) : null}
                </TabsContent>
                <TabsContent value="plan"><IersImplementationPlanPanel institutionId={institutionId} /></TabsContent>
                <TabsContent value="report" className="space-y-6">{hasInstitutionWideIers ? <InstitutionalQualityBillingPanel institutionId={institutionId} canManageBilling={isInstitutionAdmin} /> : null}<InstitutionalQiImprovementPanel institutionId={institutionId} roleKeys={roleKeys} />{hasInstitutionWideIers ? <><IersAdaptiveLearningPanel institutionId={institutionId} /><IersExecutiveReportPanel institutionId={institutionId} onOpenEvidence={() => setIersTab("evidence")} /></> : null}</TabsContent>
              </Tabs>
            ) : (
              <ProductLockedState product="IERS" status={productStatus.iers} onAdministration={() => setActiveSection("administration")} />
            )}
          </TabsContent>

          <TabsContent value="learning">
            {iersEnabled || cpdEnabled ?                           <InstitutionLearningOperationsPanel institutionId={institutionId} iersEnabled={iersEnabled} cpdEnabled={cpdEnabled} isInstitutionAdmin={isInstitutionAdmin} controlledActiveTab={activeLearningTab} onLearningTabChange={setLearningTab} hideNavigation onOpenReadiness={() => { setSection("iers"); setIersTab("command"); }} /> : <ProductLockedState product="Learning" status={productStatus.cpd_portal} onAdministration={() => setSection("administration")} />}
          </TabsContent>

          {canViewAccountability ? <TabsContent value="reports" className="space-y-6">
            <InstitutionReadinessBrief institutionId={institutionId} />
            <Fold id="insights" title="Insights and reports" hint="Detailed charts and downloadable reports"><InstitutionReportsInsightsCenter institutionId={institutionId} institutionName={institutionName} /></Fold>
          </TabsContent> : null}

          {canViewAccountability ? <TabsContent value="accountability" className="space-y-6">
            <InstitutionAccountabilityPanel institutionId={institutionId} isInstitutionAdmin={isInstitutionAdmin} />
          </TabsContent> : null}

          {isInstitutionAdmin ? <TabsContent value="administration" className="space-y-6">
            <InstitutionAdministrationPanel institutionId={institutionId} detailsReady={Boolean(adminInstitutionDetails)} institution={adminInstitutionDetails ?? { id: institutionId ?? 0, companyName: institutionName, contactPhone: myInstitution?.institution?.contactPhone ?? null, contactEmail: myInstitution?.institution?.contactEmail ?? "", staffCount: myInstitution?.institution?.staffCount ?? null, organizationCategory: myInstitution?.institution?.organizationCategory ?? null, facilityOwnership: myInstitution?.institution?.facilityOwnership ?? null, facilityCareLevel: myInstitution?.institution?.facilityCareLevel ?? null, facilityLocalLevel: myInstitution?.institution?.facilityLocalLevel ?? null }} controlledActiveTab={activeAdminTab} onAdministrationTabChange={setAdminTab} hideNavigation />
            <Fold id="quality-billing" title="Quality and billing" hint="Quality reports and subscription billing"><InstitutionalQualityBillingPanel institutionId={institutionId} canManageBilling /></Fold>
            <Fold id="admin-summary" title="Administration summary" hint="Products and roles at a glance"><AdministrationSummary institutionId={institutionId} catalog={catalog ?? []} /></Fold>
          </TabsContent> : null}

              <TabsContent value="connected" className="space-y-6">
                <InstitutionConnectedServicesPanel institutionId={institutionId} />
              </TabsContent>
            </div>
          </div>
        </Tabs>
        </Suspense>
      </div>
    </div>
    </>
  );
}

type PortalNavChild =
  | { label: string; value: string; kind: "iers" | "learning" | "admin" }
  | { label: string; href: string; kind: "external" };

type PortalNavSection = {
  value: WorkspaceSection;
  label: string;
  description: string;
  icon: LucideIcon;
  children?: PortalNavChild[];
};

function InstitutionPortalNavigation({
  activeSection,
  expandedSection,
  activeIersTab,
  activeLearningTab,
  activeAdminTab,
  iersEnabled,
  cpdEnabled,
  canOperateIers,
  institutionWideIers,
  canViewAccountability,
  canManageDepartmentRoles,
  isInstitutionAdmin,
  headFocused,
  onNavigated,
  onToggleSection,
  onSelectSection,
  onSelectIersTab,
  onSelectLearningTab,
  onSelectAdminTab,
  onOpenExternal,
}: {
  activeSection: WorkspaceSection;
  expandedSection: WorkspaceSection | null;
  activeIersTab: string;
  activeLearningTab: LearningNavigationTab;
  activeAdminTab: AdministrationNavigationTab;
  iersEnabled: boolean;
  cpdEnabled: boolean;
  canOperateIers: boolean;
  institutionWideIers: boolean;
  canViewAccountability: boolean;
  canManageDepartmentRoles: boolean;
  isInstitutionAdmin: boolean;
  /** A Departmental Head or Deputy working in their own department: keep the daily work in front, everything else under More. */
  headFocused: boolean;
  onNavigated: () => void;
  onToggleSection: (section: WorkspaceSection) => void;
  onSelectSection: (section: WorkspaceSection) => void;
  onSelectIersTab: (tab: string) => void;
  onSelectLearningTab: (tab: LearningNavigationTab) => void;
  onSelectAdminTab: (tab: AdministrationNavigationTab) => void;
  onOpenExternal: (href: string) => void;
}) {
  const sections: PortalNavSection[] = [
    {
      value: "overview",
      label: headFocused ? "My department" : "Home",
      description: headFocused ? "Needs you, your people and your team" : "Workspace overview and product status",
      icon: LayoutDashboard,
      children: headFocused ? undefined : [
        { label: "IERS guide", href: "/iers/orientation", kind: "external" },
        { label: "Learning guide", href: "/learning/guide", kind: "external" },
      ],
    },
    {
      value: "iers",
      label: "Readiness",
      description: "Institutional emergency readiness operations",
      icon: HeartPulse,
      children: iersEnabled
        ? [
            { label: "Command centre", value: "command", kind: "iers" },
            { label: "Evidence & actions", value: "evidence", kind: "iers" },
            { label: "Drills & debriefs", value: "drills", kind: "iers" },
            ...(canOperateIers ? [{ label: "Team & shift setup", value: "workforce", kind: "iers" as const }] : []),
            ...(canOperateIers ? [{ label: "Equipment", value: "equipment", kind: "iers" as const }] : []),
            ...(institutionWideIers ? [{ label: "Implementation plan", value: "plan", kind: "iers" as const }] : []),
            ...(canOperateIers ? [{ label: institutionWideIers ? "Executive snapshot" : "Quality improvement", value: "report", kind: "iers" as const }] : []),
          ]
        : undefined,
    },
    ...(iersEnabled || cpdEnabled ? [{
      value: "learning" as const,
      label: "Learning",
      description: "CPD sessions, reports and life support training",
      icon: ClipboardCheck,
      children: [
        { label: "Today", value: "overview", kind: "learning" },
        ...(cpdEnabled
          ? [
              { label: "Sessions", value: "cpd", kind: "learning" as const },
              { label: "Reports", value: "intelligence", kind: "learning" as const },
              { label: "People & targets", value: "governance", kind: "learning" as const },
            ]
          : []),
        { label: "Life support", value: "competency", kind: "learning" as const },
      ] as PortalNavChild[],
    }] : []),
    ...(canManageDepartmentRoles
      ? [{ value: "team" as const, label: "My department team", description: "Appoint your ERCo and CPD Coordinator", icon: Users }]
      : []),
    ...(canViewAccountability
      ? [{ value: "accountability" as const, label: "Accountability", description: "Shared responsibility and evidence", icon: ShieldCheck }]
      : []),
    ...(canViewAccountability
      ? [{ value: "reports" as const, label: "Reports & Insights", description: "Shareable institutional performance reports", icon: FileText }]
      : []),
    ...(isInstitutionAdmin
      ? [
          {
            value: "administration" as const,
            label: "Administration",
            description: "People, roles, products, and recovery",
            icon: Settings2,
            children: [
              { label: "Overview", value: "overview", kind: "admin" as const },
              { label: "People & access", value: "institution", kind: "admin" as const },
              { label: "Products & billing", value: "billing", kind: "admin" as const },
              { label: "Programme operations", value: "program_operations", kind: "admin" as const },
              { label: "Data & support", value: "data_support", kind: "admin" as const },
            ],
          },
          { value: "connected" as const, label: "Connected services", description: "Integrations and connected systems", icon: Wrench },
        ]
      : []),
  ];

  const moreValues: WorkspaceSection[] = headFocused ? ["iers", "learning", "reports", "accountability"] : [];
  const primarySections = sections.filter(section => !moreValues.includes(section.value) && !(headFocused && section.value === "team"));
  const moreSections = sections.filter(section => moreValues.includes(section.value));
  const [moreOpen, setMoreOpen] = useState(false);
  const showMore = moreOpen || moreSections.some(section => section.value === activeSection);
  const renderSection = (section: PortalNavSection) => {
          const SectionIcon = section.icon;
          const isExpanded = expandedSection === section.value;
          const isActive = activeSection === section.value;
          const sectionId = `institution-portal-section-${section.value}`;
          return (
            <div key={section.value}>
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={sectionId}
                onClick={() => {
                  if (activeSection !== section.value) onSelectSection(section.value);
                  onToggleSection(section.value);
                  if (!section.children?.length) onNavigated();
                }}
                className={`flex min-h-12 w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${isActive ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"}`}
              >
                <SectionIcon className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{section.label}</span>
                  <span className="hidden truncate text-[11px] text-muted-foreground sm:block">{section.description}</span>
                </span>
                {section.children?.length ? (
                  isExpanded ? (
                    <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )
                ) : <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </button>
              {isExpanded && section.children?.length ? (
                <div id={sectionId} className="ml-3 mt-1 border-l pl-2">
                  <div className="space-y-1">
                    {section.children.map(child => {
                      const isChildActive = child.kind === "iers"
                        ? activeSection === "iers" && activeIersTab === child.value
                        : child.kind === "learning"
                          ? activeSection === "learning" && activeLearningTab === child.value
                          : child.kind === "admin"
                            ? activeSection === "administration" && activeAdminTab === child.value
                            : false;
                      return (
                        <button
                          key={child.kind === "external" ? child.href : `${child.kind}-${child.value}`}
                          type="button"
                          onClick={() => {
                            onSelectSection(section.value);
                            if (child.kind === "iers") onSelectIersTab(child.value);
                            else if (child.kind === "learning") onSelectLearningTab(child.value as LearningNavigationTab);
                            else if (child.kind === "admin") onSelectAdminTab(child.value as AdministrationNavigationTab);
                            else if (child.kind === "external") onOpenExternal(child.href);
                            onNavigated();
                          }}
                          className={`flex min-h-10 w-full items-center rounded-md px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${isChildActive ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                        >
                          <span className="min-w-0 truncate">{child.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          );
  };

  return (
    <aside
      id="institution-workspace-navigation"
      aria-label="Institution workspace navigation"
      className="institution-workspace-chrome flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-background/95 p-2 shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] print:hidden"
    >
      <div className="shrink-0 px-3 pb-2 pt-1">
        <p className="text-sm font-semibold">Workspace navigation</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Open any institutional page from one place.</p>
      </div>
      <div
        className="min-h-0 flex-1 space-y-1 pr-1 lg:overflow-y-auto lg:overscroll-y-contain lg:[scrollbar-gutter:stable]"
        tabIndex={0}
        aria-label="Scrollable workspace destinations"
      >
        {primarySections.map(renderSection)}
        {moreSections.length ? (
          <div className="pt-1">
            <button
              type="button"
              aria-expanded={showMore}
              onClick={() => setMoreOpen(current => !current)}
              className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex-1">More: readiness, learning and reports</span>
              {showMore ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
            </button>
            {showMore ? <div className="mt-1 space-y-1 border-l pl-2">{moreSections.map(renderSection)}</div> : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

function ProductLockedState({ product, status, onAdministration }: { product: string; status: ProductStatus | undefined; onAdministration: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><LockKeyhole className="h-5 w-5" />{product} access is not active</CardTitle>
        <CardDescription>{statusLabel(status)}. Existing history remains preserved.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm text-muted-foreground">Contact an institution administrator to review the plan, renewal, or product access. Emergency continuity and historical exports should remain available while access is resolved.</p>
        <Button variant="outline" onClick={onAdministration}><CreditCard className="mr-2 h-4 w-4" />Review administration</Button>
      </CardContent>
    </Card>
  );
}

function AdministrationSummary({ institutionId, catalog }: { institutionId: number; catalog: Array<{ productKey?: string; displayName?: string; subscriptionStatus?: string; renewsAt?: Date | string | null; expiresAt?: Date | string | null }> }) {
  return (
    <Card>
      <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" />Shared Administration</CardTitle>
            <CardDescription>People, roles, contracts, product access, billing, renewals, and recovery belong here—not inside IERS or CPD Portal.</CardDescription>
            <p className="mt-1 text-xs text-muted-foreground">Institution ID: {institutionId}</p>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-3">
        <AdminControl title="People & Access" detail="Invite admins, link providers, and maintain responsibility assignments." icon={Users} />
        <AdminControl title="Products & renewal" detail="IERS and CPD Portal subscriptions are independent and auditable." icon={CreditCard} />
        <AdminControl title="Exports & recovery" detail="Preserve historical evidence, certificates, and account records during expiry." icon={FileText} />
      </CardContent>
      <CardContent className="border-t pt-4">
        <div className="space-y-2 text-sm font-medium">Product access summary</div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {catalog.filter((item) => item.productKey === "iers" || item.productKey === "cpd_portal").map((item) => (
            <div key={item.productKey} className="flex items-center justify-between rounded-lg border p-3 text-sm">
              <span>{item.displayName ?? item.productKey}</span>
              <Badge variant={item.subscriptionStatus === "active" ? "default" : "secondary"}>{statusLabel(item.subscriptionStatus as ProductStatus)}</Badge>
            </div>
          ))}
          {catalog.length === 0 && <span className="text-sm text-muted-foreground">Product ledger is not yet available; legacy continuity rules apply.</span>}
        </div>
      </CardContent>
    </Card>
  );
}

function AdminControl({ title, detail, icon: Icon }: { title: string; detail: string; icon: typeof Users }) {
  return <div className="rounded-lg border bg-background p-4"><Icon className="mb-3 h-5 w-5 text-muted-foreground" /><div className="font-semibold">{title}</div><div className="mt-1 text-sm text-muted-foreground">{detail}</div></div>;
}
