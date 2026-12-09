import { encodeWorkspaceLens, WORKSPACE_LENS_HEADER, type WorkspaceLens } from "@shared/institution-workspaces";

/** The workspace the person has chosen, sent with every request so the server narrows what it returns to match. */
let current: string | null = null;

export function setActiveWorkspaceLens(lens: WorkspaceLens | null) { current = lens ? encodeWorkspaceLens(lens) : null; }

export function withWorkspaceHeader(init?: RequestInit): RequestInit | undefined {
  if (!current) return init;
  const headers = new Headers(init?.headers);
  headers.set(WORKSPACE_LENS_HEADER, current);
  return { ...init, headers };
}
