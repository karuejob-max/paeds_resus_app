import type { Express, Request, Response } from "express";
import { ZipArchive } from "archiver";
import { desc, eq } from "drizzle-orm";
import { getDb } from "./db";
import { sdk } from "./_core/sdk";
import { professionalCredentials } from "../drizzle/schema";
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
    if (!rows.length) return res.status(404).json({ error: "You have not uploaded any credential files yet." });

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

    const used = new Set<string>();
    const skipped: string[] = [];
    for (const row of rows) {
      try {
        const { url } = await storageGet(row.evidenceKey as string);
        const file = await fetch(url);
        if (!file.ok) throw new Error(`status ${file.status}`);
        archive.append(Buffer.from(await file.arrayBuffer()), { name: credentialZipName(row, used) });
      } catch (error) {
        console.error("[my-credentials] could not read a file", row.id, error);
        skipped.push(`${row.credentialType} (record ${row.id})`);
      }
    }
    if (skipped.length) archive.append(`These files could not be added. Try again later:\n${skipped.join("\n")}\n`, { name: "NOT INCLUDED.txt" });
    await archive.finalize();
  });
}
