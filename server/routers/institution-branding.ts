import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { institutionBranding, institutionalStaffMembers } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { activeStaffCondition } from "../lib/institution-active-member";
import { assertInstitutionAccess, isInstitutionAdmin } from "../lib/institution-access";
import { loadInstitutionBrand } from "../lib/institution-branding-data";
import { checkAccent, decodeLogoDataUrl, encodeLogoDataUrl, inspectLogoPng, stripPngMetadata } from "../../shared/institution-branding";

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

export const institutionBrandingRouter = router({
  /** Anyone working in the institution may see its name, logo and colour. */
  get: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const allowed = ctx.user.role === "admin" || await isInstitutionAdmin(db, ctx.user.id, input.institutionId)
        || (await db.select({ id: institutionalStaffMembers.id }).from(institutionalStaffMembers)
          .where(and(eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), eq(institutionalStaffMembers.userId, ctx.user.id), activeStaffCondition())).limit(1)).length > 0;
      if (!allowed) throw new TRPCError({ code: "FORBIDDEN", message: "You are not part of this institution." });
      const brand = await loadInstitutionBrand(db, input.institutionId);
      return { name: brand.name, accent: brand.accent, verified: brand.verified, logoDataUrl: brand.logoDataUrl, logoWaitingForVerification: brand.logoWaitingForVerification };
    }),

  /** Institution administrators only. Pass null to remove the logo or go back to the default colour. */
  set: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), logoDataUrl: z.string().max(400_000).nullable().optional(), accentColor: z.string().max(7).nullable().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertInstitutionAccess(db, ctx.user, input.institutionId);
      const values: { logoDataUrl?: string | null; accentColor?: string | null } = {};
      if (input.logoDataUrl !== undefined) {
        if (input.logoDataUrl === null) values.logoDataUrl = null;
        else {
          const bytes = decodeLogoDataUrl(input.logoDataUrl);
          if (!bytes) throw new TRPCError({ code: "BAD_REQUEST", message: "The logo must be a PNG picture." });
          const clean = stripPngMetadata(bytes);
          if (!clean) throw new TRPCError({ code: "BAD_REQUEST", message: "The logo file is not a valid PNG." });
          const check = inspectLogoPng(clean);
          if (!check.ok) throw new TRPCError({ code: "BAD_REQUEST", message: check.message });
          values.logoDataUrl = encodeLogoDataUrl(clean);
        }
      }
      if (input.accentColor !== undefined) {
        if (input.accentColor === null) values.accentColor = null;
        else {
          const check = checkAccent(input.accentColor);
          if (!check.ok) throw new TRPCError({ code: "BAD_REQUEST", message: check.message });
          values.accentColor = check.hex;
        }
      }
      if (Object.keys(values).length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Nothing to save." });
      await db.insert(institutionBranding).values({ institutionId: input.institutionId, updatedByUserId: ctx.user.id, ...values })
        .onDuplicateKeyUpdate({ set: { ...values, updatedByUserId: ctx.user.id } });
      const brand = await loadInstitutionBrand(db, input.institutionId);
      return { accent: brand.accent, verified: brand.verified, logoDataUrl: brand.logoDataUrl, logoWaitingForVerification: brand.logoWaitingForVerification };
    }),
});
