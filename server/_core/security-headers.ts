import type { RequestHandler } from "express";

/**
 * Baseline browser-hardening headers.
 *
 * Content-Security-Policy runs in REPORT-ONLY mode: browsers tell us (at /api/csp-report) what the
 * policy would have blocked, but nothing is blocked. The app uses inline scripts and third-party
 * widgets, and enforcing a wrong policy would break sign-in or payments. Review the "[csp]" lines in the
 * logs for about a week of real traffic (including a test payment), tighten, then switch the header
 * name to Content-Security-Policy.
 */
export const CSP_REPORT_PATH = "/api/csp-report";
export const CSP_REPORT_ONLY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://*.sentry.io https://browser.sentry-cdn.com https://news.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://*.sentry.io https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io",
  "frame-src 'self' https://news.google.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  `report-uri ${CSP_REPORT_PATH}`,
].join("; ");
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader("Strict-Transport-Security", "max-age=31536000");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Content-Security-Policy-Report-Only", CSP_REPORT_ONLY_POLICY);
  // Camera is used by QR check-in; geolocation and microphone stay available to this origin only.
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self), payment=(self)");
  next();
};

let reportsLogged = 0;
let reportWindowStart = Date.now();

/** Receives CSP violation reports. Logs a compact line (capped at 300 per hour) and always answers 204. */
export const cspReportHandler: RequestHandler = (req, res) => {
  const now = Date.now();
  if (now - reportWindowStart > 3_600_000) {
    reportWindowStart = now;
    reportsLogged = 0;
  }
  if (reportsLogged < 300) {
    reportsLogged++;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const report = (body["csp-report"] ?? body) as Record<string, unknown>;
    const field = (name: string) => String(report[name] ?? "").slice(0, 200);
    console.warn(`[csp] blocked=${field("blocked-uri")} directive=${field("violated-directive") || field("effective-directive")} page=${field("document-uri").split("?")[0]}`);
  }
  res.status(204).end();
};
