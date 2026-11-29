import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

/**
 * We no longer collect patient names. This replaces any name already stored in `patients.name`
 * with a neutral label. Idempotent: rows already scrubbed are skipped. Not reversible by design.
 * Pass --dry-run to see how many rows would change.
 */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const dryRun = process.argv.includes("--dry-run");
const LABEL = "Name not collected";
const conn = await createMysqlConnection(url, mysql);
try {
  const [[{ pending }]] = await conn.query("SELECT COUNT(*) AS pending FROM `patients` WHERE `name` <> ?", [LABEL]);
  console.log(`[anonymise-patients] rows holding a name: ${pending}`);
  if (dryRun || Number(pending) === 0) {
    console.log(dryRun ? "[anonymise-patients] dry run, nothing changed" : "[anonymise-patients] nothing to do");
  } else {
    const [result] = await conn.query("UPDATE `patients` SET `name` = ? WHERE `name` <> ?", [LABEL, LABEL]);
    console.log(`[anonymise-patients] scrubbed ${result.affectedRows} rows`);
  }
} finally {
  await conn.end();
}
