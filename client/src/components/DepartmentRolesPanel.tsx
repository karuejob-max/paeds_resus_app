import { useState } from "react";
import { RevealOnOpen } from "@/components/RevealOnOpen";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { askReason } from "@/lib/ask-reason";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { DepartmentStaffPanel } from "@/components/DepartmentStaffPanel";
import { InternPlacementsPanel } from "@/components/InternPlacementsPanel";
import { CalendarClock, CheckCircle2, CircleDashed, Clock3, UserPlus, Users, XCircle } from "lucide-react";
import { formatAwayDate, MAX_AWAY_DAYS } from "@shared/head-away";
import { nairobiToday } from "@shared/duty-rota";

type Holder = { userId: number; name: string; status: "pending_acceptance" | "active" | "declined" | "ended" } | null;
type Kind = "head_deputy" | "erco" | "erco_deputy" | "cpd" | "cpd_deputy";

const LABEL: Record<Kind, string> = {
  head_deputy: "Deputy Departmental Head",
  erco: "Emergency Response Coordinator (ERCo)",
  erco_deputy: "Deputy ERCo",
  cpd: "Departmental CPD Coordinator",
  cpd_deputy: "Deputy CPD Coordinator",
};
const HELP: Record<Kind, string> = {
  head_deputy: "Shares the running of this department with you. They must accept before the role takes effect.",
  erco: "A registered nurse in this department who owns emergency readiness for the unit.",
  erco_deputy: "Covers the ERCo. Appoint after the ERCo has accepted.",
  cpd: "Plans and runs CPD sessions for this department.",
  cpd_deputy: "Covers the CPD Coordinator. Appoint after the Coordinator has accepted.",
};

function StatusBadge({ holder }: { holder: Holder }) {
  if (!holder) return <Badge variant="outline"><CircleDashed className="mr-1 h-3 w-3" />Vacant</Badge>;
  if (holder.status === "active") return <Badge><CheckCircle2 className="mr-1 h-3 w-3" />Active</Badge>;
  if (holder.status === "pending_acceptance") return <Badge variant="secondary"><Clock3 className="mr-1 h-3 w-3" />Waiting for them to accept</Badge>;
  if (holder.status === "declined") return <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" />Declined</Badge>;
  return <Badge variant="outline">Ended</Badge>;
}

function ErcoCandidates({ institutionId, departmentId, children }: { institutionId: number; departmentId: number; children: (people: Array<{ userId: number; name: string; email: string }>, state: { loading: boolean; error: string | null }) => React.ReactNode }) {
  const query = trpc.institution.getDepartmentNurseCandidates.useQuery({ institutionId, departmentId }, { retry: false, staleTime: 30_000 });
  const people = (query.data ?? []).filter(row => row.userId != null && row.assignable).map(row => ({ userId: row.userId as number, name: row.staffName, email: row.staffEmail }));
  return <>{children(people, { loading: query.isLoading, error: query.error?.message ?? null })}</>;
}

type AwayInfo = { from: string; until: string; note: string | null; state: "away_now" | "upcoming" } | null;

/**
 * Away cover. The Deputy works alongside the Head at all times; while the Head is away the Deputy
 * shows as acting head. The accepted Head (or an administrator, or the Nursing Division) sets the dates.
 */
function HeadAwayCover({ institutionId, assignmentId, headName, deputy, away, canSet, today, onSaved }: {
  institutionId: number;
  assignmentId: number;
  headName: string;
  deputy: Holder;
  away: AwayInfo;
  canSet: boolean;
  today: string;
  onSaved: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState(away?.from ?? today);
  const [until, setUntil] = useState(away?.until ?? "");
  const [note, setNote] = useState(away?.note ?? "");
  const save = trpc.institutionAccountability.setDepartmentHeadAway.useMutation({
    onSuccess: async result => {
      toast.success(result.cleared ? "Away dates cleared." : "Away dates saved.");
      setEditing(false);
      await onSaved();
    },
    onError: error => toast.error(error.message),
  });
  const activeDeputy = deputy?.status === "active" ? deputy : null;
  const acting = activeDeputy ? activeDeputy.name : null;
  if (!away && !canSet) return null;
  return (
    <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3">
      <div className="flex items-start gap-2">
        <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold">Away cover</p>
          {away?.state === "away_now" ? (
            <p className="text-sm">{headName} is away until {formatAwayDate(away.until)}. {acting ? <><span className="font-medium">{acting}</span> is acting head.</> : "No Deputy has accepted yet, so nobody is acting head."}</p>
          ) : away?.state === "upcoming" ? (
            <p className="text-sm">{headName} is away from {formatAwayDate(away.from)} to {formatAwayDate(away.until)}. {acting ? <>{acting} will be acting head.</> : "No Deputy has accepted yet, so nobody will be acting head."}</p>
          ) : (
            <p className="text-xs text-muted-foreground">The Deputy works alongside the Head at all times. Set the dates the Head is away and the Deputy shows as acting head for them.</p>
          )}
          {away?.note ? <p className="text-xs text-muted-foreground">{away.note}</p> : null}
        </div>
      </div>
      {canSet && !editing && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => { setFrom(away?.from ?? today); setUntil(away?.until ?? ""); setNote(away?.note ?? ""); setEditing(true); }}>{away ? "Change away dates" : "Set away dates"}</Button>
          {away && <Button type="button" size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ institutionId, assignmentId, awayFrom: null, awayUntil: null })}>{away.state === "away_now" ? "Back early, clear dates" : "Clear away dates"}</Button>}
        </div>
      )}
      {canSet && editing && (
        <RevealOnOpen className="mt-3 space-y-2 rounded-md border bg-background p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm"><span className="mb-1 block font-medium">First day away</span>
              <input type="date" className="min-h-11 w-full rounded-md border bg-background px-3" value={from} onChange={event => setFrom(event.target.value)} />
            </label>
            <label className="block text-sm"><span className="mb-1 block font-medium">Last day away</span>
              <input type="date" className="min-h-11 w-full rounded-md border bg-background px-3" min={from || today} value={until} onChange={event => setUntil(event.target.value)} />
            </label>
          </div>
          <label className="block text-sm"><span className="mb-1 block font-medium">Note for the team (optional)</span>
            <input type="text" maxLength={200} placeholder="For example: annual leave, or a course in Nairobi" className="min-h-11 w-full rounded-md border bg-background px-3" value={note} onChange={event => setNote(event.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground">Up to {MAX_AWAY_DAYS} days at a time. {acting ? `${acting} is told they will be acting head.` : "Appoint a Deputy so someone shows as acting head."}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={!from || !until || save.isPending} onClick={() => save.mutate({ institutionId, assignmentId, awayFrom: from, awayUntil: until, note: note.trim() || undefined })}>{save.isPending ? "Saving…" : "Save away dates"}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </RevealOnOpen>
      )}
    </div>
  );
}

export function DepartmentRolesPanel({ institutionId }: { institutionId: number }) {
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const board = trpc.institutionAccountability.getMyDepartmentRoleBoard.useQuery({ institutionId }, { staleTime: 15_000 });
  const [openSlot, setOpenSlot] = useState<string | null>(null);
  const [picked, setPicked] = useState<string>("");
  const refresh = async () => {
    setOpenSlot(null);
    setPicked("");
    await Promise.all([
      utils.institutionAccountability.getMyDepartmentRoleBoard.invalidate({ institutionId }),
      utils.institution.getDepartmentResponseCoordinators.invalidate({ institutionId }),
      utils.institutionLearning.listEducationCoordinators.invalidate({ institutionId }),
      utils.institutionAccountability.listDepartmentHeads.invalidate(),
    ]);
  };
  const onError = (error: { message: string }) => toast.error(error.message);
  const assignErco = trpc.institution.assignDepartmentResponseCoordinator.useMutation({ onSuccess: async () => { toast.success("Invitation sent. They must accept before the role takes effect."); await refresh(); }, onError });
  const endErco = trpc.institution.endDepartmentResponseCoordinatorAssignment.useMutation({ onSuccess: async () => { toast.success("Done."); await refresh(); }, onError });
  const assignCpd = trpc.institutionLearning.assignEducationCoordinator.useMutation({ onSuccess: async () => { toast.success("Invitation sent. They must accept before the role takes effect."); await refresh(); }, onError });
  const endCpd = trpc.institutionLearning.endEducationCoordinator.useMutation({ onSuccess: async () => { toast.success("Done."); await refresh(); }, onError });
  const assignHead = trpc.institutionAccountability.assignDepartmentHead.useMutation({ onSuccess: async () => { toast.success("Invitation sent. They must accept before the role takes effect."); await refresh(); }, onError });
  const endHead = trpc.institutionAccountability.endDepartmentHead.useMutation({ onSuccess: async () => { toast.success("Done."); await refresh(); }, onError });
  const busy = [assignErco, endErco, assignCpd, endCpd, assignHead, endHead].some(m => m.isPending);

  if (board.isLoading) return <Card><CardContent className="p-6 text-sm text-muted-foreground">Loading your department team…</CardContent></Card>;
  if (board.isError) return <Card><CardContent className="p-6 text-sm text-destructive">{board.error.message}</CardContent></Card>;
  if (!board.data?.canManage) return <Card><CardContent className="p-6 text-sm text-muted-foreground">Appointing a department team is available to accepted Departmental Heads and Deputies.</CardContent></Card>;
  if (board.data.departments.length === 0) return <Card><CardContent className="p-6 text-sm text-muted-foreground">No department found for you yet.</CardContent></Card>;

  const end = async (kind: Kind, assignmentId: number, pending: boolean) => {
    const reason = await askReason(
      pending ? "Why are you withdrawing this invitation? (kept in the audit record)" : "Why is this appointment ending? (kept in the audit record)",
      { title: pending ? "Withdraw invitation" : "End appointment", confirmLabel: pending ? "Withdraw" : "End appointment" },
    );
    if (!reason) return;
    const role = kind.endsWith("deputy") ? "deputy" as const : "primary" as const;
    if (kind === "head_deputy") endHead.mutate({ institutionId, assignmentId, note: reason, role: "deputy" });
    else if (kind.startsWith("erco")) endErco.mutate({ institutionId, assignmentId, reason, role });
    else endCpd.mutate({ institutionId, assignmentId, reason, role });
  };

  return (
    <div className="space-y-5">
      <Card className="border-violet-200 bg-violet-50/30">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-violet-700" />My people and team</CardTitle>
          <CardDescription>First, your people: record who has moved or left. Then your team: appoint, replace or withdraw your Deputy, ERCo and CPD Coordinator. Each person must accept before the role takes effect.</CardDescription>
        </CardHeader>
      </Card>
      {board.data.departments.map(department => (
        <DepartmentStaffPanel key={`staff-${department.departmentId}`} institutionId={institutionId} departmentId={department.departmentId} departmentName={department.departmentName} />
      ))}
      {board.data.departments.map(department => (
        <InternPlacementsPanel key={`interns-${department.departmentId}`} institutionId={institutionId} departmentId={department.departmentId} canPlace />
      ))}
      {board.data.departments.map(department => {
        const slots: Array<{ kind: Kind; holder: Holder; assignmentId: number | null; blockedReason: string | null }> = [
          ...(department.canAppointDeputyHead ? [{ kind: "head_deputy" as const, holder: department.head?.deputy ?? null, assignmentId: department.head?.assignmentId ?? null, blockedReason: department.head?.primary?.status === "active" ? null : "The Departmental Head must accept their appointment before a Deputy is added." }] : []),
          { kind: "erco", holder: department.erco?.primary ?? null, assignmentId: department.erco?.assignmentId ?? null, blockedReason: department.iersReady ? null : "This department is not set up for emergency readiness yet. Ask an institution administrator to confirm it first." },
          { kind: "erco_deputy", holder: department.erco?.deputy ?? null, assignmentId: department.erco?.assignmentId ?? null, blockedReason: department.erco?.primary?.status === "active" ? null : "Appoint the ERCo and wait for them to accept first." },
          { kind: "cpd", holder: department.cpd?.primary ?? null, assignmentId: department.cpd?.assignmentId ?? null, blockedReason: null },
          { kind: "cpd_deputy", holder: department.cpd?.deputy ?? null, assignmentId: department.cpd?.assignmentId ?? null, blockedReason: department.cpd?.primary?.status === "active" ? null : "Appoint the CPD Coordinator and wait for them to accept first." },
        ];
        return (
          <Card key={department.departmentId}>
            <CardHeader className="pb-2"><CardTitle className="text-base">{department.departmentName} team</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {user && department.head?.deputy?.userId === user.id && department.head.deputy.status === "active" && department.head.primary
                ? <p className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm">You are Deputy Departmental Head here, working alongside <span className="font-medium">{department.head.primary.name}</span>. {department.head.primary.status === "active" ? "Your authority follows their appointment: if it ends, yours ends with it." : "Your authority starts once they have accepted."}</p>
                : null}
              {department.head?.primary?.status === "active" && (
                <HeadAwayCover
                  key={`away-${department.head.assignmentId}-${department.head.away?.from ?? ""}-${department.head.away?.until ?? ""}`}
                  institutionId={institutionId}
                  assignmentId={department.head.assignmentId}
                  headName={department.head.primary.name}
                  deputy={department.head.deputy}
                  away={department.head.away}
                  canSet={department.canSetHeadAway}
                  today={board.data.today ?? nairobiToday()}
                  onSaved={refresh}
                />
              )}
              {slots.map(slot => {
                const key = `${department.departmentId}-${slot.kind}`;
                const isOpen = openSlot === key;
                const excluded = new Set<number>([
                  ...(slot.kind === "head_deputy" ? [department.head?.primary?.userId ?? 0] : []),
                  ...(slot.kind === "erco_deputy" ? [department.erco?.primary?.userId ?? 0] : []),
                  ...(slot.kind === "cpd_deputy" ? [department.cpd?.primary?.userId ?? 0] : []),
                ]);
                const submit = () => {
                  const userId = Number(picked);
                  if (!userId) return;
                  if (slot.kind === "head_deputy") assignHead.mutate({ institutionId, departmentId: department.departmentId, userId, assignmentRole: "deputy" });
                  else if (slot.kind === "erco") assignErco.mutate({ institutionId, departmentId: department.departmentId, coordinatorUserId: userId, deputyUserId: null, backupUserId: null, effectiveFrom: new Date().toISOString().slice(0, 10), effectiveUntil: null });
                  else if (slot.kind === "erco_deputy") assignErco.mutate({ institutionId, departmentId: department.departmentId, coordinatorUserId: department.erco!.primary!.userId, deputyUserId: userId, backupUserId: null, effectiveFrom: new Date().toISOString().slice(0, 10), effectiveUntil: null });
                  else assignCpd.mutate({ institutionId, departmentId: department.departmentId, userId, assignmentRole: slot.kind === "cpd_deputy" ? "deputy" : "primary" });
                };
                const picker = (people: Array<{ userId: number; name: string; email: string }>, state: { loading: boolean; error: string | null }) => (
                  <div className="mt-3 space-y-2 rounded-md border bg-muted/30 p-3">
                    {state.loading ? <p className="text-sm text-muted-foreground">Finding eligible colleagues…</p> : state.error ? <p className="text-sm text-destructive">{state.error}</p> : people.filter(p => !excluded.has(p.userId)).length === 0 ? (
                      <p className="text-sm text-muted-foreground">No eligible colleague found in this department yet. They need a linked Paeds Resus account in this department{slot.kind.startsWith("erco") ? " and a registered nurse profile" : ""}.</p>
                    ) : (
                      <label className="block text-sm"><span className="mb-1 block font-medium">Choose a colleague</span>
                        <select className="min-h-11 w-full rounded-md border bg-background px-3" value={picked} onChange={event => setPicked(event.target.value)}>
                          <option value="">Select a person…</option>
                          {people.filter(p => !excluded.has(p.userId)).map(person => <option key={person.userId} value={person.userId}>{person.name}{person.email ? ` (${person.email})` : ""}</option>)}
                        </select>
                      </label>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" disabled={!picked || busy} onClick={submit}>{busy ? "Sending…" : "Send invitation"}</Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => { setOpenSlot(null); setPicked(""); }}>Cancel</Button>
                    </div>
                  </div>
                );
                return (
                  <div key={key} className="rounded-lg border p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{LABEL[slot.kind]}</p>
                        <p className="text-xs text-muted-foreground">{HELP[slot.kind]}</p>
                        {slot.holder && <p className="mt-1 text-sm">{slot.holder.name}</p>}
                      </div>
                      <StatusBadge holder={slot.holder} />
                    </div>
                    {slot.holder?.status === "declined" && <p className="mt-2 text-xs text-destructive">They declined this role. Appoint someone else.</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(!slot.holder || slot.holder.status === "declined") && (
                        slot.blockedReason
                          ? <p className="text-xs text-amber-900">{slot.blockedReason}</p>
                          : <Button type="button" size="sm" disabled={busy} aria-expanded={isOpen} onClick={() => { setOpenSlot(isOpen ? null : key); setPicked(""); }}><UserPlus className="mr-1.5 h-4 w-4" />Appoint</Button>
                      )}
                      {slot.holder?.status === "pending_acceptance" && slot.assignmentId != null && (
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => end(slot.kind, slot.assignmentId!, true)}>Withdraw invitation</Button>
                      )}
                      {slot.holder?.status === "active" && slot.assignmentId != null && (
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => end(slot.kind, slot.assignmentId!, false)}>End appointment</Button>
                      )}
                    </div>
                    {isOpen && <RevealOnOpen>{slot.kind.startsWith("erco")
                      ? <ErcoCandidates institutionId={institutionId} departmentId={department.departmentId}>{picker}</ErcoCandidates>
                      : picker(department.staff.map(person => ({ userId: person.userId, name: person.name, email: person.email })), { loading: false, error: null })}</RevealOnOpen>}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
