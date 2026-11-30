import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { sdk } from "../_core/sdk";
import { institutionalAccounts } from "../../drizzle/schema";
import { assertInstitutionAccess } from "../lib/institution-access";
import { getCohortProgressStats } from "../lib/cohort-progress";
import { computeFollowUpList, computeInstitutionBrief, computeMyBrief } from "../lib/readiness-brief-data";
import { generateReadinessBriefPdf, readinessBriefFilename } from "../lib/readiness-brief-pdf";
import { loadInstitutionBrand } from "../lib/institution-branding-data";
import { generateCohortReadinessPdf, cohortReadinessFilename } from "../lib/cohort-readiness-pdf";

/**
 * INST-20: GET /api/institution/:institutionId/cohort-readiness-summary.pdf
 * A coordinator-triggered download of the executive-summary readiness PDF —
 * deliberately not a standing public link (see docs/INSTITUTIONAL_BACKLOG_
 * BOARD.md and the CEO's design sign-off in WORK_STATUS.md). Same reasoning
 * as registerCpdRoutes for using an Express route instead of a tRPC
 * procedure: this streams a binary payload tRPC's JSON transport can't
 * handle efficiently.
 */
export function registerInstitutionalReadinessRoutes(app: Express): void {
  app.get("/api/institution/:institutionId/cohort-readiness-summary.pdf", async (req: Request, res: Response) => {
    const institutionId = Number(req.params.institutionId);
    if (!Number.isInteger(institutionId) || institutionId <= 0) {
      return res.status(400).json({ error: "Invalid institution id" });
    }

    const db = await getDb();
    if (!db) return res.status(500).json({ error: "Database unavailable" });

    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      user = null;
    }
    if (!user) return res.status(401).json({ error: "Authentication required" });

    try {
      await assertInstitutionAccess(db, user, institutionId);
    } catch (e) {
      if (e instanceof TRPCError) {
        const status = e.code === "NOT_FOUND" ? 404 : e.code === "FORBIDDEN" ? 403 : 500;
        return res.status(status).json({ error: e.message });
      }
      return res.status(500).json({ error: "Access check failed" });
    }

    const [inst] = await db
      .select({ companyName: institutionalAccounts.companyName })
      .from(institutionalAccounts)
      .where(eq(institutionalAccounts.id, institutionId))
      .limit(1);

    const rows = await getCohortProgressStats(db, institutionId);
    const institutionName = inst?.companyName?.trim() || "Healthcare Institution";
    const filename = cohortReadinessFilename(institutionName);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    const brand = await loadInstitutionBrand(db, institutionId);
    const pdfStream = generateCohortReadinessPdf(institutionName, rows, { accent: brand.accent, logoPng: brand.logoPng });
    pdfStream.on("error", (err) => {
      console.error("[institutional-readiness] PDF stream error:", err);
      if (!res.headersSent) res.status(500).json({ error: "Summary generation failed" });
    });
    pdfStream.pipe(res);
  });

  /** The signed-in person's own readiness brief as a PDF. */
  app.get("/api/readiness/my-brief.pdf", async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) return res.status(500).json({ error: "Database unavailable" });
    let user;
    try { user = await sdk.authenticateRequest(req); } catch { user = null; }
    if (!user) return res.status(401).json({ error: "Authentication required" });
    try {
      const brief = await computeMyBrief(db, user);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${readinessBriefFilename("My-readiness")}"`);
      generateReadinessBriefPdf({ title: "My readiness brief", subtitle: `Prepared for ${user.name ?? "you"}`, brief }).pipe(res);
    } catch (e) {
      console.error("[readiness-brief] my PDF failed:", e);
      if (!res.headersSent) res.status(500).json({ error: "Brief generation failed" });
    }
  });

  /** Institution (or one department) readiness brief as a PDF, scoped to what the caller may see. */
  app.get("/api/institution/:institutionId/readiness-brief.pdf", async (req: Request, res: Response) => {
    const institutionId = Number(req.params.institutionId);
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : undefined;
    if (!Number.isInteger(institutionId) || institutionId <= 0 || (departmentId !== undefined && (!Number.isInteger(departmentId) || departmentId <= 0))) return res.status(400).json({ error: "Invalid id" });
    const db = await getDb();
    if (!db) return res.status(500).json({ error: "Database unavailable" });
    let user;
    try { user = await sdk.authenticateRequest(req); } catch { user = null; }
    if (!user) return res.status(401).json({ error: "Authentication required" });
    try {
      const result = await computeInstitutionBrief(db, user, { institutionId, departmentId });
      const label = result.institutionName || "Institution";
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${readinessBriefFilename(label)}"`);
      const brand = await loadInstitutionBrand(db, institutionId);
      const deptName = departmentId ? result.departments.find(d => d.id === departmentId)?.name : undefined;
      const kind = result.brief.focus === "emergency" ? "Emergency readiness brief" : result.brief.focus === "learning" ? "Learning and CPD brief" : "Readiness brief";
      generateReadinessBriefPdf({
        brand: { name: brand.name || label, accent: brand.accent, logoPng: brand.logoPng },
        title: deptName ? `${kind} · ${deptName}` : kind,
        subtitle: `${result.roleLabel ?? "Your"} view · ${deptName ?? "all departments you can see"}`,
        brief: result.brief,
        departments: departmentId ? undefined : result.departments.map(d => ({ name: d.name, status: d.status as never, nurses: d.nurses, nursesLicenceVerified: d.nursesLicenceVerified, rotaDaysCovered: d.rotaDaysCovered })),
      }).pipe(res);
    } catch (e) {
      if (e instanceof TRPCError) return res.status(e.code === "FORBIDDEN" ? 403 : e.code === "NOT_FOUND" ? 404 : 500).json({ error: e.message });
      console.error("[readiness-brief] institution PDF failed:", e);
      if (!res.headersSent) res.status(500).json({ error: "Brief generation failed" });
    }
  });

  /** Who to follow up, as a CSV: one row per nurse with licence, BLS/ACLS and rota status. Same access as the brief. */
  app.get("/api/institution/:institutionId/follow-up-list.csv", async (req: Request, res: Response) => {
    const institutionId = Number(req.params.institutionId);
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : undefined;
    if (!Number.isInteger(institutionId) || institutionId <= 0 || (departmentId !== undefined && (!Number.isInteger(departmentId) || departmentId <= 0))) return res.status(400).json({ error: "Invalid id" });
    const db = await getDb();
    if (!db) return res.status(500).json({ error: "Database unavailable" });
    let user;
    try { user = await sdk.authenticateRequest(req); } catch { user = null; }
    if (!user) return res.status(401).json({ error: "Authentication required" });
    try {
      const { focus, rows } = await computeFollowUpList(db, user, { institutionId, departmentId });
      // Neutralise spreadsheet formulas in names typed by users.
      const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
      const licenceText = { verified: "Verified", pending: "Uploaded, waiting for review", expired: "Expired", none: "Not added" } as const;
      const yes = (v: boolean) => (v ? "Yes" : "No");
      // Each role only gets the columns its work needs: CPD coordinators get learning, not licence or rota details.
      const header = focus === "learning" ? ["Name", "Department", "Current BLS", "Current ACLS", "CPD sessions attended (90 days)", "Courses in progress", "Suggested follow-up"]
        : ["Name", "Department", "Nursing licence", "Current BLS", "Current ACLS", "On a published rota in the next 14 days", ...(focus === "all" ? ["CPD sessions attended (90 days)", "Courses in progress"] : []), "Suggested follow-up"];
      const licenceAction = (r: (typeof rows)[number]) => r.licence === "none" ? "Ask to add nursing licence" : r.licence === "expired" ? "Ask to renew licence" : r.licence === "pending" ? "Licence reviewer to verify" : r.bls ? "" : "Optional: encourage BLS";
      const lines = [header.map(cell).join(",")].concat(rows.map(r => (focus === "learning"
        ? [r.name, r.department, yes(r.bls), yes(r.acls), String(r.cpdSessions90d), r.courseProgress, r.cpdSessions90d === 0 ? "Invite to the next CPD session" : r.bls ? "" : "Optional: encourage BLS"]
        : [r.name, r.department, licenceText[r.licence], yes(r.bls), yes(r.acls), yes(r.onRotaNext14Days), ...(focus === "all" ? [String(r.cpdSessions90d), r.courseProgress] : []), licenceAction(r)]).map(cell).join(",")));
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="Follow-up-list-${institutionId}.csv"`);
      res.send("\uFEFF" + lines.join("\r\n"));
    } catch (e) {
      if (e instanceof TRPCError) return res.status(e.code === "FORBIDDEN" ? 403 : e.code === "NOT_FOUND" ? 404 : 500).json({ error: e.message });
      console.error("[readiness-brief] follow-up CSV failed:", e);
      if (!res.headersSent) res.status(500).json({ error: "List generation failed" });
    }
  });
}
