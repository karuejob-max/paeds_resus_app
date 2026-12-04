import { useEffect, useState } from "react";

/**
 * Lets a notification point at one item on an admin page: `?focus=credential-12`.
 * The page gives that item `id="focus-credential-12"`; once it is on screen the
 * page scrolls to it and highlights it, so the reviewer lands on the exact thing
 * instead of the top of a long list.
 */
export function useDeepLinkFocus(ready: boolean): string | null {
  const [focus] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("focus"),
  );
  useEffect(() => {
    if (!focus || !ready) return;
    const el = document.getElementById(`focus-${focus}`);
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [focus, ready]);
  return focus;
}

export const FOCUS_RING = "ring-2 ring-primary ring-offset-2 rounded-xl";

export { adminLink } from "@shared/admin-links";
