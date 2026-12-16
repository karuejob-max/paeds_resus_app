import { useState } from "react";
import { askReason, askConfirm } from "@/lib/ask-reason";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BriefcaseBusiness, CheckCircle2, Clock3, XCircle } from "lucide-react";
import { toast } from "sonner";
import { memberWorkspacePath } from "@shared/member-workspace-link";

function declineReason(): Promise<string | null> {
  return askReason("Why are you declining this role? The institution needs a reason to arrange cover.", { title: "Decline this role", confirmLabel: "Decline" });
}

function statusLabel(status: string): string {
  if (status === "pending_acceptance") return "Response required";
  if (status === "active") return "Accepted";
  if (status === "declined") return "Declined";
  return status;
}

/**
 * Standing institutional roles (Departmental Head, Deputy, ERCo, CPD Coordinator) and their Accept/Decline.
 * With institutionId, only that hospital's roles are shown, so the hospital workspace asks about its own roles.
 * With answerInWorkspace (the individual My Shift), roles are listed but answered in that hospital's workspace.
 */
export default function ProviderInstitutionRoleAssignmentsCard({ pendingOnly = false, institutionId, answerInWorkspace = false }: { pendingOnly?: boolean; institutionId?: number; answerInWorkspace?: boolean } = {}) {
  const utils = trpc.useUtils();
  const { data: departmentHeads, isLoading: headsLoading } = trpc.institutionAccountability.getMyDepartmentHeadAssignments.useQuery(undefined, { staleTime: 15_000 });
  const { data: educationCoordinators, isLoading: educationLoading } = trpc.institutionLearning.getMyEducationCoordinatorAssignments.useQuery(undefined, { staleTime: 15_000 });
  const { data: ercoAssignments, isLoading: ercoLoading } = trpc.institution.getMyDepartmentResponseAssignments.useQuery(undefined, { staleTime: 15_000 });
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const respondHead = trpc.institutionAccountability.respondToDepartmentHeadAssignment.useMutation({
    onSuccess: () => { toast.success("Departmental Head response recorded."); void utils.institutionAccountability.getMyDepartmentHeadAssignments.invalidate(); setBusyKey(null); void utils.institutionAccountability.getMyWorkspace.invalidate(); },
    onError: error => { toast.error(error.message || "Could not respond to Departmental Head role."); setBusyKey(null); },
  });
  const respondEducation = trpc.institutionLearning.respondToEducationCoordinatorAssignment.useMutation({
    onSuccess: () => { toast.success("Done. If you accepted, it now appears under Working as at the top."); void utils.institutionLearning.getMyEducationCoordinatorAssignments.invalidate(); setBusyKey(null); void utils.institutionAccountability.getMyWorkspace.invalidate(); },
    onError: error => { toast.error(error.message || "Could not respond to CPD Coordinator role."); setBusyKey(null); },
  });
  const respondErco = trpc.institution.respondToDepartmentResponseCoordinatorAssignment.useMutation({
    onSuccess: () => { toast.success("ERCo response recorded."); void utils.institution.getMyDepartmentResponseAssignments.invalidate(); setBusyKey(null); void utils.institutionAccountability.getMyWorkspace.invalidate(); },
    onError: error => { toast.error(error.message || "Could not respond to ERCo role."); setBusyKey(null); },
  });

  if (headsLoading || educationLoading || ercoLoading) return null;
  const atThisHospital = (row: { institutionId?: number | null }) => institutionId == null || Number(row.institutionId) === institutionId;
  const headRows = (departmentHeads ?? []).filter(atThisHospital);
  const educationRows = (educationCoordinators ?? []).filter(atThisHospital);
  const ercoRows = (ercoAssignments ?? []).filter((row: any) => (row.roleKey === "erco" || row.roleKey === "deputy_erco") && atThisHospital(row));
  if (headRows.length === 0 && educationRows.length === 0 && ercoRows.length === 0) return null;
  if (pendingOnly && ![...headRows, ...educationRows, ...ercoRows].some((row: any) => row.assignmentStatus === "pending_acceptance")) return null;

  const respond = async (kind: "head" | "education" | "erco", id: number, response: "accept" | "decline", roleKey?: string) => {
    const reason = response === "decline" ? await declineReason() : undefined;
    if (response === "decline" && !reason) return;
    setBusyKey(`${kind}-${id}`);
    if (kind === "head") respondHead.mutate({ assignmentId: id, response, declineReason: reason ?? undefined, roleKey: roleKey === "deputy_department_head" ? "deputy_department_head" : "department_head" });
    else if (kind === "education") respondEducation.mutate({ assignmentId: id, response, declineReason: reason ?? undefined, roleKey: roleKey === "deputy_department_cpd_coordinator" ? "deputy_department_cpd_coordinator" : "department_cpd_coordinator" });
    else respondErco.mutate({ assignmentId: id, response, declineReason: reason ?? undefined, roleKey: roleKey === "deputy_erco" ? "deputy_erco" : "erco" });
  };

  return (
    <Card id={pendingOnly ? "focus-role-offers" : undefined} className={pendingOnly ? "border-amber-300 bg-amber-50/60" : "border-violet-200 bg-violet-50/30"}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-violet-950"><BriefcaseBusiness className="h-5 w-5 text-violet-700" />{pendingOnly ? "A role is waiting for your answer" : "Institution roles assigned to you"}</CardTitle>
        <CardDescription>{pendingOnly ? "Your institution appointed you. Accept to start, or decline with a reason." : "This is the central place to accept, decline, and review your standing institutional roles. Department Heads can manage ERCo and CPD Coordinator roles within their accepted department."}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {[...headRows.map(row => ({ ...row, kind: "head" as const, title: row.roleKey === "deputy_department_head" ? "Deputy Departmental Head" : "Departmental Head" })), ...educationRows.map(row => ({ ...row, kind: "education" as const, title: row.roleKey === "deputy_department_cpd_coordinator" ? "Deputy Departmental CPD Coordinator" : "Departmental CPD Coordinator" })), ...ercoRows.map(row => ({ ...row, kind: "erco" as const, title: row.roleKey === "deputy_erco" ? "Deputy ERCo" : "ERCo" }))].filter(row => !pendingOnly || row.assignmentStatus === "pending_acceptance").map(row => {
          const key = `${row.kind}-${row.id}`;
          const pending = row.assignmentStatus === "pending_acceptance";
          return (
            <div key={key} className="rounded-lg border bg-white p-4">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                <div><p className="font-semibold">{row.title}</p><p className="text-sm text-muted-foreground">{row.departmentName ?? "Department name not recorded"}</p></div>
                <Badge variant={pending ? "secondary" : row.assignmentStatus === "declined" ? "destructive" : "default"}>{statusLabel(row.assignmentStatus)}</Badge>
              </div>
              {pending && answerInWorkspace ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-3">
                  <Clock3 className="h-4 w-4 shrink-0 text-amber-700" />
                  <p className="min-w-0 flex-1 text-sm text-amber-950">Your answer is needed. Accept or decline it in {"institutionName" in row && row.institutionName ? `${row.institutionName}'s` : "your hospital's"} workspace.</p>
                  <Button asChild size="sm"><a href={memberWorkspacePath(Number(row.institutionId), "role-offer")}>Answer in hospital workspace</a></Button>
                </div>
              ) : pending ? (
                <div className="mt-3 flex flex-wrap gap-2 rounded-md border border-amber-200 bg-amber-50 p-3">
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium text-amber-950">Acceptance required</p><p className="text-xs text-amber-900/80">Accept to activate this role, or decline with a reason so the institution can arrange cover.</p>{row.kind === "erco" && <p className="mt-1 text-xs font-medium text-amber-950">ERCo is a clinical emergency-responsibility role. A current regulatory licence number and evidence are required before acceptance. <a className="underline" href="/provider-profile#professional-credentials">Open Professional Profile → Professional Credentials</a>.</p>}</div>
                  <div className="flex w-full flex-wrap gap-2 sm:w-auto"><Button size="sm" onClick={() => respond(row.kind, row.id, "accept", row.roleKey)} disabled={busyKey === key}><CheckCircle2 className="mr-1.5 h-4 w-4" />Accept</Button><Button size="sm" variant="outline" onClick={() => respond(row.kind, row.id, "decline", row.roleKey)} disabled={busyKey === key}><XCircle className="mr-1.5 h-4 w-4" />Decline</Button></div>
                </div>
              ) : row.assignmentStatus === "active" ? (
                <div className="mt-3 space-y-2">
                  <p className="text-xs text-emerald-800">Active role. Use the relevant workspace below to perform your assigned department responsibilities.</p>
                  <div className="flex flex-wrap gap-2">
                    {row.kind === "head" && <Button asChild size="sm" variant="outline"><a href={`/institution?section=team&institutionId=${row.institutionId}`}>Appoint ERCo and CPD Coordinator</a></Button>}
                    {row.kind === "erco" && <Button asChild size="sm" variant="outline"><a href="/iers/staffing">Manage department UTL staffing</a></Button>}
                    {row.kind === "head" && <Button asChild size="sm" variant="outline"><a href={`/institution?section=learning&learningTab=cpd&cpdTab=new_session&institutionId=${row.institutionId}`}>Create a CPD session</a></Button>}
                    {row.kind === "education" && <Button asChild size="sm" variant="outline"><a href={`/institution?section=learning&learningTab=cpd&cpdTab=new_session&institutionId=${row.institutionId}`}>Open CPD Coordinator workspace</a></Button>}
                    {(row.kind === "head" || row.kind === "education") && <Button asChild size="sm"><a href={`/institution?section=accountability&institutionId=${row.institutionId}`}>Open staff review queue</a></Button>}
                  </div>
                </div>
              ) : row.declineReason ? <p className="mt-2 text-xs text-red-800">Declined: {row.declineReason}</p> : null}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
