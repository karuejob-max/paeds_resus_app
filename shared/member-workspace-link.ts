/**
 * Where a hospital-specific alert sends a nurse: that hospital's member workspace, so someone linked to several
 * hospitals lands on the right one. `focus` is optional and only scrolls the page; it never grants access.
 */
export function memberWorkspacePath(institutionId: number, focus?: string): string {
  const params = new URLSearchParams({ institutionId: String(institutionId), workspace: "member" });
  if (focus) params.set("focus", focus);
  return `/institution?${params.toString()}`;
}
