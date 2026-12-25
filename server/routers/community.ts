import { and, asc, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  adminProcedure,
  protectedProcedure,
  publicProcedure,
  router,
} from "../_core/trpc";
import { getDb } from "../db";
import { trackEvent } from "../services/analytics.service";
import { normalizeEmailForAuth } from "@shared/normalize-email";
import { normalizeUserPhone } from "@shared/user-phone";
import {
  codeReadyEnrollments,
  codeReadyPaymentEntries,
  enrollments,
  payments,
  codeReadyCommunityProgrammes as programmes,
  codeReadyCommunitySessions as sessions,
  codeReadyCommunityMeetHistory as meetHistory,
  codeReadyCommunityRegistrations as registrations,
  codeReadyCommunityAttendance as attendance,
  codeReadyCommunityAttendanceHistory as attendanceHistory,
  codeReadyCommunityAccountClaims as claims,
} from "../../drizzle/schema";

const guestHits = new Map<string, number[]>();
function limitGuest(ip: string) {
  const now = Date.now();
  const rows = (guestHits.get(ip) ?? []).filter(x => now - x < 60_000);
  if (rows.length >= 10)
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many registration attempts. Please try again shortly.",
    });
  rows.push(now);
  guestHits.set(ip, rows);
}
function dbOrThrow(db: Awaited<ReturnType<typeof getDb>>) {
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database unavailable",
    });
  return db;
}
function contact(input: { email?: string; phone?: string }) {
  const email = input.email ? normalizeEmailForAuth(input.email) : null;
  const phone = input.phone
    ? normalizeUserPhone({ mode: "intl", value: input.phone })
    : null;
  if (!email && !phone)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Provide an email or phone number.",
    });
  return { email, phone };
}
function ip(ctx: any) {
  return String(
    ctx.req?.headers?.["cf-connecting-ip"] ??
      ctx.req?.headers?.["x-forwarded-for"]?.split(",")[0] ??
      ctx.req?.socket?.remoteAddress ??
      "unknown"
  );
}
function csv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  return [
    keys.join(","),
    ...rows.map(r => keys.map(k => esc(r[k])).join(",")),
  ].join("\n");
}

const programmeInput = z.object({
  slug: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(255),
  description: z.string().max(5000).optional(),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  recurrenceFrequency: z.enum(["none", "weekly", "monthly"]).default("none"),
  recurrenceInterval: z.number().int().min(1).max(52).default(1),
  recurrenceWeekday: z.number().int().min(0).max(6).nullable().optional(),
  recurrenceDayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  startsOn: z.string().date().nullable().optional(),
  endsOn: z.string().date().nullable().optional(),
});
const sessionInput = z.object({
  programmeId: z.number().int().positive(),
  occurrenceKey: z.string().trim().min(1).max(80),
  topic: z.string().trim().max(255).optional(),
  description: z.string().max(5000).optional(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional(),
  status: z.enum(["scheduled", "cancelled", "completed"]).optional(),
  capacity: z.number().int().positive().max(10000).nullable().optional(),
  facilitatorUserId: z.number().int().positive().nullable().optional(),
});

export const communityRouter = router({
  listProgrammes: publicProcedure.query(async () => {
    const db = dbOrThrow(await getDb());
    return db
      .select()
      .from(programmes)
      .where(eq(programmes.status, "published"))
      .orderBy(asc(programmes.startsOn));
  }),
  listSessions: publicProcedure
    .input(
      z
        .object({
          programmeId: z.number().int().positive().optional(),
          from: z.coerce.date().optional(),
        })
        .optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      const where = [eq(sessions.status, "scheduled")];
      if (input?.programmeId)
        where.push(eq(sessions.programmeId, input.programmeId));
      if (input?.from) where.push(gte(sessions.startsAt, input.from));
      return db
        .select({
          session: sessions,
          programmeName: programmes.name,
          programmeSlug: programmes.slug,
        })
        .from(sessions)
        .innerJoin(programmes, eq(programmes.id, sessions.programmeId))
        .where(and(...where, eq(programmes.status, "published")))
        .orderBy(asc(sessions.startsAt));
    }),
  registerGuest: publicProcedure
    .input(
      z.object({
        sessionId: z.number().int().positive(),
        fullName: z.string().trim().min(2).max(255),
        email: z.string().trim().email().optional(),
        phone: z.string().trim().max(32).optional(),
        professionalCategory: z.string().trim().min(2).max(120),
        county: z.string().trim().min(2).max(120),
        institution: z.string().trim().max(255).optional(),
        promotionalConsent: z.boolean().default(false),
        campaignSource: z.string().max(120).optional(),
        campaignMedium: z.string().max(120).optional(),
        campaignName: z.string().max(160).optional(),
        campaignTerm: z.string().max(160).optional(),
        campaignContent: z.string().max(160).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      limitGuest(ip(ctx));
      const db = dbOrThrow(await getDb());
      const c = contact(input);
      const [session] = await db
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.id, input.sessionId),
            eq(sessions.status, "scheduled")
          )
        )
        .limit(1);
      if (!session)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Session not found or no longer open.",
        });
      if (session.capacity) {
        const [{ count }] = await db
          .select({ count: sql<number>`count(*)` })
          .from(registrations)
          .where(
            and(
              eq(registrations.sessionId, input.sessionId),
              eq(registrations.status, "registered")
            )
          );
        if (Number(count) >= session.capacity)
          throw new TRPCError({
            code: "CONFLICT",
            message: "This session is full.",
          });
      }
      const existing = await db
        .select({ id: registrations.id })
        .from(registrations)
        .where(
          and(
            eq(registrations.sessionId, input.sessionId),
            eq(registrations.status, "registered"),
            or(
              ...([
                c.email
                  ? eq(registrations.normalizedEmail, c.email)
                  : undefined,
                c.phone
                  ? eq(registrations.normalizedPhone, c.phone)
                  : undefined,
              ].filter(Boolean) as any[])
            )
          )
        )
        .limit(1);
      if (existing[0])
        return { registrationId: existing[0].id, duplicate: true };
      const [row] = await db
        .insert(registrations)
        .values({
          sessionId: input.sessionId,
          fullName: input.fullName,
          email: input.email ?? null,
          phone: input.phone ?? null,
          professionalCategory: input.professionalCategory,
          county: input.county,
          institution: input.institution ?? null,
          promotionalConsent: input.promotionalConsent ? 1 : 0,
          normalizedEmail: c.email,
          normalizedPhone: c.phone,
          campaignSource: input.campaignSource,
          campaignMedium: input.campaignMedium,
          campaignName: input.campaignName,
          campaignTerm: input.campaignTerm,
          campaignContent: input.campaignContent,
        })
        .$returningId();
      await db.insert(attendance).values({ registrationId: row.id });
      await trackEvent({
        eventType: "community",
        eventName: "code_ready_community_guest_registration",
        eventData: {
          sessionId: input.sessionId,
          campaignSource: input.campaignSource ?? null,
        },
        sessionId: `community:${row.id}`,
      }).catch(() => {});
      return { registrationId: row.id, duplicate: false };
    }),
  claimRegistration: protectedProcedure
    .input(
      z.object({
        registrationId: z.number().int().positive(),
        evidenceType: z.enum(["email", "phone"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [r] = await db
        .select()
        .from(registrations)
        .where(eq(registrations.id, input.registrationId))
        .limit(1);
      if (!r || r.status !== "registered")
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Registration not found.",
        });
      const value =
        input.evidenceType === "email"
          ? normalizeEmailForAuth(ctx.user.email ?? "")
          : normalizeUserPhone({ mode: "intl", value: ctx.user.phone ?? "" });
      const expected =
        input.evidenceType === "email" ? r.normalizedEmail : r.normalizedPhone;
      if (!value || !expected || value !== expected)
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "The signed-in account does not match the registration contact.",
        });
      const result = await db
        .update(registrations)
        .set({ userId: ctx.user.id, claimedAt: new Date() })
        .where(and(eq(registrations.id, r.id), isNull(registrations.userId)));
      if (Number((result as any).affectedRows ?? 1) === 0)
        throw new TRPCError({
          code: "CONFLICT",
          message: "Registration has already been claimed.",
        });
      await db.insert(claims).values({
        registrationId: r.id,
        userId: ctx.user.id,
        evidenceType: input.evidenceType,
        evidenceValue: value,
      });
      return { success: true, registrationId: r.id, userId: ctx.user.id };
    }),
  myConversions: protectedProcedure.query(async ({ ctx }) => {
    const db = dbOrThrow(await getDb());
    const [cr] = await db
      .select({
        paidKes: codeReadyEnrollments.paidKes,
        createdAt: codeReadyEnrollments.createdAt,
      })
      .from(codeReadyEnrollments)
      .where(eq(codeReadyEnrollments.userId, ctx.user.id))
      .limit(1);
    const codeReadyPayments = await db
      .select({
        amountKes: codeReadyPaymentEntries.amountKes,
        kind: codeReadyPaymentEntries.kind,
        createdAt: codeReadyPaymentEntries.createdAt,
      })
      .from(codeReadyPaymentEntries)
      .where(eq(codeReadyPaymentEntries.userId, ctx.user.id));
    const courseEnrollments = await db
      .select({
        id: enrollments.id,
        programType: enrollments.programType,
        paymentStatus: enrollments.paymentStatus,
        createdAt: enrollments.createdAt,
      })
      .from(enrollments)
      .where(eq(enrollments.userId, ctx.user.id));
    const paid = await db
      .select({
        id: payments.id,
        enrollmentId: payments.enrollmentId,
        amount: payments.amount,
        status: payments.status,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.userId, ctx.user.id));
    return {
      codeReady: cr ?? null,
      codeReadyPayments,
      enrollments: courseEnrollments,
      payments: paid,
    };
  }),
  adminListProgrammes: adminProcedure.query(async () =>
    dbOrThrow(await getDb())
      .select()
      .from(programmes)
      .orderBy(desc(programmes.createdAt))
  ),
  adminListSessions: adminProcedure
    .input(
      z
        .object({ programmeId: z.number().int().positive().optional() })
        .optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      return db
        .select({ session: sessions, programmeName: programmes.name })
        .from(sessions)
        .innerJoin(programmes, eq(programmes.id, sessions.programmeId))
        .where(
          input?.programmeId
            ? eq(sessions.programmeId, input.programmeId)
            : undefined
        )
        .orderBy(desc(sessions.startsAt));
    }),
  adminListRegistrations: adminProcedure
    .input(
      z.object({ sessionId: z.number().int().positive().optional() }).optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      return db
        .select({ registration: registrations, attendance: attendance })
        .from(registrations)
        .leftJoin(attendance, eq(attendance.registrationId, registrations.id))
        .where(
          input?.sessionId
            ? eq(registrations.sessionId, input.sessionId)
            : undefined
        )
        .orderBy(desc(registrations.createdAt));
    }),
  adminCreateProgramme: adminProcedure
    .input(programmeInput)
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [row] = await db
        .insert(programmes)
        .values({
          slug: input.slug,
          name: input.name,
          description: input.description ?? null,
          status: input.status,
          recurrenceFrequency: input.recurrenceFrequency,
          recurrenceInterval: input.recurrenceInterval,
          recurrenceWeekday: input.recurrenceWeekday ?? null,
          recurrenceDayOfMonth: input.recurrenceDayOfMonth ?? null,
          startsOn: input.startsOn ? new Date(input.startsOn) : null,
          endsOn: input.endsOn ? new Date(input.endsOn) : null,
          createdByUserId: ctx.user.id,
        })
        .$returningId();
      return { id: row.id };
    }),
  adminUpdateProgramme: adminProcedure
    .input(programmeInput.extend({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      await db
        .update(programmes)
        .set({
          slug: input.slug,
          name: input.name,
          description: input.description ?? null,
          status: input.status,
          recurrenceFrequency: input.recurrenceFrequency,
          recurrenceInterval: input.recurrenceInterval,
          recurrenceWeekday: input.recurrenceWeekday ?? null,
          recurrenceDayOfMonth: input.recurrenceDayOfMonth ?? null,
          startsOn: input.startsOn ? new Date(input.startsOn) : null,
          endsOn: input.endsOn ? new Date(input.endsOn) : null,
        })
        .where(eq(programmes.id, input.id));
      return { success: true };
    }),
  adminCreateSession: adminProcedure
    .input(sessionInput)
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [row] = await db
        .insert(sessions)
        .values({
          ...input,
          topic: input.topic ?? null,
          description: input.description ?? null,
          endsAt: input.endsAt ?? null,
          status: input.status ?? "scheduled",
          capacity: input.capacity ?? null,
          facilitatorUserId: input.facilitatorUserId ?? null,
          createdByUserId: ctx.user.id,
        })
        .$returningId();
      return { id: row.id };
    }),
  adminUpdateSession: adminProcedure
    .input(sessionInput.extend({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      await db
        .update(sessions)
        .set({
          ...input,
          id: undefined,
          topic: input.topic ?? null,
          description: input.description ?? null,
          endsAt: input.endsAt ?? null,
          status: input.status ?? "scheduled",
          capacity: input.capacity ?? null,
          facilitatorUserId: input.facilitatorUserId ?? null,
        })
        .where(eq(sessions.id, input.id));
      return { success: true };
    }),
  adminMaterialize: adminProcedure
    .input(
      z.object({
        programmeId: z.number().int().positive(),
        from: z.coerce.date(),
        until: z.coerce.date(),
        weekday: z.number().int().min(0).max(6).optional(),
        startsHour: z.number().int().min(0).max(23).default(18),
        durationMinutes: z.number().int().min(15).max(720).default(90),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [p] = await db
        .select()
        .from(programmes)
        .where(eq(programmes.id, input.programmeId))
        .limit(1);
      if (!p)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Programme not found.",
        });
      const made: number[] = [];
      for (
        let d = new Date(input.from);
        d <= input.until && made.length < 200;
        d.setUTCDate(d.getUTCDate() + 1)
      ) {
        const ok =
          p.recurrenceFrequency === "weekly"
            ? d.getUTCDay() === (input.weekday ?? p.recurrenceWeekday ?? 0)
            : p.recurrenceFrequency === "monthly"
              ? d.getUTCDate() === (p.recurrenceDayOfMonth ?? 1)
              : d.getTime() === input.from.getTime();
        if (!ok) continue;
        const startsAt = new Date(
          Date.UTC(
            d.getUTCFullYear(),
            d.getUTCMonth(),
            d.getUTCDate(),
            input.startsHour
          )
        );
        const occurrenceKey = startsAt.toISOString().slice(0, 10);
        const existing = await db
          .select({ id: sessions.id })
          .from(sessions)
          .where(
            and(
              eq(sessions.programmeId, p.id),
              eq(sessions.occurrenceKey, occurrenceKey)
            )
          )
          .limit(1);
        if (!existing[0]) {
          const [r] = await db
            .insert(sessions)
            .values({
              programmeId: p.id,
              occurrenceKey,
              startsAt,
              endsAt: new Date(
                startsAt.getTime() + input.durationMinutes * 60000
              ),
              createdByUserId: ctx.user.id,
            })
            .$returningId();
          made.push(r.id);
        }
      }
      return { createdSessionIds: made };
    }),
  adminUpdateMeet: adminProcedure
    .input(
      z.object({
        sessionId: z.number().int().positive(),
        meetUrl: z.string().url().max(512).nullable(),
        reason: z.string().max(255).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      await db
        .update(sessions)
        .set({
          meetUrl: input.meetUrl,
          meetUpdatedAt: new Date(),
          meetUpdatedByUserId: ctx.user.id,
        })
        .where(eq(sessions.id, input.sessionId));
      await db.insert(meetHistory).values({
        sessionId: input.sessionId,
        meetUrl: input.meetUrl,
        changedByUserId: ctx.user.id,
        reason: input.reason ?? null,
      });
      return { success: true };
    }),
  adminSetAttendance: adminProcedure
    .input(
      z.object({
        registrationId: z.number().int().positive(),
        state: z.enum([
          "registered",
          "checked_in",
          "attended",
          "no_show",
          "cancelled",
        ]),
        note: z.string().max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = dbOrThrow(await getDb());
      const [old] = await db
        .select({ state: attendance.state })
        .from(attendance)
        .where(eq(attendance.registrationId, input.registrationId))
        .limit(1);
      await db.insert(attendanceHistory).values({
        registrationId: input.registrationId,
        fromState: old?.state ?? null,
        toState: input.state,
        changedByUserId: ctx.user.id,
        note: input.note ?? null,
      });
      await db
        .insert(attendance)
        .values({
          registrationId: input.registrationId,
          state: input.state,
          changedByUserId: ctx.user.id,
          note: input.note ?? null,
        })
        .onDuplicateKeyUpdate({
          set: {
            state: input.state,
            changedByUserId: ctx.user.id,
            note: input.note ?? null,
            changedAt: new Date(),
          },
        });
      return { success: true };
    }),
  adminExport: adminProcedure
    .input(
      z.object({ sessionId: z.number().int().positive().optional() }).optional()
    )
    .query(async ({ input }) => {
      const db = dbOrThrow(await getDb());
      const rows = await db
        .select({
          registrationId: registrations.id,
          sessionId: registrations.sessionId,
          fullName: registrations.fullName,
          email: registrations.email,
          phone: registrations.phone,
          professionalCategory: registrations.professionalCategory,
          county: registrations.county,
          institution: registrations.institution,
          promotionalConsent: registrations.promotionalConsent,
          status: registrations.status,
          attendance: attendance.state,
          campaignSource: registrations.campaignSource,
          campaignMedium: registrations.campaignMedium,
          campaignName: registrations.campaignName,
          createdAt: registrations.createdAt,
        })
        .from(registrations)
        .leftJoin(attendance, eq(attendance.registrationId, registrations.id))
        .where(
          input?.sessionId
            ? eq(registrations.sessionId, input.sessionId)
            : undefined
        )
        .orderBy(desc(registrations.createdAt));
      return {
        filename: "code-ready-community-registrations.csv",
        contentType: "text/csv",
        csv: csv(rows),
      };
    }),
  adminMeetHistory: adminProcedure
    .input(z.object({ sessionId: z.number().int().positive() }))
    .query(async ({ input }) =>
      dbOrThrow(await getDb())
        .select()
        .from(meetHistory)
        .where(eq(meetHistory.sessionId, input.sessionId))
        .orderBy(desc(meetHistory.changedAt))
    ),
});
