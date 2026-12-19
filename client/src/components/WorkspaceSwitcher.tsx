import { Eye } from "lucide-react";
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

/** Compact "Working as" control. It shows only the selected capacity until the person opens the menu. */
export function WorkspaceSwitcher({ options, selected, waiting, previewDepartments, previewDepartmentId, onSelect, onPreviewDepartment }: Props) {
  if (options.length <= 1 && waiting.length === 0) return null;
  return (
    <section className="mt-3 rounded-lg border bg-background p-3" aria-label="Choose your workspace" data-testid="workspace-switcher">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="institution-workspace-choice" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Working as</label>
        <select
          id="institution-workspace-choice"
          className="min-w-0 max-w-full rounded-md border bg-background px-3 py-2 text-sm font-medium text-foreground"
          value={selected?.kind ?? ""}
          onChange={event => {
            const kind = event.target.value as WorkspaceKind;
            if (options.some(option => option.kind === kind)) onSelect(kind);
          }}
        >
          {options.map(option => <option key={option.kind} value={option.kind}>{option.preview ? "Preview: " : ""}{option.label}</option>)}
        </select>
        {selected?.preview ? <Eye className="h-4 w-4 text-amber-700" aria-label="Preview workspace" /> : null}
      </div>
      {selected ? (
        <p className="mt-2 text-sm text-muted-foreground">
          <strong className="text-foreground">{selected.scopeText}.</strong> {WORKSPACE_BLURB[selected.kind]}
        </p>
      ) : null}
      {selected?.preview ? (
        <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950" data-testid="workspace-preview-note">
          <p><strong>Acting as this role.</strong> You are an administrator, so you can do everything this role can. Anything you do is recorded under your own name.</p>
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
          Waiting for you to accept: {waiting.map(item => `${item.label} (${item.scope})`).join(", ")}. Accept or decline it on Today in your member workspace at this hospital; it becomes a workspace once you accept.
        </p>
      ) : null}
    </section>
  );
}
