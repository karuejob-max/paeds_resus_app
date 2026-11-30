import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { computeInstitutionBrief, computeMyBrief } from "../lib/readiness-brief-data";

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
  return db;
}

export const readinessBriefRouter = router({
  /** The signed-in person's own plain-language readiness brief. */
  myBrief: protectedProcedure.query(async ({ ctx }) => computeMyBrief(await requireDb(), ctx.user)),

  /**
   * Institution (or one department) readiness brief. A department head/ERCo/deputy sees only their own departments;
   * institution ERCo, chair, coordinator and platform admins see everything and can pick a department.
   */
  institutionBrief: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), departmentId: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => computeInstitutionBrief(await requireDb(), ctx.user, input)),
});
