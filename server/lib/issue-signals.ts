import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";

/**
 * Quiet record of things that went wrong for real people, so problems are found even when nobody reports them.
 * Captures server errors and the "refused / not found" answers that Sentry deliberately ignores, plus browser crashes.
 * Stores no request data: only the procedure path, a generalised message, and which accounts were affected.
 */
export type IssueKind = "server_error" | "refused" | "not_found" | "client_crash";

const RECORDED_CODES: Record<string, IssueKind> = {
  INTERNAL_SERVER_ERROR: "server_error",
  TIMEOUT: "server_error",
  FORBIDDEN: "refused",
  PRECONDITION_FAILED: "refused",
  NOT_FOUND: "not_found",
};

export function issueKindForCode(code: string | undefined): IssueKind | null {
  return code ? RECORDED_CODES[code] ?? null : null;
}

/** Collapse ids, numbers, emails and long tokens so the same problem groups together. */
export function generaliseMessage(message: string): string {
  return message
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, "<id>")
    .replace(/\b\d+(?:[.,:\-/]\d+)*\b/g, "N")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export function issueFingerprint(kind: IssueKind, label: string, code: string, message: string): string {
  return createHash("sha1").update(`${kind}|${label}|${code}|${generaliseMessage(message)}`).digest("hex");
}

type Pending = { kind: IssueKind; label: string; code: string; message: string; count: number; userIds: Set<number> };
const pending = new Map<string, Pending>();
let timer: ReturnType<typeof setTimeout> | null = null;
let windowStart = 0;
let windowCount = 0;

export function recordIssueSignal(input: { kind: IssueKind; label: string; code: string; message: string; userId?: number | null }): void {
  const now = Date.now();
  if (now - windowStart > 60_000) { windowStart = now; windowCount = 0; }
  if (++windowCount > 300) return; // a storm of errors must never become its own outage
  const label = input.label.slice(0, 200);
  const message = generaliseMessage(input.message);
  const key = issueFingerprint(input.kind, label, input.code, message);
  const entry = pending.get(key) ?? { kind: input.kind, label, code: input.code, message, count: 0, userIds: new Set<number>() };
  entry.count += 1;
  if (input.userId != null) entry.userIds.add(input.userId);
  pending.set(key, entry);
  if (!timer) timer = setTimeout(() => { timer = null; void flushIssueSignals(); }, 15_000);
}

export async function flushIssueSignals(): Promise<void> {
  if (!pending.size) return;
  const batch = Array.from(pending.entries());
  pending.clear();
  try {
    const db = await getDb();
    if (!db) return;
    for (const [fingerprint, entry] of batch) {
      await db.execute(sql`
        INSERT INTO platformIssueSignals (fingerprint, kind, label, code, message, occurrences, userIds, status)
        VALUES (${fingerprint}, ${entry.kind}, ${entry.label}, ${entry.code}, ${entry.message}, ${entry.count}, '[]', 'open')
        ON DUPLICATE KEY UPDATE
          occurrences = occurrences + VALUES(occurrences),
          lastSeenAt = CURRENT_TIMESTAMP,
          status = IF(status = 'fixed', 'open', status)
      `);
      if (entry.userIds.size) {
        const [rows] = (await db.execute(sql`SELECT userIds FROM platformIssueSignals WHERE fingerprint = ${fingerprint}`)) as unknown as [Array<{ userIds: unknown }>];
        const raw = rows?.[0]?.userIds;
        const current: number[] = Array.isArray(raw) ? (raw as number[]) : JSON.parse(String(raw ?? "[]"));
        const merged = Array.from(new Set([...current, ...Array.from(entry.userIds)])).slice(0, 50);
        await db.execute(sql`UPDATE platformIssueSignals SET userIds = ${JSON.stringify(merged)} WHERE fingerprint = ${fingerprint}`);
      }
    }
  } catch (error) {
    console.warn("[IssueSignals] could not save a batch", error instanceof Error ? error.message : error);
  }
}
