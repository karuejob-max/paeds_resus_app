import { toast } from "sonner";

const FRIENDLY: Record<number, string> = {
  401: "Please sign in again, then try the download again.",
  403: "You do not have access to this file. Ask your institution administrator.",
  404: "We could not find that file.",
  410: "This file has expired. Create a new one and try again.",
};

/** The messages we show for each outcome, kept separate so they can be tested. */
export function downloadErrorMessage(status: number, serverMessage?: string | null): string {
  if (status in FRIENDLY && !serverMessage) return FRIENDLY[status];
  if (serverMessage && serverMessage.length < 200) return serverMessage;
  return FRIENDLY[status] ?? "The file could not be created just now. Please try again in a minute.";
}

/**
 * Downloads a file from our own server and tells the person what went wrong instead of failing silently
 * (a plain link with the download attribute shows only "Failed" in the browser).
 */
export async function downloadFile(url: string, fallbackName: string): Promise<boolean> {
  const id = toast.loading("Preparing your file…");
  try {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) {
      let message: string | null = null;
      try { message = ((await res.json()) as { error?: string }).error ?? null; } catch { /* not JSON */ }
      toast.error(downloadErrorMessage(res.status, message), { id });
      return false;
    }
    const blob = await res.blob();
    if (blob.size === 0) { toast.error("The file came back empty. Please try again.", { id }); return false; }
    const disposition = res.headers.get("content-disposition") ?? "";
    const name = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? fallbackName;
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    toast.success("Downloaded", { id });
    return true;
  } catch {
    toast.error("We could not reach the server. Check your connection and try again.", { id });
    return false;
  }
}
