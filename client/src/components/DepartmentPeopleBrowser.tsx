import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { DepartmentStaffPanel } from "@/components/DepartmentStaffPanel";

/** Pick any department and fix who is registered in it. For administrators and chairs. */
export function DepartmentPeopleBrowser({ institutionId }: { institutionId: number }) {
  const departments = trpc.institution.getFacilityDepartments.useQuery({ institutionId }, { retry: false, staleTime: 60_000 });
  const [id, setId] = useState<number | null>(null);
  const options = (departments.data ?? []) as Array<{ id: number; departmentName: string }>;
  const chosen = options.find(d => d.id === id);
  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">Department
        <select className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm font-normal" value={id ?? ""} onChange={e => setId(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Choose a department</option>
          {options.map(d => <option key={d.id} value={d.id}>{d.departmentName}</option>)}
        </select>
      </label>
      {chosen ? <DepartmentStaffPanel key={chosen.id} institutionId={institutionId} departmentId={chosen.id} departmentName={chosen.departmentName} /> : <p className="text-sm text-muted-foreground">Choose a department to see who is registered in it, move someone who is in the wrong one, or bring in someone registered elsewhere.</p>}
    </div>
  );
}
