import * as Sentry from "@sentry/node";
import { scrubSentryEvent } from "../../shared/sentry-scrub";

let enabled = false;

/** Starts Sentry only when SENTRY_DSN is set. Without it everything here is a harmless no-op. */
export function initServerSentry(): void {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "production",
    release: process.env.RENDER_GIT_COMMIT,
    // Collect nothing automatically: no user info, cookies, headers, bodies or query strings (clinical and personal data).
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0, // errors only: the free plan allows 5,000 errors a month
    beforeSend: event => scrubSentryEvent(event as any) as any,
  });
  enabled = true;
  console.log("[Sentry] server error reporting is on.");
}

export function reportServerError(error: unknown, context?: { path?: string; userId?: number | null }): void {
  if (!enabled) return;
  Sentry.withScope(scope => {
    if (context?.path) scope.setTag("trpc_path", context.path);
    if (context?.userId) scope.setUser({ id: String(context.userId) });
    Sentry.captureException(error);
  });
}
