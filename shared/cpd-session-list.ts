/** Grouping and filtering for the CPD sessions list so it stays short as history grows. */
export type CpdSessionBucket = "upcoming" | "attention" | "past" | "other";
export type CpdSessionFilter = CpdSessionBucket | "all";

type SessionLike = {
  name?: string | null;
  presenterName?: string | null;
  eventType?: string | null;
  lifecycleStatus?: string | null;
  isOpen?: boolean | null;
  eventDate?: string | null;
  attendeeCount?: number | null;
  verifiedAttendanceCount?: number | null;
};

/** Today in East Africa Time as YYYY-MM-DD. */
export function todayEatIso(now: Date = new Date()): string {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * upcoming  — today or later (or undated draft/scheduled).
 * attention — already happened but still open for registration or with unverified attendees.
 * past      — happened and settled (or closed).
 * other     — archived, cancelled, voided.
 */
export function bucketCpdSession(event: SessionLike, today: string = todayEatIso()): CpdSessionBucket {
  const status = event.lifecycleStatus ?? (event.isOpen ? "open" : "closed");
  if (["archived", "cancelled", "voided"].includes(status)) return "other";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(event.eventDate ?? "") ? (event.eventDate as string) : null;
  const active = event.isOpen || ["draft", "scheduled", "open", "attendance_review"].includes(status);
  if (date === null) return active ? "upcoming" : "past";
  if (date >= today) return "upcoming";
  const pendingAttendance = (event.attendeeCount ?? 0) > (event.verifiedAttendanceCount ?? 0);
  if (event.isOpen || pendingAttendance) return "attention";
  return "past";
}

export function filterCpdSessions<T extends SessionLike>(events: T[], filter: CpdSessionFilter, query: string, today: string = todayEatIso()): T[] {
  const q = query.trim().toLowerCase();
  return events.filter(event => {
    if (filter !== "all" && bucketCpdSession(event, today) !== filter) return false;
    if (!q) return true;
    return [event.name, event.presenterName, event.eventType].some(v => (v ?? "").toLowerCase().includes(q));
  });
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  cne: "CNE",
  cme: "CME",
  cpd_general: "CPD",
  grand_rounds: "Grand rounds",
  m_and_m: "M&M",
  journal_club: "Journal club",
  workshop: "Workshop",
  other_cadre: "Other cadre",
};

/** Human label for a stored session type (e.g. "cpd_general" → "CPD"). */
export function cpdEventTypeLabel(type: string | null | undefined): string {
  const key = (type ?? "").trim().toLowerCase();
  if (!key) return "Session";
  return EVENT_TYPE_LABELS[key] ?? key.replace(/_/g, " ").replace(/^\w/, c => c.toUpperCase());
}

export const CPD_SESSION_PAGE_SIZE = 10;
