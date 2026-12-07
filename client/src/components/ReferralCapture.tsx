import { useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

const KEY = "pr_ref";

function safeGet(): string | null {
  try { return window.localStorage.getItem(KEY); } catch { return null; }
}
function safeSet(v: string) {
  try { window.localStorage.setItem(KEY, v); } catch { /* storage can be unavailable */ }
}
function safeClear() {
  try { window.localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** Remembers a colleague's ?ref= code and tells the platform once the visitor has signed in. Renders nothing. */
export function ReferralCapture() {
  const { isAuthenticated } = useAuth();
  const claim = trpc.completeFour.claimReferral.useMutation();

  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref && /^[0-9a-zA-Z]{3,12}$/.test(ref)) safeSet(ref);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    const code = safeGet();
    if (!code) return;
    // Clear first so a failure never loops; a bad or used code is simply ignored.
    safeClear();
    claim.mutate({ code });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  return null;
}
