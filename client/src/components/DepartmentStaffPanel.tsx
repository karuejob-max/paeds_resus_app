import { useState } from "react";
import { useRevealOnOpen } from "@/hooks/useRevealOnOpen";
import { toast } from "sonner";
import { Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const field = "w-full rounded-md border bg-background px-3 py-2 text-sm";

/** Who works in this department, with a way to correct a wrong department without waiting for an administrator. */
export function DepartmentStaffPanel({ institutionId, departmentId, departmentName }: { institutionId: number; departmentId: number; departmentName: string }) {
  const utils = trpc.useUtils();
  const list = trpc.institutionDepartmentStaff.list.useQuery({ institutionId, departmentId }, { retry: false });
  const departments = trpc.institution.getFacilityDepartments.useQuery({ institutionId }, { retry: false, staleTime: 60_000 });
  const [search, setSearch] = useState("");
  const found = trpc.institutionDepartmentStaff.findElsewhere.useQuery({ institutionId, departmentId, query: search }, { enabled: search.trim().length >= 2, retry: false });
  const [moving, setMoving] = useState<{ staffId: number; name: string; toDepartmentId: number | null; reason: string } | null>(null);
  const move = trpc.institution.reallocateInstitutionStaffDepartment.useMutation({
    onSuccess: async () => {
      toast.success("Department corrected.");
      setMoving(null);
      setSearch("");
      await Promise.all([utils.institutionDepartmentStaff.list.invalidate(), utils.institutionDepartmentStaff.findElsewhere.invalidate(), utils.institution.getStaffMembers.invalidate()]);
    },
    onError: error => toast.error(error.message),
  });
  const [leaving, setLeaving] = useState<{ staffId: number; name: string; reason: string; confirmed: boolean } | null>(null);
  const depart = trpc.institutionDepartmentStaff.recordDeparture.useMutation({
    onSuccess: async result => {
      toast.success(result.alreadyRemoved ? "Already recorded as left." : result.endedAppointments.length ? `Recorded. Ended: ${result.endedAppointments.join(", ")}.` : "Recorded. Their access and future duties have ended.");
      setLeaving(null);
      await Promise.all([utils.institutionDepartmentStaff.list.invalidate(), utils.institutionDepartmentStaff.findElsewhere.invalidate(), utils.institution.getStaffMembers.invalidate(), utils.institutionAccountability.getMyDepartmentRoleBoard.invalidate()]);
    },
    onError: error => toast.error(error.message),
  });
  const options = (departments.data ?? []).filter((d: { id: number }) => d.id !== departmentId) as Array<{ id: number; departmentName: string }>;
  const submit = () => {
    if (!moving?.toDepartmentId) return;
    move.mutate({ institutionId, staffMemberId: moving.staffId, departmentId: moving.toDepartmentId, reason: moving.reason.trim() });
  };
  const reasonOk = (moving?.reason.trim().length ?? 0) >= 10;
  const leaveRef = useRevealOnOpen<HTMLDivElement>(leaving != null, leaving?.staffId);
  const moveRef = useRevealOnOpen<HTMLDivElement>(moving != null, moving?.staffId);
  const leaveReasonOk = (leaving?.reason.trim().length ?? 0) >= 10 && leaving?.confirmed === true;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" aria-hidden />People in {departmentName}</CardTitle>
        <CardDescription>Keep this list true. If someone now works in another department, choose "Moved department". If they have resigned or left the hospital, choose "Resigned / left hospital". Interns are not listed here; they are placed under Interns. Every change is recorded with your reason.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {list.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : list.error ? <p className="text-sm text-destructive">{list.error.message}</p> : null}
        {list.data && !list.data.length ? <p className="text-sm text-muted-foreground">Nobody is registered in this department yet.</p> : null}
        <ul className="divide-y rounded-lg border text-sm">
          {list.data?.map(person => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0"><span className="font-medium">{person.name}</span> <span className="text-xs text-muted-foreground">{person.role?.replaceAll("_", " ")}{person.hasAccount ? "" : " · no account yet"}</span></span>
              <span className="flex flex-wrap gap-1">
                {person.userId ? <Button asChild size="sm" variant="outline"><a href={`/institution/staff?institutionId=${institutionId}&staffId=${person.userId}`}>Staff 360</a></Button> : null}
                <Button size="sm" variant="ghost" aria-expanded={moving?.staffId === person.id} onClick={() => { setLeaving(null); setMoving({ staffId: person.id, name: person.name, toDepartmentId: null, reason: "" }); }}>Moved department</Button>
                <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" aria-expanded={leaving?.staffId === person.id} onClick={() => { setMoving(null); setLeaving({ staffId: person.id, name: person.name, reason: "", confirmed: false }); }}>Resigned / left hospital</Button>
              </span>
            </li>
          ))}
        </ul>
        <div className="space-y-2">
          <label className="block text-sm font-medium">Bring someone in from another department
            <input className={`${field} mt-1 font-normal`} placeholder="Type at least 2 letters of their name" value={search} onChange={e => setSearch(e.target.value)} />
          </label>
          {found.data?.length ? (
            <ul className="divide-y rounded-lg border text-sm">
              {found.data.map(person => (
                <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span><span className="font-medium">{person.name}</span> <span className="text-xs text-muted-foreground">now in {person.currentDepartment}</span></span>
                  <Button size="sm" variant="outline" onClick={() => setMoving({ staffId: person.id, name: person.name, toDepartmentId: departmentId, reason: "" })}>Move to {departmentName}</Button>
                </li>
              ))}
            </ul>
          ) : search.trim().length >= 2 && found.data ? <p className="text-xs text-muted-foreground">Nobody found. Check the spelling, or ask an administrator.</p> : null}
        </div>
        {leaving ? (
          <div ref={leaveRef} className="scroll-mt-4 space-y-2 rounded-lg border border-red-200 bg-red-50/50 p-3" role="dialog" aria-label={`${leaving.name} has left`}>
            <p className="text-sm font-medium">{leaving.name} has left the hospital</p>
            <p className="text-xs text-muted-foreground">This ends their access to the institution and every appointment and future duty they held here (Head or Deputy, ERCo, CPD Coordinator, ERTL, UTL). Their CPD, attendance and past records stay. Administrators are told, and can invite them back if this is a mistake. If they only moved to another department, use "Moved department" instead.</p>
            <textarea className={field} rows={2} placeholder="Why? For example: resigned, last day 30 November (10+ characters)" value={leaving.reason} onChange={e => setLeaving({ ...leaving, reason: e.target.value })} />
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={leaving.confirmed} onChange={e => setLeaving({ ...leaving, confirmed: e.target.checked })} /><span>I confirm that <span className="font-medium">{leaving.name}</span> has resigned or left the hospital.</span></label>
            <div className="flex gap-2">
              <Button size="sm" variant="destructive" loading={depart.isPending} disabled={!leaveReasonOk} onClick={() => depart.mutate({ institutionId, staffMemberId: leaving.staffId, reason: leaving.reason.trim(), confirmedLeftHospital: true })}>Record that they have left</Button>
              <Button size="sm" variant="ghost" onClick={() => setLeaving(null)}>Cancel</Button>
            </div>
          </div>
        ) : null}
        {moving ? (
          <div ref={moveRef} className="scroll-mt-4 space-y-2 rounded-lg border bg-muted/30 p-3" role="dialog" aria-label={`Move ${moving.name}`}>
            <p className="text-sm font-medium">Move {moving.name}</p>
            {moving.toDepartmentId !== departmentId ? (
              <select className={field} value={moving.toDepartmentId ?? ""} onChange={e => setMoving({ ...moving, toDepartmentId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Choose the correct department</option>
                {options.map(d => <option key={d.id} value={d.id}>{d.departmentName}</option>)}
              </select>
            ) : <p className="text-sm text-muted-foreground">Into {departmentName}.</p>}
            <textarea className={field} rows={2} placeholder="Why? For example: works in NBU, registered Paeds by mistake (10+ characters)" value={moving.reason} onChange={e => setMoving({ ...moving, reason: e.target.value })} />
            <p className="text-xs text-muted-foreground">Any readiness duties or rota slots they held in the old department end so they can be reassigned.</p>
            <div className="flex gap-2">
              <Button size="sm" loading={move.isPending} disabled={!moving.toDepartmentId || !reasonOk} onClick={submit}>Confirm move</Button>
              <Button size="sm" variant="ghost" onClick={() => setMoving(null)}>Cancel</Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
