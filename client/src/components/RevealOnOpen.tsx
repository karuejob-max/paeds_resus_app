import type { ReactNode } from "react";
import { useRevealOnOpen } from "@/hooks/useRevealOnOpen";

/** Wrap a form that appears on click: when it mounts it scrolls into view and focuses its first field. */
export function RevealOnOpen({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRevealOnOpen<HTMLDivElement>(true);
  return <div ref={ref} className={className ? `scroll-mt-4 ${className}` : "scroll-mt-4"}>{children}</div>;
}
