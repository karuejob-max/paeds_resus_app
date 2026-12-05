import type { Express, RequestHandler } from "express";

/**
 * Old public URLs (from the previous website) that Google still crawls and reports as soft 404s.
 * Each gets a permanent redirect to the closest live page so search ranking carries over and visitors land somewhere useful.
 */
export const LEGACY_REDIRECTS: Record<string, string> = {
  "/articles-1": "/resources",
  "/join-us": "/hospital-preparedness",
  "/ecg": "/resus",
  "/resources/emergency-and-resuscitation-devices": "/resources",
  "/articles/paediatric-advanced-life-support-pals-guidelines-rcuk": "/resources",
};

export function legacyRedirects(): RequestHandler {
  return (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const path = req.path.replace(/\/+$/, "") || "/";
    const target = LEGACY_REDIRECTS[path.toLowerCase()];
    if (target) return res.redirect(301, target);
    next();
  };
}

export function registerLegacyRedirects(app: Express) {
  app.use(legacyRedirects());
}
