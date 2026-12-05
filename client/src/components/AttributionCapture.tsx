import { useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { parseAttribution } from "@shared/attribution";

const KEY = "pr_first_touch";
const SENT = "pr_first_touch_sent";

/** Remembers the first marketing touch in this browser, then tells the server once the person has an account. */
export function AttributionCapture() {
  const { isAuthenticated } = useAuth();
  const record = trpc.acquisition.record.useMutation();
  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) {
        const a = parseAttribution(window.location.search, document.referrer, window.location.pathname, window.location.hostname);
        localStorage.setItem(KEY, JSON.stringify({ ...a, firstSeenAt: Date.now() }));
      }
    } catch { /* storage unavailable: skip */ }
  }, []);
  useEffect(() => {
    if (!isAuthenticated) return;
    try {
      if (localStorage.getItem(SENT)) return;
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      record.mutate(JSON.parse(raw), { onSuccess: () => { try { localStorage.setItem(SENT, "1"); } catch { /* ignore */ } } });
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);
  return null;
}
