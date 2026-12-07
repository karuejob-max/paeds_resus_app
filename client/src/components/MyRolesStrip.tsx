import { Briefcase } from "lucide-react";

export type MyRoleLine = { key: string; label: string; scope: string; pending?: boolean };

/** "What I am here" in one line: every appointment with the department or scope it covers. */
export function MyRolesStrip({ roles, className = "" }: { roles: MyRoleLine[] | undefined; className?: string }) {
  if (!roles?.length) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-xs ${className}`} data-my-roles-strip aria-label="My roles">
      <span className="inline-flex items-center gap-1 font-medium text-muted-foreground"><Briefcase className="h-3.5 w-3.5" aria-hidden />My roles</span>
      {roles.map(role => (
        <span
          key={role.key}
          className={`rounded-full border px-2.5 py-0.5 ${role.pending ? "border-amber-300 bg-amber-50 text-amber-900" : "bg-muted/60 text-foreground"}`}
        >
          {role.label} <span className="text-muted-foreground">· {role.scope}</span>{role.pending ? " · awaiting your acceptance" : ""}
        </span>
      ))}
    </div>
  );
}
