import "dotenv/config";

if (!process.env.DATABASE_URL?.trim()) {
  console.warn("[Server] DATABASE_URL is missing or empty. Database features (e.g. Create account) will not work.");
} else {
  console.log("[Server] DATABASE_URL is set.");
}

import { initServerSentry, reportServerError } from "../lib/sentry";
import { isExpectedClientError } from "../../shared/sentry-scrub";
import { issueKindForCode, recordIssueSignal } from "../lib/issue-signals";
import express from "express";
import { createServer } from "http";
import { CSP_REPORT_PATH, cspReportHandler, securityHeaders } from "./security-headers";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { workspaceLensMiddleware } from "../lib/workspace-lens";
import { serveStatic, setupVite } from "./vite";
import {
  handleMpesaWebhook,
  handleMpesaQueryWebhook,
  handleMpesaTimeoutWebhook,
} from "../webhooks/mpesa-webhook";
import { isMpesaCallbackIpAllowed } from "../lib/mpesa-callback-ip";
import { STK_CALLBACK_PATH, STK_CALLBACK_PATH_LEGACY } from "../lib/mpesa-callback-path";
import { initializeScheduler } from "../scheduler";
import { initializeDatabase, runMigrations } from "./initialize";
import { registerCanonicalDomainRedirect } from "./canonical-domain";
import { registerLegacyRedirects } from "./legacy-redirects";
import { registerCpdRoutes } from "../cpd/routes";
import { registerCommunityCertificateRoutes } from "../community-certificate-routes";
import { registerInstitutionalReadinessRoutes } from "../routers/institutional-readiness-download";
import { registerNerpCampaignRoutes } from "../nerp-campaign-routes";
import { registerPromotionalCampaignRoutes } from "../promotional-campaign-routes";
import { registerProfessionalProgressRoutes } from "../professional-progress-routes";
import { registerIlsInvoiceRoutes } from "../ils-invoice-routes";
import { registerIlsContractRoutes } from "../ils-contract-routes";
import { registerMyCredentialsRoutes } from "../my-credentials-routes";
import { handleInstitutionalPaymentWebhook } from "../webhooks/institutional-payment";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

initServerSentry();

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // MPESA-7: behind reverse proxy, set TRUST_PROXY=true so req.ip matches client (for IP allowlist)
  if (process.env.TRUST_PROXY === "true" || process.env.TRUST_PROXY === "1") {
    app.set("trust proxy", true);
  }
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.post(CSP_REPORT_PATH, express.json({ type: ["application/json", "application/csp-report", "application/reports+json"], limit: "10kb" }), cspReportHandler);
  registerCanonicalDomainRedirect(app);
  registerLegacyRedirects(app);
  // Provider webhook: raw body is required for HMAC verification and is registered before the global JSON parser.
  app.post("/api/payments/institutional/webhook", express.raw({ type: "application/json", limit: "2mb" }), (req, res) => handleInstitutionalPaymentWebhook(req, res));
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);

  /**
   * Lightweight liveness for uptime monitors (UptimeRobot, Render health checks, cron curl).
   * Keeps serverless-style hosts from cold-stopping between user sessions — the main lever for
   * sub-minute STK initiation (under ~10s when warm) vs multi-minute spin-up delays.
   */
  app.get("/api/live", (_req, res) => {
    res.status(200).type("application/json").send(JSON.stringify({ ok: true }));
  });
  app.get("/api/receipt/:token", async (req, res) => {
    try {
      const { verifyReceiptToken, loadReceiptData, renderReceiptPdf } = await import("../lib/payment-receipts");
      const parsed = verifyReceiptToken(req.params.token);
      const db = await getDb();
      if (!parsed || !db) return res.status(404).send("Receipt not found");
      const data = await loadReceiptData(db, parsed.source, parsed.paymentId);
      if (!data) return res.status(404).send("Receipt not found");
      const pdf = await renderReceiptPdf(data);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="${data.receiptNumber}.pdf"`);
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).send(pdf);
    } catch (error) {
      console.error("[Receipt] failed", error instanceof Error ? error.message : error);
      return res.status(500).send("Could not create receipt");
    }
  });
  app.get("/api/health", (_req, res) => {
    res.status(200).type("application/json").send(JSON.stringify({ ok: true, status: "live" }));
  });
  app.get("/api/ready", async (_req, res) => {
    try {
      const db = await getDb();
      if (!db) return res.status(503).json({ ok: false, status: "not_ready", reason: "database_unavailable" });
      const [tables] = await db.execute(sql`
        SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME IN ('users', 'certificates', 'microCourses', 'enrollments', 'payments', 'institutionalAccounts', 'institutionMemberships', 'institutionProductEntitlements', 'inAppNotifications', 'userNotificationPreferences', 'mpesaWebhookLog')
      `);
      const names = new Set((tables as unknown as Array<{ TABLE_NAME?: string }>).map((row) => row.TABLE_NAME));
      const required = ['users', 'certificates', 'microCourses', 'enrollments', 'payments', 'institutionalAccounts', 'institutionMemberships', 'institutionProductEntitlements', 'inAppNotifications', 'userNotificationPreferences', 'mpesaWebhookLog'];
      const missing = required.filter((table) => !names.has(table));
      if (missing.length > 0) return res.status(503).json({ ok: false, status: "not_ready", reason: "critical_schema_incomplete", missing });
      return res.status(200).json({ ok: true, status: "ready", schema: "critical-platform" });
    } catch (error) {
      return res.status(503).json({ ok: false, status: "not_ready", reason: "readiness_probe_failed", detail: error instanceof Error ? error.message : "unknown" });
    }
  });

  // STK / Daraja callbacks (canonical path per Safaricom URL naming; legacy alias for old Daraja configs)
  const mpesaStkCallbackHandler: express.RequestHandler = (req, res) => {
    if (!isMpesaCallbackIpAllowed(req)) {
      console.warn("[M-Pesa] Callback rejected: IP not in MPESA_CALLBACK_IP_ALLOWLIST");
      return res.status(403).json({ error: "Forbidden" });
    }
    const body = req.body?.Body;
    if (body?.checkoutQueryResponse) {
      return handleMpesaQueryWebhook(req as any, res);
    }
    if (body?.stkCallback) {
      // All STK outcomes share checkout lookup, verification, and idempotency.
      // ResultCode may be a string; nonzero codes still arrive in stkCallback.
      return handleMpesaWebhook(req as any, res);
    }
    return res.status(400).json({ error: "Invalid webhook payload" });
  };
  app.post(STK_CALLBACK_PATH, express.json(), mpesaStkCallbackHandler);
  app.post(STK_CALLBACK_PATH_LEGACY, express.json(), mpesaStkCallbackHandler);

  // CPD certificate downloads (single PDF + bulk ZIP) — streamed binary responses
  // that tRPC's JSON transport can't handle. Registered before the tRPC middleware.
  registerCpdRoutes(app);
  registerCommunityCertificateRoutes(app);
  // INST-20 cohort readiness summary PDF — same streamed-binary reasoning as CPD certs above.
  registerInstitutionalReadinessRoutes(app);
  // Signed professional progress report PDFs — streamed owner-authenticated downloads.
  registerProfessionalProgressRoutes(app);
  registerIlsInvoiceRoutes(app);
  registerIlsContractRoutes(app);
  registerMyCredentialsRoutes(app);
  // NERP recipient-specific unsubscribe route; it only records opt-out suppression.
  registerNerpCampaignRoutes(app);
  registerPromotionalCampaignRoutes(app);

  // tRPC API
  app.use(
    "/api/trpc",
    workspaceLensMiddleware,
    createExpressMiddleware({
      router: appRouter,
      createContext,
      batching: {
        enabled: true,
      },
      onError({ error, path, ctx }) {
        const signalKind = issueKindForCode(error.code);
        if (signalKind) {
          recordIssueSignal({ kind: signalKind, label: path ?? "unknown", code: error.code, message: error.message, userId: (ctx as { user?: { id?: number } } | undefined)?.user?.id ?? null });
        }
        if (isExpectedClientError(error.code)) return;
        reportServerError(error.cause ?? error, { path, userId: (ctx as { user?: { id?: number } } | undefined)?.user?.id ?? null });
      },
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  await runMigrations();
  await initializeDatabase();

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    // DISABLE_SCHEDULER=1 lets a second (test/standby) service share the production database
    // without running reminders, reconciliation and other background jobs twice.
    if (process.env.DISABLE_SCHEDULER === "1") {
      console.log("[Scheduler] disabled by DISABLE_SCHEDULER=1");
    } else if (process.env.NODE_ENV === "production" || process.env.ENABLE_SCHEDULER === "1") {
      initializeScheduler();
    }
  });
}

startServer().catch((error) => {
  console.error('[Server] Fatal startup failure:', error);
  process.exitCode = 1;
});
