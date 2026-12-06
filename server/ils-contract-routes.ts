import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { sdk } from "./_core/sdk";
import { institutionalAccounts, institutionalIlsContracts } from "../drizzle/schema";
import { isInstitutionAdmin } from "./lib/institution-access";
import { generateIlsContractPdf, ilsContractNumber } from "./lib/ils-contract";

/** GET /api/ils-contract/:contractId.pdf - the agreement to download, print and sign. */
export function registerIlsContractRoutes(app: Express): void {
  app.get("/api/ils-contract/:contractId.pdf", async (req: Request, res: Response) => {
    const id = Number(req.params.contractId);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid agreement" });
    let user;
    try { user = await sdk.authenticateRequest(req); } catch { return res.status(401).json({ error: "Sign in to download this agreement" }); }
    const db = await getDb();
    if (!db) return res.status(500).json({ error: "Database unavailable" });
    const [c] = await db.select().from(institutionalIlsContracts).where(eq(institutionalIlsContracts.id, id)).limit(1);
    if (!c) return res.status(404).json({ error: "Agreement not found" });
    if (user.role !== "admin" && !(await isInstitutionAdmin(db, user.id, c.institutionalAccountId))) return res.status(403).json({ error: "You do not have access to this agreement" });
    const [account] = await db.select().from(institutionalAccounts).where(eq(institutionalAccounts.id, c.institutionalAccountId)).limit(1);
    const number = ilsContractNumber(c.id, c.createdAt);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${number}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store");
    const stream = generateIlsContractPdf({ contractNumber: number, issuedAt: new Date(c.createdAt), institutionName: account?.companyName ?? "Institution", contactName: account?.contactName ?? null });
    stream.on("error", () => { if (!res.headersSent) res.status(500).end(); else res.end(); });
    stream.pipe(res);
  });
}
