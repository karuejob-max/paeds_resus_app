import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { institutionalStaffMembers, userNameConfirmations, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { isMissingTableError } from "../lib/is-missing-db-table";
import { checkFullName } from "../../shared/person-name";

/**
 * Everyone confirms the spelling of their full name once. The confirmed name becomes the account name and also the
 * name on any institution staff record linked to the account, so rotas, certificates and licence checks agree.
 */
export const personNameRouter = router({
  status: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { confirmed: true, name: ctx.user.name ?? "", onlyTwoNames: false };
    try {
      const [row] = await db.select({ userId: userNameConfirmations.userId, onlyTwoNames: userNameConfirmations.onlyTwoNames }).from(userNameConfirmations).where(eq(userNameConfirmations.userId, ctx.user.id)).limit(1);
      return { confirmed: Boolean(row), name: ctx.user.name ?? "", onlyTwoNames: Boolean(row?.onlyTwoNames) };
    } catch (error) {
      // If the table is not there yet, never lock anybody out.
      if (isMissingTableError(error)) return { confirmed: true, name: ctx.user.name ?? "", onlyTwoNames: false };
      throw error;
    }
  }),

  confirm: protectedProcedure
    .input(z.object({ name: z.string().max(300), onlyTwoNames: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const check = checkFullName(input.name, { onlyTwoNames: input.onlyTwoNames });
      if (!check.ok) throw new TRPCError({ code: "BAD_REQUEST", message: check.message });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "We could not save that just now. Please try again." });
      await db.update(users).set({ name: check.name }).where(eq(users.id, ctx.user.id));
      await db.update(institutionalStaffMembers).set({ staffName: check.name }).where(and(eq(institutionalStaffMembers.userId, ctx.user.id), isNull(institutionalStaffMembers.removedAt)));
      try {
        await db.insert(userNameConfirmations).values({ userId: ctx.user.id, confirmedName: check.name, onlyTwoNames: input.onlyTwoNames })
          .onDuplicateKeyUpdate({ set: { confirmedName: check.name, onlyTwoNames: input.onlyTwoNames, confirmedAt: new Date() } });
      } catch (error) {
        if (isMissingTableError(error)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This is being set up. Please try again in a few minutes." });
        throw error;
      }
      return { success: true as const, name: check.name };
    }),
});
