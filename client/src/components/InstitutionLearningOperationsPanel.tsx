import { PAEDS_RESUS_ILS_AUTOMATIC_DISCOUNT_PERCENT, PAEDS_RESUS_ILS_BASE_PRICE_KES, PAEDS_RESUS_ILS_INSTITUTIONAL_PRICE_KES } from "@shared/institutional-life-support";
import { useState } from "react";
import {
  Award,
  BookOpenCheck,
  CalendarDays,
  FileBarChart2,
  GraduationCap,
  UserRoundCheck,
  UsersRound,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CohortProgressWidget } from "@/components/CohortProgressWidget";
import { Phase1ProofReviewWidget } from "@/components/Phase1ProofReviewWidget";
import { InstitutionIersCompetencyPanel } from "@/components/InstitutionIersCompetencyPanel";
import CpdPanel from "@/components/CpdPanel";
import { ArrowRight, CalendarPlus } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import InstitutionLearningIntelligencePanel from "@/components/InstitutionLearningIntelligencePanel";
import InstitutionLearningPlanPanel from "@/components/InstitutionLearningPlanPanel";
import InstitutionLearningGovernancePanel from "@/components/InstitutionLearningGovernancePanel";
import LearningTodayCard from "@/components/LearningTodayCard";
import { StaffPerformanceRoster } from "@/components/StaffPerformanceRoster";

type LearningTab =
  | "overview"
  | "competency"
  | "cpd"
  | "intelligence"
  | "governance";

function getInitialLearningTab(): LearningTab {
  if (typeof window === "undefined") return "overview";
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("learningTab");
  if (
    requested === "competency" ||
    requested === "cpd" ||
    requested === "intelligence" ||
    requested === "governance"
  )
    return requested;
  if (params.get("cpdTab")) return "cpd";
  return "overview";
}

/** One list drives the tabs, the overview tiles and (by the same names) the workspace sidebar. */
export const LEARNING_TABS: Array<{ value: LearningTab; label: string; detail: string; when: (f: { cpdEnabled: boolean; iersEnabled: boolean }) => boolean }> = [
  { value: "overview", label: "Today", detail: "What needs you now.", when: () => true },
  { value: "cpd", label: "Sessions", detail: "Create sessions, check people in, verify attendance, NCK codes and certificates.", when: f => f.cpdEnabled },
  { value: "intelligence", label: "Reports", detail: "Who has been reached, by department and person, for any period.", when: f => f.cpdEnabled },
  { value: "governance", label: "People & targets", detail: "Departmental CPD Coordinators and learning targets.", when: f => f.cpdEnabled },
  { value: "competency", label: "Life support", detail: "BLS/ACLS status by staff group, cohorts and coursework proof.", when: f => f.cpdEnabled || f.iersEnabled },
];

export default function InstitutionLearningOperationsPanel({
  institutionId,
  iersEnabled,
  cpdEnabled,
  onOpenReadiness,
  isInstitutionAdmin = false,
  controlledActiveTab,
  onLearningTabChange,
  hideNavigation = false,
}: {
  institutionId: number;
  iersEnabled: boolean;
  cpdEnabled: boolean;
  onOpenReadiness?: () => void;
  isInstitutionAdmin?: boolean;
  controlledActiveTab?: LearningTab;
  onLearningTabChange?: (tab: LearningTab) => void;
  hideNavigation?: boolean;
}) {
  const [newSessionOpen, setNewSessionOpen] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("cpdTab") === "new_session"
  );
  const [internalActiveTab, setInternalActiveTab] = useState<LearningTab>(() => {
    const requested = getInitialLearningTab();
    if (requested === "competency" && !iersEnabled && !cpdEnabled) {
      return "overview";
    }
    if ((requested === "cpd" || requested === "governance") && !cpdEnabled) {
      return iersEnabled ? "competency" : "overview";
    }
    if (requested === "intelligence" && !iersEnabled && !cpdEnabled) {
      return "overview";
    }
    return requested;
  });

  const activeTab = controlledActiveTab ?? internalActiveTab;

  const setLearningTab = (tab: LearningTab) => {
    setInternalActiveTab(tab);
    onLearningTabChange?.(tab);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("section", "learning");
      params.set("learningTab", tab);
      if (tab === "cpd") params.set("cpdTab", "overview");
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?${params.toString()}`
      );
    }
  };

  return (
    <div className="min-w-0 space-y-6">

      <Tabs
        value={activeTab}
        onValueChange={value => setLearningTab(value as LearningTab)}
      >
        {!hideNavigation && <TabsList className="sticky top-2 z-20 grid h-auto min-w-0 w-full grid-cols-2 gap-1 bg-background/95 p-1 shadow-sm backdrop-blur sm:grid-cols-5 sm:static sm:bg-transparent sm:p-0 sm:shadow-none">
          {LEARNING_TABS.filter(tab => tab.when({ cpdEnabled, iersEnabled })).map(tab => (
            <TabsTrigger key={tab.value} value={tab.value} className="min-h-10 min-w-0 whitespace-normal px-2 text-center text-xs leading-tight sm:text-sm">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>}

        <TabsContent value="overview" className="mt-6 space-y-6">
          {cpdEnabled ? (
            <LearningTodayCard
              institutionId={institutionId}
              onOpenCpd={() => setLearningTab("cpd")}
              onNewSession={() => {
                setLearningTab("cpd");
                setNewSessionOpen(true);
              }}
            />
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {LEARNING_TABS.filter(tab => tab.value !== "overview" && tab.when({ cpdEnabled, iersEnabled })).map(tab => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setLearningTab(tab.value)}
                className="flex items-start justify-between gap-3 rounded-lg border bg-background p-4 text-left transition hover:border-blue-300 hover:bg-blue-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span>
                  <span className="block font-semibold">{tab.label}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{tab.detail}</span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="competency" className="mt-6 space-y-6">
          <Card className="border-amber-200 bg-amber-50/40 dark:border-amber-900 dark:bg-amber-950/20">
            <CardHeader>
              <CardTitle className="text-base">
                Life support training
              </CardTitle>
              <CardDescription>
                Life support training for your staff: enrol cohorts through
                Institutional Life Support, review coursework proof, and follow
                each staff group's BLS/ACLS status. CPD sessions are under
                Sessions.
              </CardDescription>
            </CardHeader>
          </Card>
          {(iersEnabled || cpdEnabled) && (
            <>
              <Card className="border-violet-200 bg-violet-50/40 dark:border-violet-900 dark:bg-violet-950/20">
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold">Institutional Life Support cohorts use the ILS workspace</p>
                    <p className="mt-1 text-sm text-muted-foreground">The institution selects linked Paeds Resus accounts and pays once per cohort. Individual BLS/ACLS/PALS payment is not started from this Learning workspace.</p>
                  </div>
                  <Button asChild variant="outline" className="shrink-0"><a href="/training/institutional-life-support">Open ILS operations <GraduationCap className="ml-2 h-4 w-4" /></a></Button>
                </CardContent>
              </Card>
              {iersEnabled ? <InstitutionIersCompetencyPanel institutionId={institutionId} /> : null}
              <CohortProgressWidget institutionId={institutionId} />
              <Phase1ProofReviewWidget institutionId={institutionId} />
            </>
          )}
        </TabsContent>

        <TabsContent value="cpd" className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Sessions</h2>
              <p className="text-sm text-muted-foreground">
                CNEs, departmental CPDs and other sessions: check-in, attendance, NCK codes and certificates.
              </p>
            </div>
            <Button onClick={() => setNewSessionOpen(true)}>
              <CalendarPlus className="mr-2 h-4 w-4" />
              New session
            </Button>
          </div>
          <Sheet open={newSessionOpen} onOpenChange={setNewSessionOpen}>
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
              <SheetHeader>
                <SheetTitle>New CPD session</SheetTitle>
                <SheetDescription>Any department, any audience. Points are set from the session length (1 point per hour).</SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-8">
                <InstitutionLearningGovernancePanel
                  institutionId={institutionId}
                  mode="sessions"
                  isInstitutionAdmin={isInstitutionAdmin}
                  onSessionCreated={() => setNewSessionOpen(false)}
                />
              </div>
            </SheetContent>
          </Sheet>
          <CpdPanel institutionId={institutionId} compact />
        </TabsContent>

        <TabsContent value="intelligence" className="mt-6">
          <InstitutionLearningPlanPanel institutionId={institutionId} />
          <InstitutionLearningIntelligencePanel
            institutionId={institutionId}
            onOpenReadiness={iersEnabled ? onOpenReadiness : undefined}
          />
        </TabsContent>

        <TabsContent value="governance" className="mt-6 space-y-6">
          <InstitutionLearningGovernancePanel institutionId={institutionId} mode="people" isInstitutionAdmin={isInstitutionAdmin} />
          {isInstitutionAdmin ? (
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-semibold">Staff development follow-up</h3>
                <p className="text-sm text-muted-foreground">Protected institution-admin appraisal view. Department coordinators do not receive this institution-wide people list.</p>
              </div>
              <StaffPerformanceRoster />
            </div>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
