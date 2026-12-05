// Read-only marketing report: signups and paying users by first-touch source and campaign.
import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

const c = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
const q = async (label, sql) => { const [rows] = await c.query(sql); console.log(`\n== ${label}`); console.table(rows); };
await q("Signups tracked", "SELECT COUNT(*) AS tracked, MIN(created_at) AS since FROM user_acquisition");
await q("By source and medium (30 days) with paying users", "SELECT a.source, a.medium, COUNT(*) AS signups, SUM(EXISTS(SELECT 1 FROM payments p WHERE p.userId=a.user_id)) AS paid FROM user_acquisition a WHERE a.created_at > DATE_SUB(NOW(), INTERVAL 30 DAY) GROUP BY a.source, a.medium ORDER BY signups DESC LIMIT 20");
await q("By campaign (30 days)", "SELECT a.campaign, COUNT(*) AS signups, SUM(EXISTS(SELECT 1 FROM payments p WHERE p.userId=a.user_id)) AS paid FROM user_acquisition a WHERE a.campaign<>'' AND a.created_at > DATE_SUB(NOW(), INTERVAL 30 DAY) GROUP BY a.campaign ORDER BY signups DESC LIMIT 20");
await q("Top landing pages", "SELECT landing, COUNT(*) AS signups FROM user_acquisition GROUP BY landing ORDER BY signups DESC LIMIT 10");
await c.end();
