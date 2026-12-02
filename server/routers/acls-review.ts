import { z } from "zod";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { createAuditLog } from "../db";
import { createPlatformFeedbackTicket } from "../lib/platform-feedback-tickets";
import { angoffSummary, cutToCorrect, ANGOFF_MIN_REVIEWERS } from "@shared/acls-angoff";
import { ACLS_DRILL_PASS_CORRECT } from "@shared/acls-role-drills";
import { ACLS_ROLE_RUN_PASS_RATIO } from "@shared/acls-role-runs";
import { buildReviewCatalogue, renderReviewPackMarkdown, type ReviewState } from "@shared/acls-review-catalogue";

const rowsOf = (r: unknown) => ((r as unknown) as any[][])[0] as any[];
async function requireDb() { const db = await getDb(); if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" }); return db; }
function assertReviewer(user: { role?: string | null; instructorApprovedAt?: unknown }) {
  if (user.role !== "admin" && !user.instructorApprovedAt) throw new TRPCError({ code: "FORBIDDEN", message: "Only administrators and approved clinical reviewers can do this" });
}
const catalogueById = () => new Map(buildReviewCatalogue().map((i) => [i.id, i]));

async function loadStates(db: any) {
  const items = buildReviewCatalogue(); const byId = new Map(items.map((i) => [i.id, i]));
  const latest = rowsOf(await db.execute(sql`SELECT r.item_id, r.content_hash, r.status, r.note, r.created_at, u.name AS reviewer FROM acls_content_reviews r JOIN (SELECT item_id, MAX(id) AS id FROM acls_content_reviews GROUP BY item_id) m ON m.id = r.id LEFT JOIN users u ON u.id = r.reviewer_id`));
  const flags = rowsOf(await db.execute(sql`SELECT item_id, COUNT(*) AS n FROM acls_content_flags WHERE status = 'open' GROUP BY item_id`));
  const states: Record<string, ReviewState> = {}; const flagCounts: Record<string, number> = {};
  for (const r of latest) { const it = byId.get(String(r.item_id)); if (!it) continue; states[it.id] = { status: r.status, note: r.note, reviewedAt: new Date(r.created_at).toISOString(), reviewerName: r.reviewer ?? null, changedSinceReview: r.content_hash !== it.hash }; }
  for (const f of flags) flagCounts[String(f.item_id)] = Number(f.n);
  return { items, states, flagCounts };
}

export const aclsReviewRouter = router({
  /** Honest, public summary: how much of the content a named clinician has approved. Shown on the hub. */
  publicStatus: protectedProcedure.query(async () => {
    const db = await requireDb(); const { items, states } = await loadStates(db);
    const approved = items.filter((i) => states[i.id]?.status === "approved" && !states[i.id]?.changedSinceReview).length;
    const reviewers = [...new Set(Object.values(states).filter((s) => s.status === "approved" && s.reviewerName).map((s) => s.reviewerName!))];
    return { total: items.length, approved, reviewers };
  }),

  /** Any signed-in learner can flag an item. Flags never block anything; they go to the clinical team. */
  flagItem: protectedProcedure.input(z.object({ itemId: z.string().min(3).max(120), message: z.string().trim().min(10).max(2000), pageUrl: z.string().max(300).optional() })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const item = catalogueById().get(input.itemId);
    if (!item) throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown item" });
    const recent = rowsOf(await db.execute(sql`SELECT COUNT(*) AS n FROM acls_content_flags WHERE user_id = ${ctx.user.id} AND created_at > (NOW() - INTERVAL 1 DAY)`));
    if (Number(recent[0]?.n ?? 0) >= 20) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "You have sent many flags today. Thank you; the team will work through them." });
    const ticket = await createPlatformFeedbackTicket({ userId: ctx.user.id, category: "safety_concern", priority: "safety", message: `[ACLS Hub] ${item.title} (${item.id})\n\n${input.message}`, contextJson: { pageUrl: input.pageUrl, surface: "acls_hub", simulationSlug: item.id } });
    const res = (await db.execute(sql`INSERT INTO acls_content_flags (item_id, user_id, message, ticket_id) VALUES (${item.id}, ${ctx.user.id}, ${input.message}, ${ticket.success ? ticket.ticketId : null})`) as unknown as any[])[0];
    return { success: true as const, flagId: Number(res.insertId), ticketId: ticket.success ? ticket.ticketId : null };
  }),

  catalogue: protectedProcedure.query(async ({ ctx }) => {
    assertReviewer(ctx.user); const db = await requireDb(); const { items, states, flagCounts } = await loadStates(db);
    return items.map((i) => ({ ...i, review: states[i.id] ?? { status: "pending" as const }, openFlags: flagCounts[i.id] ?? 0 }));
  }),

  review: protectedProcedure.input(z.object({ itemId: z.string(), decision: z.enum(["approved", "changes_requested"]), note: z.string().trim().max(2000).optional() })).mutation(async ({ ctx, input }) => {
    assertReviewer(ctx.user); const db = await requireDb();
    const item = catalogueById().get(input.itemId); if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "Unknown item" });
    if (input.decision === "changes_requested" && !input.note) throw new TRPCError({ code: "BAD_REQUEST", message: "Say what should change" });
    await db.execute(sql`INSERT INTO acls_content_reviews (item_id, content_hash, status, note, reviewer_id) VALUES (${item.id}, ${item.hash}, ${input.decision}, ${input.note ?? null}, ${ctx.user.id})`);
    await createAuditLog({ userId: ctx.user.id, action: "aclsReview.review", details: { itemId: item.id, decision: input.decision } });
    return { success: true as const };
  }),

  /** Approve many items at once (for example a whole group) once the reviewer has read them. */
  reviewMany: protectedProcedure.input(z.object({ itemIds: z.array(z.string()).min(1).max(300), note: z.string().trim().max(2000).optional() })).mutation(async ({ ctx, input }) => {
    assertReviewer(ctx.user); const db = await requireDb(); const byId = catalogueById(); let n = 0;
    for (const id of input.itemIds) { const item = byId.get(id); if (!item) continue; await db.execute(sql`INSERT INTO acls_content_reviews (item_id, content_hash, status, note, reviewer_id) VALUES (${item.id}, ${item.hash}, 'approved', ${input.note ?? null}, ${ctx.user.id})`); n++; }
    await createAuditLog({ userId: ctx.user.id, action: "aclsReview.reviewMany", details: { count: n } });
    return { success: true as const, approved: n };
  }),

  listFlags: protectedProcedure.input(z.object({ itemId: z.string().optional(), status: z.enum(["open", "resolved", "dismissed"]).default("open") })).query(async ({ ctx, input }) => {
    assertReviewer(ctx.user); const db = await requireDb();
    const rows = rowsOf(input.itemId
      ? await db.execute(sql`SELECT f.id, f.item_id, f.message, f.status, f.created_at, f.resolution_note, u.name FROM acls_content_flags f LEFT JOIN users u ON u.id = f.user_id WHERE f.status = ${input.status} AND f.item_id = ${input.itemId} ORDER BY f.id DESC LIMIT 200`)
      : await db.execute(sql`SELECT f.id, f.item_id, f.message, f.status, f.created_at, f.resolution_note, u.name FROM acls_content_flags f LEFT JOIN users u ON u.id = f.user_id WHERE f.status = ${input.status} ORDER BY f.id DESC LIMIT 200`));
    const byId = catalogueById();
    return rows.map((r) => ({ id: Number(r.id), itemId: String(r.item_id), itemTitle: byId.get(String(r.item_id))?.title ?? String(r.item_id), message: String(r.message), status: String(r.status), createdAt: new Date(r.created_at).toISOString(), by: r.name ?? "Learner", resolutionNote: r.resolution_note ?? null }));
  }),

  resolveFlag: protectedProcedure.input(z.object({ flagId: z.number().int(), resolution: z.enum(["resolved", "dismissed"]), note: z.string().trim().min(3).max(2000) })).mutation(async ({ ctx, input }) => {
    assertReviewer(ctx.user); const db = await requireDb();
    await db.execute(sql`UPDATE acls_content_flags SET status = ${input.resolution}, resolution_note = ${input.note}, resolved_by = ${ctx.user.id}, resolved_at = NOW() WHERE id = ${input.flagId} AND status = 'open'`);
    await createAuditLog({ userId: ctx.user.id, action: "aclsReview.resolveFlag", details: { flagId: input.flagId, resolution: input.resolution } });
    return { success: true as const };
  }),

  /** Record this reviewer's Angoff rating: the chance (0-100) that a just-competent provider answers the item correctly. */
  angoffRate: protectedProcedure.input(z.object({ itemId: z.string(), p: z.number().int().min(0).max(100) })).mutation(async ({ ctx, input }) => {
    assertReviewer(ctx.user); const db = await requireDb();
    const item = catalogueById().get(input.itemId);
    if (!item || (item.kind !== "drill" && item.kind !== "role_call")) throw new TRPCError({ code: "BAD_REQUEST", message: "Only quiz questions can be rated" });
    await db.execute(sql`INSERT INTO acls_angoff_ratings (item_id, reviewer_id, p) VALUES (${item.id}, ${ctx.user.id}, ${input.p}) ON DUPLICATE KEY UPDATE p = ${input.p}`);
    return { success: true as const };
  }),

  /** Suggested pass marks from the ratings so far, next to the marks in use today. */
  angoffOverview: protectedProcedure.query(async ({ ctx }) => {
    assertReviewer(ctx.user); const db = await requireDb();
    const rows = rowsOf(await db.execute(sql`SELECT item_id, reviewer_id, p FROM acls_angoff_ratings`));
    const all = rows.map((r) => ({ itemId: String(r.item_id), reviewerId: Number(r.reviewer_id), p: Number(r.p) }));
    const items = buildReviewCatalogue();
    const total = (k: string) => items.filter((i) => i.kind === k).length;
    const drill = angoffSummary(all, (id) => id.startsWith("drill:"));
    const call = angoffSummary(all, (id) => id.startsWith("role-call:"));
    return {
      mine: Object.fromEntries(all.filter((r) => r.reviewerId === ctx.user.id).map((r) => [r.itemId, r.p])),
      minReviewers: ANGOFF_MIN_REVIEWERS,
      drill: { ...drill, totalItems: total("drill"), currentCorrect: ACLS_DRILL_PASS_CORRECT, currentOf: 6, suggestedCorrect: drill.cutPercent === null ? null : cutToCorrect(drill.cutPercent, 6) },
      roleRun: { ...call, totalItems: total("role_call"), currentPercent: Math.round(ACLS_ROLE_RUN_PASS_RATIO * 100) },
    };
  }),

  exportPack: protectedProcedure.query(async ({ ctx }) => {
    assertReviewer(ctx.user); const db = await requireDb(); const { items, states, flagCounts } = await loadStates(db);
    return { markdown: renderReviewPackMarkdown(items, states, flagCounts), count: items.length };
  }),
});
