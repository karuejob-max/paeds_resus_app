import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { cpdAttendeeQuizAttempts, cpdEventQuizQuestions, cpdEventQuizzes, cpdEvents } from "../../drizzle/schema";
import { parseLearningObjectives } from "../../shared/cpd-nck-form";

/**
 * Attendance check for NCK-coded sessions (owner decision 2026-12-11).
 *
 * Automatic attendance (cpd-auto-attendance.ts) verifies anyone who opens the session
 * link on the day. To make that hold for NCK points, every session with NCK details
 * gets a short quiz that someone in the room answers in seconds and someone who wasn't
 * there has to guess: who presented, and which of these was today's learning objective.
 * It is built from the session record, so nobody has to write it. A coordinator who
 * writes their own quiz replaces it. Two attempts are allowed; after that a coordinator
 * verifies by hand.
 */
export const ATTENDANCE_CHECK_PREFIX = "Attendance check:";
export const ATTENDANCE_CHECK_MAX_ATTEMPTS = 2;

export type GeneratedQuestion = { question: string; options: string[]; correctAnswer: string };

function shuffle<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let s = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function distinctOthers(values: string[], exclude: string[], max: number): string[] {
  const seen = new Set(exclude.map(v => v.trim().toLowerCase()));
  const out: string[] = [];
  for (const value of values) {
    const v = value.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

/** Pure: build the questions from this session and other sessions' presenters/objectives. */
export function buildAttendanceQuestions(input: {
  seed: number;
  presenterName: string | null;
  objectives: string[];
  otherPresenters: string[];
  otherObjectives: string[];
}): GeneratedQuestion[] {
  const questions: GeneratedQuestion[] = [];
  const presenter = input.presenterName?.trim();
  if (presenter) {
    const wrong = distinctOthers(input.otherPresenters, [presenter], 3);
    if (wrong.length >= 2) {
      questions.push({
        question: `${ATTENDANCE_CHECK_PREFIX} who presented this session?`,
        options: shuffle([presenter, ...wrong], input.seed),
        correctAnswer: presenter,
      });
    }
  }
  const own = input.objectives.map(o => o.trim()).filter(Boolean);
  for (const [index, objective] of own.slice(0, 2).entries()) {
    const wrong = distinctOthers(input.otherObjectives, own, 3);
    if (wrong.length < 2) break;
    const rotated = [...wrong.slice(index), ...wrong.slice(0, index)];
    questions.push({
      question: `${ATTENDANCE_CHECK_PREFIX} which of these was a learning objective of this session?`,
      options: shuffle([objective, ...rotated], input.seed + index + 1),
      correctAnswer: objective,
    });
  }
  return questions;
}

/** Create the attendance check for a session unless it already has a quiz. Never throws. */
export async function ensureAttendanceQuiz(db: any, eventId: number): Promise<{ created: boolean; questions: number }> {
  try {
    const [existing] = await db.select({ id: cpdEventQuizzes.id }).from(cpdEventQuizzes).where(eq(cpdEventQuizzes.cpdEventId, eventId)).limit(1);
    if (existing) return { created: false, questions: 0 };
    const [event] = await db
      .select({
        id: cpdEvents.id,
        institutionalAccountId: cpdEvents.institutionalAccountId,
        presenterName: cpdEvents.presenterName,
        learningObjectives: cpdEvents.learningObjectives,
      })
      .from(cpdEvents)
      .where(eq(cpdEvents.id, eventId))
      .limit(1);
    if (!event) return { created: false, questions: 0 };
    const others: Array<{ presenterName: string | null; learningObjectives: string | null }> = await db
      .select({ presenterName: cpdEvents.presenterName, learningObjectives: cpdEvents.learningObjectives })
      .from(cpdEvents)
      .where(and(eq(cpdEvents.institutionalAccountId, event.institutionalAccountId), ne(cpdEvents.id, eventId), isNotNull(cpdEvents.presenterName)))
      .orderBy(desc(cpdEvents.id))
      .limit(40);
    const questions = buildAttendanceQuestions({
      seed: eventId,
      presenterName: event.presenterName,
      objectives: parseLearningObjectives(event.learningObjectives),
      otherPresenters: others.map(o => o.presenterName ?? ""),
      otherObjectives: others.flatMap(o => parseLearningObjectives(o.learningObjectives)),
    });
    if (questions.length === 0) return { created: false, questions: 0 };
    const [result] = await db.insert(cpdEventQuizzes).values({ cpdEventId: eventId, passingScore: 100, isRequired: true });
    const quizId = Number(result.insertId);
    await db.insert(cpdEventQuizQuestions).values(questions.map((q, order) => ({
      cpdEventQuizId: quizId,
      question: q.question,
      questionType: "multiple_choice" as const,
      options: JSON.stringify(q.options),
      correctAnswer: q.correctAnswer,
      order,
    })));
    return { created: true, questions: questions.length };
  } catch (error) {
    console.error("[cpd-attendance-quiz] could not create attendance check", error);
    return { created: false, questions: 0 };
  }
}

/** Has this attendee used up the attempts on an attendance check? */
export async function attendanceCheckAttemptsExhausted(db: any, input: { attendeeId: number; quizId: number }): Promise<boolean> {
  const questions: Array<{ question: string }> = await db
    .select({ question: cpdEventQuizQuestions.question })
    .from(cpdEventQuizQuestions)
    .where(eq(cpdEventQuizQuestions.cpdEventQuizId, input.quizId));
  if (!questions.some(q => q.question.startsWith(ATTENDANCE_CHECK_PREFIX))) return false;
  const attempts: Array<{ id: number }> = await db
    .select({ id: cpdAttendeeQuizAttempts.id })
    .from(cpdAttendeeQuizAttempts)
    .where(and(eq(cpdAttendeeQuizAttempts.cpdAttendeeId, input.attendeeId), eq(cpdAttendeeQuizAttempts.cpdEventQuizId, input.quizId)));
  return attempts.length >= ATTENDANCE_CHECK_MAX_ATTEMPTS;
}
