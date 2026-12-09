import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WORKSPACE_BLURB, type WorkspaceKind, type WorkspaceOption } from "@shared/institution-workspaces";

type Props = {
  options: WorkspaceOption[];
  selected: WorkspaceOption | undefined;
  waiting: { label: string; scope: string }[];
  previewDepartments: { id: number; name: string }[];
  previewDepartmentId: number | null;
  onSelect: (kind: WorkspaceKind) => void;
  onPreviewDepartment: (id: number | null) => void;
};

/** "Working as": one button per capacity the person holds. Platform admins can also act in the roles they do not hold. */
export function WorkspaceSwitcher({ options, selected, waiting, previewDepartments, previewDepartmentId, onSelect, onPreviewDepartment }: Props) {
  if (options.length <= 1 && waiting.length === 0) return null;
  return (
    <section className="mt-3 rounded-lg border bg-background p-3" aria-label="Choose your workspace" data-testid="workspace-switcher">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Working as</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(option => {
          const active = selected?.kind === option.kind;
          return (
            <Button
              key={option.kind}
              type="button"
              size="sm"
              variant={active ? "default" : "outline"}
              aria-pressed={active}
              className={option.preview && !active ? "border-dashed" : ""}
              onClick={() => onSelect(option.kind)}
            >
              {option.preview ? <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden /> : null}
              {option.label}
            </Button>
          );
        })}
      </div>
      {selected ? (
        <p className="mt-2 text-sm text-muted-foreground">
          <strong className="text-foreground">{selected.scopeText}.</strong> {WORKSPACE_BLURB[selected.kind]}
        </p>
      ) : null}
      {selected?.preview ? (
        <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950" data-testid="workspace-preview-note">
          <p><strong>Acting as this role.</strong> You are a platform admin, so you can do everything this role can. Anything you do is recorded under your own name.</p>
          {selected.needsDepartment ? (
            <label className="mt-2 flex flex-wrap items-center gap-2">
              <span>Department</span>
              <select
                className="rounded-md border bg-background px-2 py-1 text-foreground"
                value={previewDepartmentId ?? ""}
                onChange={event => onPreviewDepartment(event.target.value ? Number(event.target.value) : null)}
              >
                <option value="">Choose a department</option>
                {previewDepartments.map(dept => <option key={dept.id} value={dept.id}>{dept.name}</option>)}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
      {waiting.length > 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Waiting for you to accept: {waiting.map(item => `${item.label} (${item.scope})`).join(", ")}. It becomes a workspace once you accept it on Home.
        </p>
      ) : null}
    </section>
  );
}
