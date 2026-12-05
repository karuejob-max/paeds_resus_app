// Read-only: do intern profiles match the current cohort (internship started 1 July 2026, pathway runs one year)?
import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

const EXPECTED = process.env.EXPECTED_COMMENCEMENT ?? "2026-07-01";
const c = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
const q = async (label, sql, params = []) => { const [rows] = await c.query(sql, params); console.log(`\n== ${label}`); console.table(rows); };
const eat = "DATE(DATE_ADD(p.effectiveCommencementDate, INTERVAL 3 HOUR))";
await q("Intern profiles by commencement date (EAT) and status", `SELECT ${eat} AS commenced, p.status, COUNT(*) AS n FROM ierpInternProfiles p GROUP BY commenced, p.status ORDER BY commenced`);
await q(`Profiles that do NOT match the cohort start (${EXPECTED})`, `SELECT p.userId, u.name, ${eat} AS commenced, DATE_ADD(${eat}, INTERVAL 1 YEAR) AS pathway_ends, p.status FROM ierpInternProfiles p JOIN users u ON u.id = p.userId WHERE ${eat} <> ? ORDER BY commenced LIMIT 60`, [EXPECTED]);
await c.end();
