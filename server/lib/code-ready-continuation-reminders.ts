import { and, eq, inArray, like } from "drizzle-orm";
import { codeReadyEnrollments, inAppNotifications, users } from "../../drizzle/schema";
import { CODE_READY_TOTAL_KES, nextStep } from "@shared/code-ready-pricing";
import { movedPayment } from "@shared/code-ready-move";
import { sendEmail } from "../email";
import { getDb } from "../db";

const TYPE = "code_ready_continuation_reminder";
const MAX_PER_RUN = 150;

type ReminderKind = "payday" | "missed" | "final";
export type CodeReadyContinuationLearner = {
  userId: number;
  name: string;
  email: string | null;
  paidKes: number;
  balanceKes: number;
  nextKes: number;
  nextTitle: string;
  source: "direct" | "nerp" | "ierp" | "admin";
  moved: boolean;
};

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there";
}

function monthKey(now: Date): string {
  const eat = new Date(now.getTime() + 3 * 3_600_000);
  return `${eat.getUTCFullYear()}-${String(eat.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function continuationReminderKind(now = new Date()): ReminderKind | null {
  const eat = new Date(now.getTime() + 3 * 3_600_000);
  const day = eat.getUTCDate();
  if (day === 24) return "payday";
  if (day === 1) return "missed";
  if (day === 8) return "final";
  return null;
}

function stateFor(row: any): Pick<CodeReadyContinuationLearner, "balanceKes" | "nextKes" | "nextTitle"> | null {
  const paidKes = Math.max(0, Number(row.paidKes ?? 0));
  if (row.movedAt) {
    const moved = movedPayment({
      paidKes,
      keepsAclsCard: row.keepsAclsCard ?? true,
      openedStage: Number(row.openedStage ?? 0),
    });
    if (!moved) return null;
    return { balanceKes: moved.balanceKes, nextKes: moved.suggestedKes, nextTitle: moved.wording };
  }
  const next = nextStep(paidKes);
  if (!next) return null;
  return { balanceKes: CODE_READY_TOTAL_KES - paidKes, nextKes: next.amountKes, nextTitle: next.title };
}

export function buildContinuationReminderEmail(
  learner: CodeReadyContinuationLearner,
  kind: ReminderKind,
  baseUrl: string,
) {
  const first = firstName(learner.name);
  const link = `${baseUrl.replace(/\/$/, "")}/code-ready/home`;
  const opening = kind === "payday"
    ? "Your Code Ready progress is saved. If this is a good payment week, your next step is ready when you are."
    : kind === "missed"
      ? "We did not see your next Code Ready payment last month. That is okay—your progress is safe and you can continue when ready."
      : "A gentle check-in from Paeds Resus: your Code Ready journey is waiting for its next step. If payment is difficult this month, reply and tell us how we can help.";
  const subject = kind === "payday" ? "Your next Code Ready step is ready" : "Continue your Code Ready journey when ready";
  const text = `Hello ${first},\n\n${opening}\n\nNext step: ${learner.nextTitle}\nSuggested payment: KES ${learner.nextKes.toLocaleString("en-KE")}\nRemaining balance: KES ${learner.balanceKes.toLocaleString("en-KE")}\n\nOpen Code Ready: ${link}\n\nIf you need help, reply to this email and a real person will help you.\n\nPaeds Resus`;
  const html = `<p>Hello ${first},</p><p>${opening}</p><p><strong>Next step:</strong> ${learner.nextTitle}<br><strong>Suggested payment:</strong> KES ${learner.nextKes.toLocaleString("en-KE")}<br><strong>Remaining balance:</strong> KES ${learner.balanceKes.toLocaleString("en-KE")}</p><p><a href="${link}">Open Code Ready</a></p><p>If you need help, reply to this email and a real person will help you.</p><p>Paeds Resus</p>`;
  return { subject, text, html, link };
}

export async function listCodeReadyContinuationLearners(db: any): Promise<CodeReadyContinuationLearner[]> {
  const rows = await db.select({
    userId: codeReadyEnrollments.userId,
    paidKes: codeReadyEnrollments.paidKes,
    source: codeReadyEnrollments.source,
    movedAt: codeReadyEnrollments.movedAt,
    keepsAclsCard: codeReadyEnrollments.keepsAclsCard,
    openedStage: codeReadyEnrollments.openedStage,
    name: users.name,
    email: users.email,
  }).from(codeReadyEnrollments).innerJoin(users, eq(users.id, codeReadyEnrollments.userId));
  return rows.flatMap((row: any) => {
    const state = stateFor(row);
    if (!state) return [];
    return [{
      userId: Number(row.userId),
      name: String(row.name ?? ""),
      email: row.email ? String(row.email) : null,
      paidKes: Number(row.paidKes ?? 0),
      ...state,
      source: row.source,
      moved: !!row.movedAt,
    }];
  });
}

export async function runCodeReadyContinuationReminders(opts: { kind?: ReminderKind; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const kind = opts.kind ?? continuationReminderKind(now);
  const result = { kind, eligible: 0, sent: 0, failed: 0, skipped: 0 };
  if (!kind || process.env.CODE_READY_CONTINUATION_REMINDERS_ENABLED !== "1") return result;
  const db = await getDb();
  if (!db) return result;
  const learners = await listCodeReadyContinuationLearners(db);
  result.eligible = learners.length;
  const marker = `${TYPE}:${kind}:${monthKey(now)}`;
  const already = learners.length
    ? await db.select({ userId: inAppNotifications.userId }).from(inAppNotifications)
      .where(and(inArray(inAppNotifications.userId, learners.map((l) => l.userId)), like(inAppNotifications.type, `${marker}:%`)))
    : [];
  const done = new Set(already.map((row: any) => Number(row.userId)));
  const baseUrl = process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com";
  for (const learner of learners) {
    if (result.sent + result.failed >= MAX_PER_RUN) break;
    if (done.has(learner.userId) || !learner.email?.trim()) { result.skipped++; continue; }
    const message = buildContinuationReminderEmail(learner, kind, baseUrl);
    const sent = await sendEmail({ to: learner.email.trim(), subject: message.subject, htmlBody: message.html, textBody: message.text });
    if (!sent.success) { result.failed++; continue; }
    result.sent++;
    try {
      await db.insert(inAppNotifications).values({
        userId: learner.userId,
        type: `${marker}:${learner.userId}`,
        domain: "learning",
        severity: "important",
        requiresAction: true,
        title: "Your next Code Ready step",
        body: `Next: ${learner.nextTitle}. Suggested payment: KES ${learner.nextKes.toLocaleString("en-KE")}.`,
        actionUrl: "/code-ready/home",
        dedupeKey: `${marker}:${learner.userId}`,
        read: false,
      });
    } catch {
      // Email delivery remains successful; the next run's marker is best-effort compatible with existing infrastructure.
    }
  }
  return result;
}

export { TYPE as CODE_READY_CONTINUATION_REMINDER_TYPE };
