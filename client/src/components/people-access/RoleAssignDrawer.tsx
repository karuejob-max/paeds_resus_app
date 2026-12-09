import { divisionAwareLabel } from "@shared/nursing-division";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  getSlotEligibility,
  type EligibilityPerson,
} from "@shared/institution-role-eligibility";
import type { RoleSlot, SlotKind } from "@shared/institution-role-register";

const labels: Record<SlotKind, string> = {
  institution_admin: "Institutional administrator",
  iers_coordinator: "Emergency Readiness Chair",
  cpd_coordinator: "CPD Chairperson",
  dept_head: "Departmental Head",
  dept_head_deputy: "Deputy Departmental Head",
  erco: "ERCo",
  erco_deputy: "Deputy ERCo",
  cpd_dept_coordinator: "Departmental CPD Coordinator",
  cpd_dept_coordinator_deputy: "Deputy Departmental CPD Coordinator",
};

export type DrawerMode = "assign" | "change" | "end";

type Props = {
  institutionId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slot: RoleSlot | null;
  departmentLabel?: string;
  mode?: DrawerMode;
  staff: EligibilityPerson[];
  primaryErcoUserId?: number | null;
  onSuccess: () => void;
};

export function canEndAppointment(kind: SlotKind) {
  return kind !== "institution_admin";
}

export function primaryEndWarning(kind: SlotKind) {
  return ["dept_head", "erco", "cpd_dept_coordinator"].includes(kind)
    ? "Ending this primary appointment also ends its deputy, if one is present."
    : null;
}

export function RoleAssignDrawer({
  institutionId,
  open,
  onOpenChange,
  slot,
  departmentLabel,
  mode = "assign",
  staff,
  primaryErcoUserId,
  onSuccess,
}: Props) {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [selectedStaffId, setSelectedStaffId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [drawerMode, setDrawerMode] = useState<DrawerMode>(mode);

  useEffect(() => {
    setDrawerMode(mode);
  }, [mode, slot?.kind, slot?.departmentId, slot?.assignmentId]);

  const selected = staff.find(person => person.id === selectedStaffId) ?? null;
  const ercoCandidatesQuery = trpc.institution.getDepartmentNurseCandidates.useQuery(
    { institutionId, departmentId: slot?.departmentId ?? 0 },
    {
      enabled: Boolean(open && slot && (slot.kind === "erco" || slot.kind === "erco_deputy") && slot.departmentId),
      staleTime: 30_000,
    },
  );
  const results = useMemo(
    () =>
      staff
        .filter(person =>
          `${person.staffName} ${person.staffEmail ?? ""}`
            .toLowerCase()
            .includes(search.toLowerCase())
        )
        .slice(0, 12),
    [staff, search]
  );

  const eligibility = getSlotEligibility(
    slot?.kind ?? "institution_admin",
    selected,
    slot?.departmentId ?? null,
    {
      primaryErcoUserId,
      existingHolderUserId: slot?.holders[0]?.userId,
      serverEligibleUserIds:
        slot?.kind === "erco" || slot?.kind === "erco_deputy"
          ? (ercoCandidatesQuery.data ?? []).flatMap(candidate => candidate.userId == null ? [] : [candidate.userId])
          : undefined,
      serverEligibilityError:
        slot?.kind === "erco" || slot?.kind === "erco_deputy"
          ? ercoCandidatesQuery.error?.message ?? null
          : undefined,
    }
  );

  const refresh = async () => {
    await Promise.all([
      utils.institution.getStaffMembers.invalidate({ institutionId }),
      utils.institution.getFacilityDepartments.invalidate({ institutionId }),
      utils.institutionAdmins.list.invalidate({ institutionId }),
      utils.institutionProducts.listProductRoles.invalidate({ institutionId }),
      utils.institutionAccountability.listDepartmentHeadAppointments.invalidate(
        {
          institutionId,
          includeEnded: false,
        }
      ),
      utils.institution.getDepartmentResponseCoordinators.invalidate({
        institutionId,
      }),
      utils.institutionLearning.listEducationCoordinators.invalidate({
        institutionId,
      }),
      utils.institution.getInstitutionIersDutyAssignments.invalidate({
        institutionId,
      }),
    ]);
    onSuccess();
  };

  // Without this, a refusal (for example the two-person rule) fails silently.
  const showError = (error: { message?: string }) =>
    toast.error(error.message || "That did not go through. Nothing was changed.");

  const endHead = trpc.institutionAccountability.endDepartmentHead.useMutation({
    onSuccess: refresh,
    onError: showError,
  });
  const endCpd = trpc.institutionLearning.endEducationCoordinator.useMutation({
    onSuccess: refresh,
    onError: showError,
  });
  const endErco =
    trpc.institution.endDepartmentResponseCoordinatorAssignment.useMutation({
      onSuccess: refresh,
      onError: showError,
    });
  const grantProduct = trpc.institutionProducts.grantProductRole.useMutation({
    onSuccess: refresh,
    onError: showError,
  });
  const setProduct = trpc.institutionProducts.setProductRoleStatus.useMutation({
    onSuccess: refresh,
    onError: showError,
  });
  const inviteAdmin = trpc.institutionAdmins.invite.useMutation({
    onSuccess: refresh,
    onError: showError,
  });
  // An administrator invitation that was sent but never accepted can be withdrawn.
  const revokeAdminInvite = trpc.institutionAdmins.revokeInvite.useMutation({
    onSuccess: refresh,
    onError: showError,
  });
  const assignHead =
    trpc.institutionAccountability.assignDepartmentHead.useMutation({
      onSuccess: refresh,
      onError: showError,
    });
  const assignCpd =
    trpc.institutionLearning.assignEducationCoordinator.useMutation({
      onSuccess: refresh,
      onError: showError,
    });
  const assignErco =
    trpc.institution.assignDepartmentResponseCoordinator.useMutation({
      onSuccess: refresh,
      onError: showError,
    });

  if (!slot) return null;

  const busy = [
    endHead,
    endCpd,
    endErco,
    grantProduct,
    setProduct,
    inviteAdmin,
    revokeAdminInvite,
    assignHead,
    assignCpd,
    assignErco,
  ].some(mutation => mutation.isPending);
  const endWarning = slot.holders.length > 0 ? primaryEndWarning(slot.kind) : null;
  const replacementBlocked =
    drawerMode === "change" && slot.kind !== "institution_admin";

  const submit = () => {
    if (drawerMode === "end") {
      if (!canEndAppointment(slot.kind) || !reason.trim()) return;
      if (slot.kind.startsWith("dept_head") && slot.assignmentId) {
        endHead.mutate({
          institutionId,
          assignmentId: slot.assignmentId,
          note: reason.trim(),
          role: slot.kind === "dept_head_deputy" ? "deputy" : "primary",
        });
      } else if (slot.kind.startsWith("cpd_dept") && slot.assignmentId) {
        endCpd.mutate({
          institutionId,
          assignmentId: slot.assignmentId,
          role: slot.kind === "cpd_dept_coordinator_deputy" ? "deputy" : "primary",
          reason: reason.trim(),
        });
      } else if (slot.kind.startsWith("erco") && slot.assignmentId) {
        endErco.mutate({
          institutionId,
          assignmentId: slot.assignmentId,
          reason: reason.trim(),
          role: slot.kind === "erco_deputy" ? "deputy" : "primary",
        });
      } else if (
        (slot.kind === "iers_coordinator" ||
          slot.kind === "cpd_coordinator") &&
        slot.assignmentId
      ) {
        setProduct.mutate({
          institutionId,
          roleId: slot.assignmentId,
          roleStatus: "ended",
          reason: reason.trim(),
        });
      }
      return;
    }

    if (
      replacementBlocked ||
      !selected?.userId ||
      eligibility.length
    )
      return;
    const departmentId = slot.departmentId ?? undefined;
    if (slot.kind === "institution_admin") {
      inviteAdmin.mutate({ institutionId, userId: selected.userId });
    } else if (slot.kind === "iers_coordinator") {
      grantProduct.mutate({
        institutionId,
        productKey: "iers",
        roleKey: "iers_coordinator",
        userId: selected.userId,
        invitedEmail: selected.staffEmail ?? "",
      });
    } else if (slot.kind === "cpd_coordinator") {
      grantProduct.mutate({
        institutionId,
        productKey: "cpd_portal",
        roleKey: "cpd_coordinator",
        userId: selected.userId,
        invitedEmail: selected.staffEmail ?? "",
      });
    } else if (slot.kind === "dept_head" || slot.kind === "dept_head_deputy") {
      assignHead.mutate({
        institutionId,
        departmentId: departmentId!,
        userId: selected.userId,
        assignmentRole: slot.kind === "dept_head_deputy" ? "deputy" : "primary",
      });
    } else if (
      slot.kind === "cpd_dept_coordinator" ||
      slot.kind === "cpd_dept_coordinator_deputy"
    ) {
      assignCpd.mutate({
        institutionId,
        departmentId: departmentId!,
        userId: selected.userId,
        assignmentRole:
          slot.kind === "cpd_dept_coordinator_deputy" ? "deputy" : "primary",
      });
    } else if (slot.kind === "erco" || slot.kind === "erco_deputy") {
      assignErco.mutate({
        institutionId,
        departmentId: departmentId!,
        coordinatorUserId: slot.kind === "erco_deputy" ? primaryErcoUserId! : selected.userId,
        deputyUserId: slot.kind === "erco_deputy" ? selected.userId : null,
        backupUserId: null,
        effectiveFrom: new Date().toISOString().slice(0, 10),
        effectiveUntil: null,
      });
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {drawerMode === "end"
              ? "End"
              : drawerMode === "change"
                ? "Change"
                : "Assign"}{" "}
            {divisionAwareLabel(slot.kind, labels[slot.kind], departmentLabel)}
          </SheetTitle>
          <SheetDescription>
            {departmentLabel
              ? `Fixed department: ${departmentLabel}.`
              : "Institution-wide appointment."}{" "}
            The server remains the authority for eligibility and authorization.
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4">
          <div className="rounded-md border bg-muted/20 p-3 text-sm">
            <strong>Selected slot:</strong> {divisionAwareLabel(slot.kind, labels[slot.kind], departmentLabel)}
            {departmentLabel ? ` · ${departmentLabel}` : ""}
          </div>
          {endWarning && drawerMode !== "end" && (
            <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              {endWarning}
            </p>
          )}
          {replacementBlocked && (
            <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              This slot is occupied. End the current appointment with a reason
              before assigning a replacement; the current holder will remain in
              the audit history.
            </p>
          )}
          {drawerMode === "end" ? (
            <label className="space-y-1 text-sm">
              <span className="font-medium">Reason for ending</span>
              <Input
                value={reason}
                onChange={event => setReason(event.target.value)}
                placeholder="Explain why this appointment is ending"
              />
            </label>
          ) : (
            !replacementBlocked && (
              <>
                {selected ? (
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <span>
                      <strong>{selected.staffName}</strong>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {selected.staffEmail}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedStaffId(null)}
                    >
                      Change
                    </Button>
                  </div>
                ) : (
                  <>
                    <Input
                      aria-label="Search staff"
                      placeholder="Search staff by name or email"
                      value={search}
                      onChange={event => setSearch(event.target.value)}
                    />
                    {search && results.length === 0 ? (
                      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground" data-testid="assign-no-match">
                        No one on the roster matches "{search}". If they work here, add them first: Directory, then Add one person. If they are already on the roster, they may be spelled differently.
                      </p>
                    ) : null}
                    {search && results.length > 0 && (
                      <div className="grid gap-1 rounded-md border p-1">
                        {results.map(person => (
                          <button
                            type="button"
                            key={person.id}
                            className="min-h-11 rounded px-3 py-2 text-left hover:bg-muted"
                            onClick={() => {
                              setSelectedStaffId(person.id);
                              setSearch("");
                            }}
                          >
                            {person.staffName}
                            <span className="block text-xs text-muted-foreground">
                              {person.staffEmail}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
                {selected && (
                  <div className="space-y-1 rounded-md border p-3 text-sm">
                    <p className="font-medium">Eligibility</p>
                    {eligibility.length ? (
                      eligibility.map(item => (
                        <p key={item} className="text-destructive">
                          {item}
                          {item.includes("canonical department") ? " To fix: open Directory, find them, choose Change department, then come back." : ""}
                        </p>
                      ))
                    ) : (
                      <p className="text-emerald-700">
                        Eligible checks passed. Server authorization still
                        applies.
                      </p>
                    )}
                  </div>
                )}
                <p className="text-sm text-muted-foreground">
                  {selected
                    ? `Assign ${selected.staffName} as ${divisionAwareLabel(slot.kind, labels[slot.kind], departmentLabel)}${departmentLabel ? ` for ${departmentLabel}` : ""}. They must accept before it takes effect.`
                    : "Select a person to see eligibility before submitting."}
                </p>
              </>
            )
          )}
        </div>
        <SheetFooter>
          {drawerMode !== "end" &&
            (slot.status === "active" ||
              slot.status === "pending_acceptance" ||
              slot.status === "declined") &&
            (canEndAppointment(slot.kind) ||
              (slot.kind === "institution_admin" &&
                slot.status === "pending_acceptance" &&
                slot.assignmentId != null)) && (
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() => {
                  if (slot.kind === "institution_admin") {
                    revokeAdminInvite.mutate({ institutionId, inviteId: slot.assignmentId! });
                    return;
                  }
                  if (slot.status === "pending_acceptance" && !reason.trim()) {
                    setReason("Invitation withdrawn before it was accepted");
                  }
                  if (slot.status === "declined" && !reason.trim()) {
                    setReason("Declined appointment cleared");
                  }
                  setDrawerMode("end");
                }}
              >
                {slot.status === "pending_acceptance"
                  ? "Withdraw invitation"
                  : slot.status === "declined"
                    ? "Clear declined appointment"
                    : "End appointment"}
              </Button>
            )}
          {drawerMode === "end" && !canEndAppointment(slot.kind) && (
            <p className="text-sm text-amber-900">
              Ending an administrator from this drawer is not supported yet.
            </p>
          )}
          {drawerMode !== "end" &&
            slot.status === "pending_acceptance" &&
            (slot.kind === "iers_coordinator" || slot.kind === "cpd_coordinator") &&
            slot.assignmentId != null && (
              <div className="mr-auto max-w-sm space-y-1 text-xs text-muted-foreground">
                <p>
                  Waiting for approval. For safety, a different authorised person from the one who appointed must approve this.
                </p>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  data-testid="approve-chair"
                  onClick={() =>
                    setProduct.mutate({
                      institutionId,
                      roleId: slot.assignmentId!,
                      roleStatus: "active",
                      reason: "Approved from the role register.",
                    })
                  }
                >
                  Approve appointment
                </Button>
              </div>
            )}
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {!replacementBlocked && (
            <Button
              type="button"
              variant={drawerMode === "end" ? "destructive" : "default"}
              disabled={
                busy ||
                (drawerMode === "end"
                  ? reason.trim().length < 3 || !canEndAppointment(slot.kind)
                  : !selected || eligibility.length > 0)
              }
              onClick={submit}
            >
              {busy
                ? "Saving…"
                : drawerMode === "end"
                  ? "End appointment"
                  : drawerMode === "change"
                    ? "Change assignment"
                    : "Assign"}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
