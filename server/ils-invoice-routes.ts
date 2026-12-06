import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { sdk } from "./_core/sdk";
import { institutionalAccounts, institutionalTrainingOrders } from "../drizzle/schema";
import { isInstitutionAdmin } from "./lib/institution-access";
import { buildIlsInvoice, generateIlsInvoicePdf, ilsInvoiceFilename } from "./lib/ils-invoice";

/** GET /api/ils-invoice/:orderId.pdf - the invoice for one ILSP order, generated on demand from the order itself. */
export function registerIlsInvoiceRoutes(app: Express): void {
  app.get("/api/ils-invoice/:orderId.pdf", async (req: Request, res: Response) => {
    const orderId = Number(req.params.orderId);
    if (!Number.isInteger(orderId) || orderId <= 0) return res.status(400).json({ error: "Invalid order" });
    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      return res.status(401).json({ error: "Sign in to download this invoice" });
    }
    const db = await getDb();
    if (!db) return res.status(500).json({ error: "Database unavailable" });
    const [order] = await db.select().from(institutionalTrainingOrders).where(eq(institutionalTrainingOrders.id, orderId)).limit(1);
    if (!order) return res.status(404).json({ error: "Order not found" });
    const allowed = user.role === "admin" || order.coordinatorUserId === user.id || (await isInstitutionAdmin(db, user.id, order.institutionalAccountId));
    if (!allowed) return res.status(403).json({ error: "You do not have access to this invoice" });
    const [account] = await db.select().from(institutionalAccounts).where(eq(institutionalAccounts.id, order.institutionalAccountId)).limit(1);
    const invoice = buildIlsInvoice(order, { companyName: account?.companyName ?? "Institution", contactName: account?.contactName, contactEmail: account?.contactEmail });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${ilsInvoiceFilename(invoice)}"`);
    res.setHeader("Cache-Control", "private, no-store");
    const stream = generateIlsInvoicePdf(invoice);
    stream.on("error", () => { if (!res.headersSent) res.status(500).end(); else res.end(); });
    stream.pipe(res);
  });
}
