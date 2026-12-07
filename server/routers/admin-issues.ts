import { desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { adminProcedure, publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { flushIssueSignals, recordIssueSignal } from "../lib/issue-signals";

let clientWindowStart = 0;
let clientWindowCount = 0;

export const adminIssuesRouter = router({
  /** Browser crashes reported by the app itself. Capped so it cannot be abused. */
  reportClientCrash: publicProcedure
    .input(z.object({ message: z.string().max(400), route: z.string().max(120) }))
    .mutation(({ ctx, input }) => {
      const now = Date.now();
      if (now - clientWindowStart > 60_000) { clientWindowStart = now; clientWindowCount = 0; }
      if (++clientWindowCount > 60) return { ok: false as const };
      const route = input.route.split("?")[0].replace(/\/\d+/g, "/:id");
      recordIssueSignal({ kind: "client_crash", label: route, code: "CLIENT", message: input.message, userId: ctx.user?.id ?? null });
      return { ok: true as const };
    }),

  list: adminProcedure
    .input(z.object({ days: z.number().int().min(1).max(90).default(14), status: z.enum(["open", "ignored", "fixed", "all"]).default("open") }))
    .query(async ({ input }) => {
      await flushIssueSignals();
      const db = await getDb();
      if (!db) return [];
      const { platformIssueSignals } = await import("../../drizzle/schema");
      const since = new Date(Date.now() - input.days * 86_400_000);
      const rows = await db.select().from(platformIssueSignals)
        .where(input.status === "all" ? gte(platformIssueSignals.lastSeenAt, since) : sql`${platformIssueSignals.lastSeenAt} >= ${since} AND ${platformIssueSignals.status} = ${input.status}`)
        .orderBy(desc(platformIssueSignals.lastSeenAt)).limit(200);
      return rows
        .map(row => {
          const ids = Array.isArray(row.userIds) ? (row.userIds as number[]) : [];
          return { id: row.id, kind: row.kind, label: row.label, code: row.code, message: row.message, occurrences: row.occurrences, people: ids.length, status: row.status, note: row.note, firstSeenAt: row.firstSeenAt, lastSeenAt: row.lastSeenAt };
        })
        .sort((a, b) => b.people - a.people || b.occurrences - a.occurrences);
    }),

  setStatus: adminProcedure
    .input(z.object({ id: z.number().int().positive(), status: z.enum(["open", "ignored", "fixed"]), note: z.string().trim().max(500).optional() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) return { success: false as const };
      const { platformIssueSignals } = await import("../../drizzle/schema");
      await db.update(platformIssueSignals).set({ status: input.status, note: input.note ?? null }).where(eq(platformIssueSignals.id, input.id));
      return { success: true as const };
    }),
});
