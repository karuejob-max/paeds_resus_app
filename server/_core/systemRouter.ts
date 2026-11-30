import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { notifyOwner } from "./notification";
import { adminProcedure, publicProcedure, router } from "./trpc";

export const systemRouter = router({
  health: publicProcedure
    .input(
      z.object({
        timestamp: z.number().min(0, "timestamp cannot be negative"),
      })
    )
    .query(() => ({
      ok: true,
    })),

  notifyOwner: adminProcedure
    .input(
      z.object({
        title: z.string().min(1, "title is required"),
        content: z.string().min(1, "content is required"),
      })
    )
    .mutation(async ({ input }) => {
      const delivered = await notifyOwner(input);
      return {
        success: delivered,
      } as const;
    }),

  /** Admin-only: raises one clearly labelled server error so we can confirm events reach Sentry. Carries no user data. */
  sentryTest: adminProcedure.mutation(() => {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Sentry test event (admin-triggered, safe to ignore)", cause: new Error("Sentry test event (admin-triggered, safe to ignore)") });
  }),
});
