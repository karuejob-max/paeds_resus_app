import { and, count, eq, gt, inArray } from "drizzle-orm";
import { inAppNotifications } from "../../drizzle/schema";

/** One "a colleague tried your challenge" note type per Life Support programme. Add a type here when a programme gets challenge links. */
export const CHALLENGE_ATTEMPT_TYPES = ["bls_challenge_attempt", "acls_challenge_attempt"] as const;
/** At most this many such notes per person per hour across every programme, so shared links can never flood an inbox. */
export const CHALLENGE_NOTES_MAX_PER_HOUR = 5;

export type SharerNote = { type: (typeof CHALLENGE_ATTEMPT_TYPES)[number]; title: string; body: string; actionUrl: string };

/** Writes one in-app note to the person who shared a challenge link. Never throws. */
export async function noteSharer(db: any, sharerId: number, note: SharerNote, now: Date = new Date()): Promise<"sent" | "rate_limited" | "failed"> {
  if (!db) return "failed";
  try {
    const since = new Date(now.getTime() - 60 * 60 * 1000);
    const [row] = await db.select({ n: count() }).from(inAppNotifications)
      .where(and(eq(inAppNotifications.userId, sharerId), inArray(inAppNotifications.type, [...CHALLENGE_ATTEMPT_TYPES]), gt(inAppNotifications.createdAt, since)));
    if (Number(row?.n ?? 0) >= CHALLENGE_NOTES_MAX_PER_HOUR) return "rate_limited";
    await db.insert(inAppNotifications).values({ userId: sharerId, type: note.type, domain: "training", title: note.title, body: note.body, actionUrl: note.actionUrl, read: false });
    return "sent";
  } catch (error) {
    console.warn("[challenge] sharer note skipped:", error instanceof Error ? error.message : error);
    return "failed";
  }
}
