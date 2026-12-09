import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { isTermsConsentStale } from '@shared/legal-versions';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import * as db from "../db";
import type { TrpcContext } from "./context";
import { getWorkspaceLens } from "../lib/workspace-lens";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
/** A platform admin previewing a workspace is looking, not acting: nothing they do there may create a record in someone else's role. */
const previewReadOnly = t.middleware(async ({ ctx, type, next }) => {
  if (type === "mutation" && ctx.user?.role === "admin" && getWorkspaceLens()?.p) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You are previewing a workspace. Preview is read only. Switch back to your own workspace to make changes." });
  }
  return next();
});

export const publicProcedure = t.procedure.use(previewReadOnly);

/** Per-IP sliding window for anonymous write endpoints (telemetry). In-memory, per instance; enough to stop casual flooding. */
const TELEMETRY_LIMIT = 120;
const TELEMETRY_WINDOW_MS = 60_000;
const telemetryHits = new Map<string, number[]>();

function clientIp(ctx: TrpcContext): string {
  const header = (name: string) => {
    const value = ctx.req?.headers?.[name];
    return Array.isArray(value) ? value[0] : value;
  };
  return (header("cf-connecting-ip") ?? header("x-forwarded-for")?.split(",")[0] ?? ctx.req?.socket?.remoteAddress ?? "unknown").trim();
}

const telemetryRateLimit = t.middleware(async ({ ctx, next }) => {
  const now = Date.now();
  const key = ctx.user ? `u:${ctx.user.id}` : `ip:${clientIp(ctx)}`;
  const recent = (telemetryHits.get(key) ?? []).filter(time => now - time < TELEMETRY_WINDOW_MS);
  if (recent.length >= TELEMETRY_LIMIT) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many requests. Please slow down." });
  }
  recent.push(now);
  telemetryHits.set(key, recent);
  if (telemetryHits.size > 20_000) {
    for (const [k, times] of telemetryHits) if (times.every(time => now - time >= TELEMETRY_WINDOW_MS)) telemetryHits.delete(k);
  }
  return next();
});

/** Anonymous-callable analytics/telemetry writes: rate limited per IP (or per user when signed in). */
export const telemetryProcedure = t.procedure.use(telemetryRateLimit);

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(previewReadOnly).use(requireUser);

/** Rejects protected mutations when Terms/Privacy versions are stale — prompts client re-consent modal. */
const requireCurrentTermsConsent = t.middleware(async (opts) => {
  const { ctx, next } = opts;
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  if (isTermsConsentStale(ctx.user)) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "TERMS_RECONSENT_REQUIRED",
    });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const consentProtectedProcedure = t.procedure.use(previewReadOnly).use(requireUser).use(requireCurrentTermsConsent);

/** Parsed procedure input (tRPC v11); fallback for tests / edge cases. */
export function summarizeAdminProcedureInput(opts: {
  input?: unknown;
  rawInput?: unknown;
}): string | undefined {
  const v = opts.input !== undefined ? opts.input : opts.rawInput;
  if (v !== undefined && typeof v === "object" && v !== null && !Array.isArray(v)) {
    return JSON.stringify(Object.keys(v as Record<string, unknown>).sort());
  }
  return undefined;
}

/** Enforces server-side admin role and logs every admin action to adminAuditLog (path + input keys). Use for all admin-only procedures. */
export const adminProcedure = t.procedure.use(previewReadOnly).use(
  t.middleware(async (opts) => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    const result = await next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });

    // Phase 3: audit log admin actions (non-blocking); use parsed input (rawInput is not reliable in tRPC v11)
    const inputSummary = summarizeAdminProcedureInput(
      opts as { input?: unknown; rawInput?: unknown }
    );
    db.insertAdminAuditLog({
      adminUserId: ctx.user.id,
      procedurePath: opts.path,
      inputSummary: inputSummary ?? undefined,
    }).catch((e) => console.warn("[Audit] log failed:", e));

    return result;
  }),
);
