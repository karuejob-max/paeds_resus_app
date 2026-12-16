import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getDb } from "../db";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { codeReadyTeamsEnabled } from "../lib/code-ready-teams";
import { checkResusPass, myResusPass } from "../lib/resuspass";

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

export const resusPassRouter = router({
  mine: protectedProcedure.query(async ({ ctx }) => {
    if (!codeReadyTeamsEnabled(ctx.user)) throw new TRPCError({ code: "NOT_FOUND", message: "ResusPass is not open yet." });
    return myResusPass(await requireDb(), ctx.user.id);
  }),

  /** Public: the page a matron or HR officer opens from the QR code. A pass only exists once its holder has opened it. */
  check: publicProcedure.input(z.object({ code: z.string().regex(/^[a-f0-9]{32}$/) })).query(async ({ input }) => checkResusPass(await requireDb(), input.code)),
});
