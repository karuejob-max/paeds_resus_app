import { useMemo } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { useWorkspaceAccess } from "@/hooks/useWorkspaceAccess";
import { trpc } from "@/lib/trpc";
import { getNavModel, type NavModel } from "@/lib/navigation";

export type NavContext = {
  user: ReturnType<typeof useAuth>["user"];
  isAuthenticated: boolean;
  isAdmin: boolean;
  logout: () => void;
  workspace: "provider" | "institution" | null;
  workspaceOptions: { value: "provider" | "institution"; label: string }[];
  switchWorkspace: (next: "provider" | "institution") => void;
  model: NavModel;
};

const WORKSPACE_LABEL = { provider: "Individual", institution: "Institution" } as const;

/**
 * Everything the header, bottom bar and "More" sheet need to agree on: who is
 * signed in, which workspace they are viewing, and which menu model applies.
 * Workspace is a view preference only; server route guards stay authoritative.
 */
export function useNavContext(): NavContext {
  const { user, isAuthenticated, logout } = useAuth();
  const { effectiveWorkspace, setUserRole, workspaceOptions } = useWorkspaceAccess();
  const [, setLocation] = useLocation();
  const workspace = isAuthenticated ? effectiveWorkspace : null;

  // The Instructor entry only appears once someone is actually approved
  // (instructor.getStatus.portalUnlocked).
  const { data: instructorStatus } = trpc.instructor.getStatus.useQuery(undefined, {
    enabled: isAuthenticated && workspace === "provider",
  });
  const instructorUnlocked = Boolean(instructorStatus?.portalUnlocked);

  const model = useMemo(
    () => getNavModel({ isAuthenticated, workspace, instructorUnlocked }),
    [isAuthenticated, workspace, instructorUnlocked],
  );

  return {
    user,
    isAuthenticated,
    isAdmin: (user as { role?: string } | null)?.role === "admin",
    logout,
    workspace,
    workspaceOptions: workspaceOptions.map((o) => ({
      value: o.value,
      label: WORKSPACE_LABEL[o.value],
    })),
    switchWorkspace: (next) => {
      setUserRole(next);
      setLocation(next === "provider" ? "/home" : "/institution");
    },
    model,
  };
}
