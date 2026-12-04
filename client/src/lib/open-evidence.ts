import { useCallback, useState } from "react";

/**
 * Opens a private evidence file for review.
 *
 * Browsers block `window.open` once an `await` has passed, so the tab is opened
 * synchronously on the click and pointed at the signed link when it arrives.
 * If the tab is blocked the link is returned so the reviewer can click it, and
 * any failure is shown instead of being swallowed.
 */
export function useEvidenceOpener() {
  const [error, setError] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const open = useCallback(async (getUrl: () => Promise<string | null | undefined>) => {
    setError(null);
    setFallbackUrl(null);
    setOpening(true);
    const tab = window.open("", "_blank");
    try {
      const url = await getUrl();
      if (!url) throw new Error("The file could not be found. Ask the learner to upload it again.");
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        setFallbackUrl(url);
        setError("Your browser blocked the new tab. Use the link below.");
      }
    } catch (e) {
      tab?.close();
      setError(e instanceof Error && e.message ? e.message : "The file could not be opened. Try again, or ask the learner to upload it again.");
    } finally {
      setOpening(false);
    }
  }, []);

  return { open, error, fallbackUrl, opening };
}
