import { useEffect, useRef } from "react";

const FOCUSABLE = "textarea, input:not([type=hidden]), select, button:not([disabled])";

/**
 * When `open` becomes true (or `trigger` changes while open), scroll the element
 * into view and focus its first field so the user can see that something opened.
 * Attach the returned ref to the form/panel container.
 */
export function useRevealOnOpen<T extends HTMLElement = HTMLDivElement>(open: boolean, trigger?: unknown) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    if (!open) return;
    const el = ref.current;
    if (!el) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    el.scrollIntoView?.({ block: "center", behavior: reduce ? "auto" : "smooth" });
    const first = el.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus({ preventScroll: true });
  }, [open, trigger]);
  return ref;
}
