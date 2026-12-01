import { cadreLabel, isNonStaffCadre } from "@shared/cadre-label";

/** The cadre a person registered with, shown wherever a reviewer decides about them. Interns and students stand out. */
export function CadreBadge({ cadre, other }: { cadre?: string | null; other?: string | null }) {
  const label = cadreLabel([cadre, other]);
  return (
    <span className={`inline-flex rounded px-1.5 py-0.5 text-xs ${isNonStaffCadre(label) ? "bg-amber-100 text-amber-900" : "bg-muted text-muted-foreground"}`}>
      {label ?? "Cadre not stated"}
    </span>
  );
}
