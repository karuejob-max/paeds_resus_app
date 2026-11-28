/** Grouping and filtering for the CPD sessions list so it stays short as history grows. */
export type CpdSessionBucket = "upcoming" | "past" | "other";
export type CpdSessionFilter = CpdSessionBucket | "all";

type SessionLike = { name?: string | null; presenterName?: string | null; eventType?: string | null; lifecycleStatus?: string | null; isOpen?: boolean | null };

export function bucketCpdSession(event: SessionLike): CpdSessionBucket {
  const status = event.lifecycleStatus ?? (event.isOpen ? "open" : "closed");
  if (event.isOpen || ["draft", "scheduled", "open", "attendance_review"].includes(status)) return "upcoming";
  if (["closed", "certificates_issued"].includes(status)) return "past";
  return "other"; // archived, cancelled, voided
}

export function filterCpdSessions<T extends SessionLike>(events: T[], filter: CpdSessionFilter, query: string): T[] {
  const q = query.trim().toLowerCase();
  return events.filter(event => {
    if (filter !== "all" && bucketCpdSession(event) !== filter) return false;
    if (!q) return true;
    return [event.name, event.presenterName, event.eventType].some(v => (v ?? "").toLowerCase().includes(q));
  });
}

export const CPD_SESSION_PAGE_SIZE = 10;
