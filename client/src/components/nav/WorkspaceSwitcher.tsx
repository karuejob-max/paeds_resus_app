import { Briefcase, ChevronDown, Stethoscope } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { NavContext } from "./useNavContext";

const ICONS = { provider: Stethoscope, institution: Briefcase } as const;

/**
 * Only rendered when the person actually has more than one workspace, so a
 * single-workspace user never sees a control that does nothing.
 */
export function WorkspaceSwitcher({ ctx }: { ctx: NavContext }) {
  const { workspace, workspaceOptions, switchWorkspace } = ctx;
  if (!workspace || workspaceOptions.length < 2) return null;
  const Icon = ICONS[workspace];
  const current = workspaceOptions.find((o) => o.value === workspace)?.label;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background px-3 text-sm font-medium text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-accent"
        aria-label={`Workspace: ${current}. Switch workspace`}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span>{current}</span>
        <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Workspace</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={workspace}
          onValueChange={(v) => switchWorkspace(v as "provider" | "institution")}
        >
          {workspaceOptions.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
