import type { Express, Request, Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "./db";
import {
  codeReadyCommunityCertificates as certificates,
  codeReadyCommunityRegistrations as registrations,
  codeReadyCommunitySessions as sessions,
} from "../drizzle/schema";
import { generateCpdCertificatePdf, cpdCertificateFilename } from "./cpd/certificate";
import { hashCommunityCertificateToken } from "./community-certificate";

export function registerCommunityCertificateRoutes(app: Express): void {
  app.get("/api/code-ready-community/certificate/:token", async (req: Request, res: Response) => {
    const token = String(req.params.token ?? "").trim();
    if (token.length < 32 || token.length > 200) return res.status(404).send("Certificate not found");
    const db = await getDb();
    if (!db) return res.status(503).send("Database unavailable");
    const tokenHash = hashCommunityCertificateToken(token);
    const [row] = await db
      .select({ certificate: certificates, registration: registrations, session: sessions })
      .from(certificates)
      .innerJoin(registrations, eq(registrations.id, certificates.registrationId))
      .innerJoin(sessions, eq(sessions.id, certificates.sessionId))
      .where(and(eq(certificates.downloadTokenHash, tokenHash), isNull(certificates.revokedAt)))
      .limit(1);
    if (!row) return res.status(404).send("Certificate not found");
    const pdf = generateCpdCertificatePdf({
      fullName: row.registration.fullName,
      cadre: row.registration.professionalCategory,
      cadreOther: row.registration.cadreOther,
      eventName: row.session.topic ?? "Code Ready Community session",
      eventDate: new Date(row.session.startsAt).toLocaleDateString("en-KE", { dateStyle: "long", timeZone: "Africa/Nairobi" }),
      institutionName: "Paeds Resus",
      approvingCouncil: "Paeds Resus Community CPD",
      cpdPoints: row.certificate.cpdPoints,
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${cpdCertificateFilename(row.registration.fullName, row.session.topic ?? "Code Ready Community")}"`);
    res.setHeader("Cache-Control", "private, no-store");
    pdf.on("error", error => {
      console.error("[Community Certificate] PDF generation failed", error);
      if (!res.headersSent) res.status(500).send("Certificate generation failed");
    });
    pdf.pipe(res);
  });
}
