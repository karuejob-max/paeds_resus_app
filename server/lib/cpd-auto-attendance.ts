import { and, eq } from "drizzle-orm";
import {
  cpdAttendanceAuditEvents,
  cpdAttendeeQuizAttempts,
  cpdAttendees,
  cpdEventQuizzes,
  cpdEvents,
} from "../../drizzle/schema";
import { canRegisterForEvent } from "./cpd-contract";
import { bestCpdQuizAttemptPassed } from "./cpd-quiz";
import { notifyNckCodeAvailable, todayEat } from "./cpd-nck-notify";

/**
 * Attendance verifies itself (owner decision: "decentralize, no bottlenecks").
 * A person who registers or checks in through the session's own QR link while
 * the session is open, on the session's day, is verified at once; a coordinator
 * no longer has to approve every attendee one by one. If the session has a
 * required quiz, verification waits for a pass. Coordinators can still correct
 * any record (excuse or cancel it) afterwards; every change is audited.
 *
 * Pure rule, exported for tests.
 */
export function shouldAutoVerify(input: {
  lifecycleStatus: string | null | undefined;
  isOpen: boolean;
  eventDateAt: string | null;
  today: string;
  requiresQuiz: boolean;
  quizPassed: boolean;
  currentStatus: string;
}): boolean {
  if (input.currentStatus !== "registered" && input.currentStatus !== "checked_in") return false;
  if (!canRegisterForEvent(input.lifecycleStatus, input.isOpen)) return false;
  if (!input.eventDateAt || input.eventDateAt !== input.today) return false;
  if (input.requiresQuiz && !input.quizPassed) return false;
  return true;
}

function isoDate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

/** Verify one attendee automatically when the rule allows; returns the resulting status. */
export async function autoVerifyAttendance(
  db: any,
  input: { attendeeId: number; actorUserId: number; trigger: "registration" | "check_in" | "quiz_pass"; now?: Date },
): Promise<{ verified: boolean; attendanceStatus: string }> {
  const [row] = await db
    .select({
      attendeeId: cpdAttendees.id,
      eventId: cpdAttendees.cpdEventId,
      institutionalAccountId: cpdAttendees.institutionalAccountId,
      attendanceStatus: cpdAttendees.attendanceStatus,
      lifecycleStatus: cpdEvents.lifecycleStatus,
      isOpen: cpdEvents.isOpen,
      eventDateAt: cpdEvents.eventDateAt,
    })
    .from(cpdAttendees)
    .innerJoin(cpdEvents, eq(cpdEvents.id, cpdAttendees.cpdEventId))
    .where(eq(cpdAttendees.id, input.attendeeId))
    .limit(1);
  if (!row) return { verified: false, attendanceStatus: "registered" };
  const [quiz] = await db
    .select({ id: cpdEventQuizzes.id, passingScore: cpdEventQuizzes.passingScore, isRequired: cpdEventQuizzes.isRequired })
    .from(cpdEventQuizzes)
    .where(eq(cpdEventQuizzes.cpdEventId, row.eventId))
    .limit(1);
  let quizPassed = false;
  if (quiz?.isRequired) {
    const attempts = await db
      .select({ score: cpdAttendeeQuizAttempts.score, passed: cpdAttendeeQuizAttempts.passed })
      .from(cpdAttendeeQuizAttempts)
      .where(and(eq(cpdAttendeeQuizAttempts.cpdAttendeeId, row.attendeeId), eq(cpdAttendeeQuizAttempts.cpdEventQuizId, quiz.id)));
    quizPassed = bestCpdQuizAttemptPassed(attempts, quiz.passingScore);
  }
  const ok = shouldAutoVerify({
    lifecycleStatus: row.lifecycleStatus,
    isOpen: Boolean(row.isOpen),
    eventDateAt: isoDate(row.eventDateAt),
    today: todayEat(input.now),
    requiresQuiz: Boolean(quiz?.isRequired),
    quizPassed,
    currentStatus: row.attendanceStatus,
  });
  if (!ok) return { verified: false, attendanceStatus: row.attendanceStatus };
  const now = input.now ?? new Date();
  const reason = input.trigger === "quiz_pass"
    ? "Verified automatically: required quiz passed during the open session"
    : "Verified automatically: registered through the session link while the session was open on its day";
  await db
    .update(cpdAttendees)
    .set({
      attendanceStatus: "attendance_verified",
      checkedInAt: now,
      attendanceVerifiedAt: now,
      attendanceVerifiedByUserId: null,
      attendanceReviewReason: reason,
    })
    .where(eq(cpdAttendees.id, row.attendeeId));
  await db.insert(cpdAttendanceAuditEvents).values({
    institutionalAccountId: row.institutionalAccountId,
    cpdEventId: row.eventId,
    cpdAttendeeId: row.attendeeId,
    previousStatus: row.attendanceStatus,
    nextStatus: "attendance_verified",
    reason,
    actorUserId: input.actorUserId,
  });
  await notifyNckCodeAvailable(db, { eventId: row.eventId, attendeeIds: [row.attendeeId] });
  return { verified: true, attendanceStatus: "attendance_verified" };
}
