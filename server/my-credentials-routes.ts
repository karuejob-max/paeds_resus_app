import type { Express, Request, Response } from "express";
import { ZipArchive } from "archiver";
import { desc, eq } from "drizzle-orm";
import { getDb } from "./db";
import { sdk } from "./_core/sdk";
import { enrollments, professionalCredentials } from "../drizzle/schema";
import { getCertificateForDownload, getCertificatesByUserId, hasCertificateDownloadFeedback } from "./certificates";
import { generateCertificatePDF, getCertificateFilenameSlug } from "./certificate-pdf";
import { computeCertificateExpiryDate } from "./lib/certificate-expiry";
import { storageGet } from "./storage";
import { credentialZipName } from "./lib/credential-zip-name";

/**
 * Owner-only ZIP of the professional evidence a user uploaded (licence, BLS/ACLS and other certificates).
 * Only the signed-in user's own rows are read; nothing is taken from the request.
 */
export function registerMyCredentialsRoutes(app: Express): void {
  app.get("/api/my-credentials.zip", async (req: Request, res: Response) => {
    let userId: number;
    try {
      userId = (await sdk.authenticateRequest(req)).id;
    } catch {
      return res.status(401).json({ error: "Please sign in to download your credentials." });
    }
    const db = await getDb();
    if (!db) return res.status(500).json({ error: "Database unavailable" });

    const rows = (await db.select().from(professionalCredentials).where(eq(professionalCredentials.userId, userId)).orderBy(desc(professionalCredentials.updatedAt)))
      .filter(row => row.evidenceKey);
    const certs = await getCertificatesByUserId(userId);
    const prework = await db
      .select({ id: enrollments.id, programType: enrollments.programType, video: enrollments.videoPreworkCertificateUrl, assessment: enrollments.precourseAssessmentCertificateUrl, screenshot: enrollments.precourseAssessmentScreenshotUrl })
      .from(enrollments)
      .where(eq(enrollments.userId, userId));
    const preworkFiles = prework.flatMap(row => ([
      ["Video prework certificate", row.video],
      ["Precourse self-assessment certificate", row.assessment],
      ["Precourse self-assessment score", row.screenshot],
    ] as const).filter(([, key]) => key).map(([label, key]) => ({ id: row.id, program: String(row.programType).toUpperCase(), label, key: key as string })));
    if (!rows.length && !certs.length && !preworkFiles.length) return res.status(404).json({ error: "You have no credentials on file yet." });

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="my-professional-credentials.zip"`);
    res.setHeader("Cache-Control", "private, no-store");
    const archive = new ZipArchive({ zlib: { level: 6 } });
    archive.on("error", (error: Error) => {
      console.error("[my-credentials] zip error", error);
      if (!res.headersSent) res.status(500).json({ error: "Could not build your download" });
      else res.end();
    });
    archive.pipe(res);

    const readFile = async (key: string) => {
      const url = /^https?:\/\//i.test(key) ? key : (await storageGet(key)).url;
      const file = await fetch(url);
      if (!file.ok) throw new Error(`status ${file.status}`);
      return Buffer.from(await file.arrayBuffer());
    };
    const used = new Set<string>();
    const skipped: string[] = [];
    const index: string[] = [];

    for (const row of rows) {
      try {
        const name = `Uploaded licences and certificates/${credentialZipName(row, used)}`;
        archive.append(await readFile(row.evidenceKey as string), { name });
        index.push(name);
      } catch (error) {
        console.error("[my-credentials] could not read a file", row.id, error);
        skipped.push(`${row.credentialType} (record ${row.id}): try again later`);
      }
    }

    for (const cert of certs) {
      if (!cert.certificateNumber) continue;
      try {
        // Same rule as the certificates page: the short feedback form comes before the first download.
        if (!(await hasCertificateDownloadFeedback(userId, cert.id))) {
          skipped.push(`${cert.courseTitle ?? cert.programType} certificate ${cert.certificateNumber}: open Certificates, download it once and answer the short feedback form, then download again`);
          continue;
        }
        const data = await getCertificateForDownload(cert.certificateNumber, userId);
        if (!data) continue;
        const issueDate = data.cert.issueDate ?? data.trainingDate;
        const pdf = await generateCertificatePDF({
          recipientName: data.recipientName,
          programType: data.cert.programType,
          trainingDate: data.trainingDate,
          issueDate,
          expiryDate: data.cert.expiryDate ?? computeCertificateExpiryDate(issueDate, data.cert.programType),
          instructorName: "Paeds Resus",
          certificateNumber: data.cert.certificateNumber ?? "",
          verificationCode: data.cert.verificationCode ?? data.cert.certificateNumber ?? "",
          ...(data.courseDisplayName ? { courseDisplayName: data.courseDisplayName } : {}),
        });
        const slug = getCertificateFilenameSlug(data.cert.programType, data.courseDisplayName);
        const name = `Paeds Resus certificates/${slug}-${data.cert.certificateNumber}.pdf`;
        archive.append(pdf, { name });
        index.push(name);
      } catch (error) {
        console.error("[my-credentials] could not build a certificate", cert.id, error);
        skipped.push(`${cert.courseTitle ?? cert.programType} certificate ${cert.certificateNumber}: try again later`);
      }
    }

    for (const file of preworkFiles) {
      try {
        const ext = file.key.match(/\.(pdf|png|jpe?g)(?:\?|$)/i)?.[1]?.toLowerCase() ?? "pdf";
        const base = `AHA eLearning prework/${file.program} ${file.label}`.replace(/[^a-zA-Z0-9 ._()/-]/g, "_");
        let unique = `${base}.${ext}`;
        for (let i = 2; used.has(unique); i++) unique = `${base} (${i}).${ext}`;
        used.add(unique);
        archive.append(await readFile(file.key), { name: unique });
        index.push(unique);
      } catch (error) {
        console.error("[my-credentials] could not read prework file", file.id, error);
        skipped.push(`${file.program} ${file.label}: try again later`);
      }
    }

    archive.append(
      [`My professional credentials, downloaded ${new Date().toISOString().slice(0, 10)}`, "", ...index.map(name => `- ${name}`), ...(skipped.length ? ["", "Not included:", ...skipped.map(line => `- ${line}`)] : [])].join("\n") + "\n",
      { name: "Contents.txt" }
    );
    await archive.finalize();
  });
}
