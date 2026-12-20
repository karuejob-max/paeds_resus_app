import { useState } from "react";
import { RevealOnOpen } from "@/components/RevealOnOpen";
import { toast } from "sonner";
import { GraduationCap } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const STATE_LABEL: Record<string, string> = { current: "In the department now", upcoming: "Coming", completed: "Completed", cancelled: "Cancelled" };
const field = "w-full rounded-md border bg-background px-3 py-2 text-sm";

/** Rotating interns: where they are placed, for how long, and who supervises them. */
export function InternPlacementsPanel({ institutionId, departmentId, canPlace }: { institutionId: number; departmentId?: number; canPlace: boolean }) {
  const utils = trpc.useUtils();
  const [showPast, setShowPast] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ staffMemberId: "", departmentId: departmentId ? String(departmentId) : "", startDate: "", endDate: "", supervisorStaffMemberId: "", notes: "" });
  const list = trpc.institutionInterns.list.useQuery({ institutionId, departmentId, includePast: showPast }, { retry: false });
  const pickDept = departmentId ?? (form.departmentId ? Number(form.departmentId) : undefined);
  const candidates = trpc.institutionInterns.candidates.useQuery({ institutionId, departmentId: pickDept }, { enabled: adding, retry: false });
  const departments = trpc.institution.getFacilityDepartments.useQuery({ institutionId }, { enabled: adding && !departmentId, retry: false });
  const refresh = async () => { await utils.institutionInterns.list.invalidate(); };
  const onError = (error: { message: string }) => toast.error(error.message);
  const create = trpc.institutionInterns.create.useMutation({
    onSuccess: async () => { toast.success("Intern placed."); setAdding(false); setForm(f => ({ ...f, staffMemberId: "", startDate: "", endDate: "", supervisorStaffMemberId: "", notes: "" })); await refresh(); },
    onError,
  });
  const cancel = trpc.institutionInterns.cancel.useMutation({ onSuccess: async () => { toast.success("Placement released. The record is kept."); await refresh(); }, onError });
  const setSupervisor = trpc.institutionInterns.setSupervisor.useMutation({ onSuccess: async () => { toast.success("Supervisor saved."); await refresh(); }, onError });
  const ready = form.staffMemberId && pickDept && form.startDate && form.endDate;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><GraduationCap className="h-4 w-4" aria-hidden />Interns</CardTitle>
        <CardDescription>Interns rotate through departments. They are counted in the department only while placed here, and are reported separately from permanent staff in CPD figures.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {list.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : list.error ? <p className="text-sm text-destructive">{list.error.message}</p> : null}
        {list.data && !list.data.length ? <p className="text-sm text-muted-foreground">No interns are placed or expected{departmentId ? " in this department" : ""} at the moment.{canPlace ? " Use “Place an intern” to record who is coming and when." : ""}</p> : null}
        <ul className="space-y-2">
          {list.data?.map(row => (
            <li key={row.id} className="rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0"><span className="font-medium">{row.internName}</span> <span className="text-xs text-muted-foreground">{row.designation ? row.designation.replaceAll("_", " ").toUpperCase() : ""}</span></div>
                <Badge variant={row.state === "current" ? "default" : "outline"}>{STATE_LABEL[row.state]}</Badge>
              </div>
              <p className="mt-1 text-muted-foreground">{!departmentId ? `${row.departmentName} · ` : ""}{row.startDate} to {row.endDate}{row.lifeSupportStatus ? ` · Life support: ${String(row.lifeSupportStatus).replaceAll("_", " ")}` : ""}</p>
              <p className="mt-1">Supervisor: {row.supervisorName ?? <span className="text-amber-700">not chosen yet</span>}</p>
              {canPlace && (row.state === "current" || row.state === "upcoming") ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <SupervisorPicker institutionId={institutionId} departmentId={row.departmentId} value={row.supervisorStaffMemberId} disabled={setSupervisor.isPending} onChange={id => setSupervisor.mutate({ institutionId, placementId: row.id, supervisorStaffMemberId: id })} />
                  <Button size="sm" variant="ghost" disabled={cancel.isPending} onClick={() => { if (window.confirm(`Release ${row.internName} from this placement? The record is kept.`)) cancel.mutate({ institutionId, placementId: row.id }); }}>Release</Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          {canPlace ? <Button size="sm" aria-expanded={adding} onClick={() => setAdding(open => !open)}>{adding ? "Close" : "Place an intern"}</Button> : null}
          <Button size="sm" variant="outline" onClick={() => setShowPast(v => !v)}>{showPast ? "Hide past rotations" : "Show past rotations"}</Button>
        </div>
        {adding ? (
          <RevealOnOpen className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
            {!departmentId ? (
              <label className="text-sm sm:col-span-2">Department
                <select className={field} value={form.departmentId} onChange={e => setForm({ ...form, departmentId: e.target.value, supervisorStaffMemberId: "" })}>
                  <option value="">Choose department</option>
                  {(departments.data ?? []).map((d: { id: number; departmentName: string }) => <option key={d.id} value={d.id}>{d.departmentName}</option>)}
                </select>
              </label>
            ) : null}
            <label className="text-sm sm:col-span-2">Intern
              <select className={field} value={form.staffMemberId} onChange={e => setForm({ ...form, staffMemberId: e.target.value })}>
                <option value="">Choose intern</option>
                {candidates.data?.interns.map(i => <option key={i.id} value={i.id}>{i.name}{i.designation ? ` (${i.designation.replaceAll("_", " ").toUpperCase()})` : ""}</option>)}
              </select>
              {candidates.data && !candidates.data.interns.length ? <span className="mt-1 block text-xs text-muted-foreground">No interns on the roster yet. Add them in People & access with the designation NOI, COI or MOI.</span> : null}
            </label>
            <label className="text-sm">From<input type="date" className={field} value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} /></label>
            <label className="text-sm">To<input type="date" className={field} value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} /></label>
            <label className="text-sm sm:col-span-2">Supervisor (optional, can be set later)
              <select className={field} value={form.supervisorStaffMemberId} onChange={e => setForm({ ...form, supervisorStaffMemberId: e.target.value })}>
                <option value="">Not chosen yet</option>
                {candidates.data?.supervisors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <div className="sm:col-span-2">
              <Button size="sm" loading={create.isPending} disabled={!ready} onClick={() => create.mutate({ institutionId, staffMemberId: Number(form.staffMemberId), departmentId: Number(pickDept), startDate: form.startDate, endDate: form.endDate, supervisorStaffMemberId: form.supervisorStaffMemberId ? Number(form.supervisorStaffMemberId) : undefined })}>Save placement</Button>
            </div>
          </RevealOnOpen>
        ) : null}
      </CardContent>
    </Card>
  );
}

function SupervisorPicker({ institutionId, departmentId, value, disabled, onChange }: { institutionId: number; departmentId: number; value: number | null; disabled: boolean; onChange: (id: number | null) => void }) {
  const candidates = trpc.institutionInterns.candidates.useQuery({ institutionId, departmentId }, { retry: false, staleTime: 60_000 });
  return (
    <select className="rounded-md border bg-background px-2 py-1 text-sm" disabled={disabled} value={value ?? ""} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)} aria-label="Supervisor">
      <option value="">Supervisor…</option>
      {candidates.data?.supervisors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}
