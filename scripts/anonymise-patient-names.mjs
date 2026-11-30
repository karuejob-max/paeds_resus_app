import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

/**
 * We no longer collect patient or child names. This replaces any name already stored with a neutral label:
 *   patients.name, clinicalReferrals.patientName (NOT NULL), parentSafeTruthSubmissions.childName (nullable -> NULL).
 * Idempotent: rows already scrubbed are skipped. Not reversible by design.
 * Pass --dry-run to see how many rows would change.
 */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const dryRun = process.argv.includes("--dry-run");
const LABEL = "Name not collected";
const targets = [
  { table: "patients", column: "name", set: "?", params: [LABEL], where: "`name` <> ?" },
  { table: "clinicalReferrals", column: "patientName", set: "?", params: [LABEL], where: "`patientName` <> ?" },
  { table: "parentSafeTruthSubmissions", column: "childName", set: "NULL", params: [], where: "`childName` IS NOT NULL" },
];
const conn = await createMysqlConnection(url, mysql);
try {
  for (const t of targets) {
    const whereParams = t.where.includes("?") ? [LABEL] : [];
    const [[{ pending }]] = await conn.query(`SELECT COUNT(*) AS pending FROM \`${t.table}\` WHERE ${t.where}`, whereParams);
    console.log(`[anonymise] ${t.table}.${t.column}: rows holding a name: ${pending}`);
    if (!dryRun && Number(pending) > 0) {
      const [result] = await conn.query(`UPDATE \`${t.table}\` SET \`${t.column}\` = ${t.set} WHERE ${t.where}`, [...t.params, ...whereParams]);
      console.log(`[anonymise] ${t.table}: scrubbed ${result.affectedRows} rows`);
    }
  }
  if (dryRun) console.log("[anonymise] dry run, nothing changed");
} finally {
  await conn.end();
}
