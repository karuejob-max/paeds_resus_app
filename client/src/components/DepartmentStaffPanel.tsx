import { useState } from "react";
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
  const options = (departments.data ?? []).filter((d: { id: number }) => d.id !== departmentId) as Array<{ id: number; departmentName: string }>;
  const submit = () => {
    if (!moving?.toDepartmentId) return;
    move.mutate({ institutionId, staffMemberId: moving.staffId, departmentId: moving.toDepartmentId, reason: moving.reason.trim() });
  };
  const reasonOk = (moving?.reason.trim().length ?? 0) >= 10;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" aria-hidden />People in {departmentName}</CardTitle>
        <CardDescription>Registered in the wrong department? Move them out, or bring someone in. Interns are not listed here; they are placed under Interns. Every change is recorded with your reason.</CardDescription>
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
                <Button size="sm" variant="ghost" onClick={() => setMoving({ staffId: person.id, name: person.name, toDepartmentId: null, reason: "" })}>Wrong department?</Button>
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
        {moving ? (
          <div className="space-y-2 rounded-lg border bg-muted/30 p-3" role="dialog" aria-label={`Move ${moving.name}`}>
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
              <Button size="sm" disabled={!moving.toDepartmentId || !reasonOk || move.isPending} onClick={submit}>Confirm move</Button>
              <Button size="sm" variant="ghost" onClick={() => setMoving(null)}>Cancel</Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
