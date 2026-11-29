import * as Sentry from "@sentry/react";
import { scrubSentryEvent } from "@shared/sentry-scrub";

let enabled = false;

/** Starts browser error reporting only when VITE_SENTRY_DSN is set at build time. */
export function initBrowserSentry(): void {
  const dsn = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim();
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    // Collect nothing automatically: no user info, cookies, headers, bodies or query strings (clinical and personal data).
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0,
    ignoreErrors: ["ResizeObserver loop", "Non-Error promise rejection", "Load failed", "Failed to fetch", "NetworkError", "AbortError"],
    beforeSend: event => scrubSentryEvent(event as any) as any,
  });
  enabled = true;
}

export function reportBrowserError(error: unknown, componentStack?: string | null): void {
  if (!enabled) return;
  Sentry.captureException(error, componentStack ? { contexts: { react: { componentStack } } } : undefined);
}
