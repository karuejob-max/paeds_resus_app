import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, isNotNull, like, or, sql } from "drizzle-orm";
import { router, adminProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { users } from "../../drizzle/schema";

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

const person = {
  id: users.id,
  name: users.name,
  email: users.email,
  phone: users.phone,
  role: users.role,
  createdAt: users.createdAt,
};

/** Platform admins and instructors in one place. Every call is recorded by adminProcedure's audit log. */
export const adminTeamRouter = router({
  list: adminProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const admins = await db.select(person).from(users).where(eq(users.role, "admin")).orderBy(users.name);
    const instructors = await db
      .select({
        ...person,
        instructorApprovedAt: users.instructorApprovedAt,
        instructorCertifiedAt: users.instructorCertifiedAt,
        instructorNumber: users.instructorNumber,
        instructorTier: users.instructorTier,
      })
      .from(users)
      .where(or(isNotNull(users.instructorApprovedAt), isNotNull(users.instructorCertifiedAt), isNotNull(users.instructorTier)))
      .orderBy(desc(users.instructorApprovedAt))
      .limit(500);
    return { currentUserId: ctx.user.id, admins, instructors };
  }),

  searchUsers: adminProcedure
    .input(z.object({ query: z.string().trim().min(2).max(100) }))
    .query(async ({ input }) => {
      const db = await requireDb();
      const pattern = `%${input.query.replace(/[%_]/g, "")}%`;
      return db
        .select({ ...person, instructorApprovedAt: users.instructorApprovedAt, instructorCertifiedAt: users.instructorCertifiedAt, instructorNumber: users.instructorNumber })
        .from(users)
        .where(or(like(users.email, pattern), like(users.name, pattern), like(users.phone, pattern)))
        .limit(10);
    }),

  setAdmin: adminProcedure
    .input(z.object({ userId: z.number().int().positive(), isAdmin: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      if (!input.isAdmin) {
        if (input.userId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot remove your own admin access. Ask another admin to do it." });
        const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(users).where(eq(users.role, "admin"));
        if (Number(count) <= 1) throw new TRPCError({ code: "BAD_REQUEST", message: "There must always be at least one platform admin." });
      }
      const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "User not found." });
      await db.update(users).set({ role: input.isAdmin ? "admin" : "user", updatedAt: new Date() }).where(eq(users.id, input.userId));
      return { success: true as const };
    }),

  setInstructorTier: adminProcedure
    .input(z.object({ userId: z.number().int().positive(), tier: z.enum(["provisional", "qualified", "lead_instructor"]).nullable() }))
    .mutation(async ({ input }) => {
      const db = await requireDb();
      const [target] = await db.select({ approved: users.instructorApprovedAt }).from(users).where(and(eq(users.id, input.userId))).limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "User not found." });
      if (input.tier && !target.approved) throw new TRPCError({ code: "BAD_REQUEST", message: "Approve the instructor first, then set a tier." });
      await db.update(users).set({ instructorTier: input.tier, updatedAt: new Date() }).where(eq(users.id, input.userId));
      return { success: true as const };
    }),
});
