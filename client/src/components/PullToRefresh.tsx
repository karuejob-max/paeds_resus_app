import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

/**
 * An iPhone app added to the Home Screen has no browser bar, so there is no reload button and no
 * pull-to-refresh. This adds the familiar pull-down gesture, only when the app runs as an installed app.
 */
const THRESHOLD = 80;

export function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    if (!isInstalledApp()) return;
    const blocked = (target: EventTarget | null) =>
      target instanceof Element && !!target.closest('[role="dialog"], [data-vaul-drawer], [data-no-ptr], textarea, input, select');

    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0 || blocked(e.target) || e.touches.length !== 1) return;
      startY.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (startY.current == null) return;
      if (window.scrollY > 0) { startY.current = null; pullRef.current = 0; setPull(0); return; }
      const delta = e.touches[0].clientY - startY.current;
      if (delta <= 0) { pullRef.current = 0; setPull(0); return; }
      pullRef.current = Math.min(delta * 0.5, 110);
      setPull(pullRef.current);
    };
    const onEnd = () => {
      const reached = pullRef.current >= THRESHOLD * 0.5;
      startY.current = null;
      pullRef.current = 0;
      if (reached) {
        setRefreshing(true);
        setPull(THRESHOLD * 0.5);
        window.setTimeout(() => window.location.reload(), 150);
      } else {
        setPull(0);
      }
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  if (pull <= 0 && !refreshing) return null;
  const ready = pull >= THRESHOLD * 0.5;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed left-0 right-0 z-[100] flex justify-center"
      style={{ top: "calc(env(safe-area-inset-top) + 8px)", transform: `translateY(${Math.min(pull, 60)}px)`, opacity: Math.min(1, pull / 30) }}
    >
      <div className="flex items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-xs shadow">
        <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} style={{ transform: refreshing ? undefined : `rotate(${pull * 3}deg)` }} />
        {refreshing ? "Refreshing…" : ready ? "Release to refresh" : "Pull to refresh"}
      </div>
    </div>
  );
}
