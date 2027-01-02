import express, { type Express } from "express";
import fs from "fs";
import { type Server } from "http";
import { nanoid } from "nanoid";
import path from "path";
import { createServer as createViteServer } from "vite";
import viteConfig from "../../vite.config";
import { blsChallengePreview, challengePreview, withChallengeMeta } from "../lib/challenge-meta";

export async function setupVite(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    server: serverOptions,
    appType: "custom",
  });

  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "../..",
        "client",
        "index.html"
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

const ANONYMOUS_SPA_ROUTES = new Set([
  "/",
  "/home",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/about",
  "/resources",
  "/resources/bls-certification-cost-kenya",
  "/resources/hospital-emergency-readiness-checklist",
  "/resources/paediatric-shock-recognition-first-actions",
  "/help",
  "/verify",
  "/privacy",
  "/terms",
  "/legal/cookies",
  "/legal/care-signal",
  "/legal/clinical-use",
  "/legal/subprocessors",
  "/legal/data-request",
  "/legal/care-signal-appeal",
  "/legal/code-signal",
  "/parent-safe-truth",
  "/safe-truth",
  "/institutional",
  "/micro-courses",
  "/aha-courses",
  "/training",
  "/training/bls",
  "/training/acls",
  "/training/pals",
  "/training/nrp",
  "/for-providers",
  "/for-institutions",
  "/for-parents",
  "/code-ready",
  "/code-ready-community",
  "/programs/nerp-acls",
  "/programs/ierp",
  "/fellowship",
  "/iers/orientation",
  "/contact",
  "/care-signal/appeal",
  "/resus",
  "/resusgps",
  "/institution",
  "/institutional-onboarding",
]);

function requestPath(req: express.Request) {
  // Inside app.use("*") Express strips the mount path, so req.path is always "/" there; that sent the
  // 100 KB prerendered home page (and its scripts) to every signed-in app page. Use the original URL.
  const raw = (req.originalUrl || req.url || "/").split("?")[0].split("#")[0];
  return raw.replace(/\/$/, "") || "/";
}

export function serveStatic(app: Express) {
  const distPath =
    process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }

  // Neutral app shell (the home page prerender overwrites index.html). Used wherever the home page must not flash first.
  const appShell = fs.existsSync(path.resolve(distPath, "app-shell.html"))
    ? path.resolve(distPath, "app-shell.html")
    : path.resolve(distPath, "index.html");
  const prerenderedRoutes = [
    "/",
    "/for-institutions",
    "/for-providers",
    "/institutional",
    "/about",
    "/resources",
    "/resources/bls-certification-cost-kenya",
    "/resources/hospital-emergency-readiness-checklist",
    "/resources/paediatric-shock-recognition-first-actions",
    "/training",
    "/verify",
    "/aha-courses",
    "/fellowship",
    "/for-parents",
    "/code-ready",
  ];

  for (const route of prerenderedRoutes) {
    app.get(route, (req, res, next) => {
      const spaShell = route === "/" ? path.resolve(distPath, "index.html") : appShell;
      if (req.headers.cookie) {
        res.sendFile(spaShell);
        return;
      }
      const prerenderedFile = path.resolve(
        distPath,
        route === "/" ? "index.html" : route.slice(1),
        route === "/" ? "" : "index.html"
      );
      if (fs.existsSync(prerenderedFile)) {
        res.sendFile(prerenderedFile);
        return;
      }
      next();
    });
  }

  // "Run my code" links: always a real 200 with a personalised link preview, so chat apps show the score and who we are before anyone taps.
  app.get("/challenge/:token", (req, res, next) => {
    try {
      const preview = challengePreview(String(req.params.token));
      if (!preview) { next(); return; }
      const base = (process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com").replace(/\/$/, "");
      const html = withChallengeMeta(fs.readFileSync(appShell, "utf8"), preview, `${base}/challenge/${encodeURIComponent(String(req.params.token))}`);
      res.status(200).set("Content-Type", "text/html; charset=utf-8").set("Cache-Control", "public, max-age=300").send(html);
    } catch { next(); }
  });

  app.get("/bls-challenge/:token", (req, res, next) => {
    try {
      const preview = blsChallengePreview(String(req.params.token));
      if (!preview) { next(); return; }
      const base = (process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com").replace(/\/$/, "");
      const html = withChallengeMeta(fs.readFileSync(appShell, "utf8"), preview, `${base}/bls-challenge/${encodeURIComponent(String(req.params.token))}`);
      res.status(200).set("Content-Type", "text/html; charset=utf-8").set("Cache-Control", "public, max-age=300").send(html);
    } catch { next(); }
  });

  // Vite fingerprints its JS/CSS/font output in /assets, so those files can be cached
  // for a year. Without this they were served with max-age=0 and revalidated
  // (or re-downloaded) on every visit. HTML and the service worker stay fresh.
  app.use(
    express.static(distPath, {
      setHeaders(res, filePath) {
        if (/[\\/]assets[\\/][^\\/]+-[A-Za-z0-9_-]{8}\.(js|css|woff2?)$/.test(filePath)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    })
  );

  // Authenticated routes retain the SPA shell because role gates resolve them
  // after the session is read. Anonymous unknown paths must return a real 404
  // so crawlers do not mistake dead legacy URLs for live pages.
  app.use("*", (req, res) => {
    const hasSession = Boolean(req.headers.cookie);
    const pathname = requestPath(req);
    // Shared links people open without signing in (session registration, certificate checks, invites)
    // are real pages, so they keep a 200; only unknown anonymous paths get the 404.
    const sharedLink = /^\/(cpd|cne|course|micro-course|join-cpr|verify-progress|resources|verify|invite|join|accept|certificate|certificates|challenge|bls-challenge)\//.test(pathname);
    if (!hasSession && !sharedLink && !ANONYMOUS_SPA_ROUTES.has(pathname)) {
      res.status(404).sendFile(appShell);
      return;
    }
    res.sendFile(pathname === "/" ? path.resolve(distPath, "index.html") : appShell);
  });
}
