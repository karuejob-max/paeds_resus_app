/**
 * Paeds Resus handles clinical and personal data, so error reports must carry the error and where it
 * happened, never the people or the payload. Used by both the server and the browser Sentry setup.
 */
export type ScrubbableEvent = {
  user?: Record<string, unknown>;
  request?: { data?: unknown; cookies?: unknown; headers?: unknown; query_string?: unknown; url?: string };
  breadcrumbs?: Array<{ data?: unknown; message?: string }>;
  extra?: unknown;
  contexts?: Record<string, unknown>;
};

/** Removes request bodies, cookies, headers, query strings, emails and breadcrumb payloads. Keeps the user id only. */
export function scrubSentryEvent<T extends ScrubbableEvent>(event: T): T {
  if (event.user) event.user = event.user.id != null ? { id: String(event.user.id) } : {};
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.query_string;
    if (typeof event.request.url === "string") event.request.url = event.request.url.split("?")[0];
  }
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map(b => ({ ...b, data: undefined }));
  delete event.extra;
  return event;
}

/** Errors that are the user's situation, not our bug. They would burn the free quota for nothing. */
export function isExpectedClientError(code: string | undefined): boolean {
  return code === "UNAUTHORIZED" || code === "FORBIDDEN" || code === "NOT_FOUND" || code === "BAD_REQUEST" || code === "TOO_MANY_REQUESTS" || code === "PARSE_ERROR" || code === "CONFLICT" || code === "PRECONDITION_FAILED";
}
