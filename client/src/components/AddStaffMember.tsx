import { useState } from "react";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

const ROLES = [
  ["nurse", "Nurse"], ["doctor", "Doctor"], ["midwife", "Midwife"], ["paramedic", "Paramedic"],
  ["lab_tech", "Lab technician"], ["respiratory_therapist", "Respiratory therapist"], ["support_staff", "Support staff"], ["other", "Other"],
] as const;
type StaffRole = (typeof ROLES)[number][0];

/** Add one person to the roster, for the common case where a file import is far too much (a new head, or the administrator themselves). */
export function AddStaffMember({ institutionId }: { institutionId: number }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const { data: departments } = trpc.institution.getFacilityDepartments.useQuery({ institutionId });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("nurse");
  const [department, setDepartment] = useState("");
  const add = trpc.institution.addStaffMember.useMutation({
    onSuccess: result => {
      toast.success(result.message);
      setName(""); setEmail(""); setDepartment("");
      void utils.institution.getStaffMembers.invalidate({ institutionId });
      void utils.institution.getStats.invalidate({ institutionId });
      void utils.invalidate();
    },
    onError: error => toast.error(error.message || "Could not add this person."),
  });
  const valid = name.trim().length > 1 && /^\S+@\S+\.\S+$/.test(email.trim());
  const fieldClass = "h-9 w-full rounded-md border bg-background px-2 text-sm";
  return (
    <form
      className="space-y-3 rounded-lg border p-4"
      onSubmit={event => { event.preventDefault(); if (valid) add.mutate({ institutionId, staffName: name.trim(), staffEmail: email.trim(), staffRole: role, department: department || undefined }); }}
      data-testid="add-staff-member"
    >
      <div>
        <h3 className="flex items-center gap-2 text-base font-semibold"><UserPlus className="h-4 w-4" aria-hidden />Add one person</h3>
        <p className="text-sm text-muted-foreground">They get an invitation by email. You can appoint them to a role once they are on the roster.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input placeholder="Full name" value={name} onChange={event => setName(event.target.value)} aria-label="Full name" />
        <Input type="email" placeholder="Email" value={email} onChange={event => setEmail(event.target.value)} aria-label="Email" />
        <select className={fieldClass} value={role} onChange={event => setRole(event.target.value as StaffRole)} aria-label="Cadre">
          {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select className={fieldClass} value={department} onChange={event => setDepartment(event.target.value)} aria-label="Department">
          <option value="">Department (choose one)</option>
          {(departments ?? []).map(dept => <option key={dept.id} value={dept.departmentName}>{dept.departmentName}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!valid || add.isPending}>{add.isPending ? "Adding…" : "Add to roster"}</Button>
        {user?.email ? <Button type="button" variant="outline" onClick={() => { setName(user.name ?? ""); setEmail(user.email ?? ""); }}>Add myself</Button> : null}
      </div>
    </form>
  );
}
