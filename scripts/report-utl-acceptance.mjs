// Read-only: are people accepting their UTL duties? Run on Render: node scripts/report-utl-acceptance.mjs
import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
const q = async (label, sql) => { const [rows] = await connection.query(sql); console.log(`\n== ${label}`); console.table(rows); };

await q("UTL duties by status", "SELECT assignment_status AS status, COUNT(*) AS n, MIN(shift_date) AS first_date, MAX(shift_date) AS last_date FROM shift_utl_rosters GROUP BY assignment_status");
await q("Past duties never answered (pending after the shift date)", "SELECT COUNT(*) AS n FROM shift_utl_rosters WHERE assignment_status='pending_acceptance' AND shift_date < CURDATE()");
await q("Answer speed (hours from assignment to accept)", "SELECT COUNT(*) AS accepted, ROUND(AVG(TIMESTAMPDIFF(HOUR, created_at, accepted_at)),1) AS avg_hours, ROUND(MAX(TIMESTAMPDIFF(HOUR, created_at, accepted_at)),1) AS max_hours FROM shift_utl_rosters WHERE accepted_at IS NOT NULL");
await q("Decline reasons", "SELECT COALESCE(NULLIF(decline_reason,''),'(none given)') AS reason, COUNT(*) AS n FROM shift_utl_rosters WHERE assignment_status='declined' GROUP BY 1 ORDER BY n DESC LIMIT 15");
await q("Who has not answered: assigned people by status", "SELECT assignment_status AS status, COUNT(DISTINCT utl_user_id) AS people FROM shift_utl_rosters GROUP BY assignment_status");
await q("Were they told? UTL notifications and whether they were read", "SELECT type, COUNT(*) AS sent, SUM(`read`=1) AS read_count, SUM(`read`=0) AS unread FROM inAppNotifications WHERE type IN ('utl_duty_from_rota','utl_duty_released') GROUP BY type");
await q("Assigned people with no login in 30 days", "SELECT COUNT(DISTINCT r.utl_user_id) AS people FROM shift_utl_rosters r JOIN users u ON u.id = r.utl_user_id WHERE r.assignment_status='pending_acceptance' AND (u.lastSignedIn IS NULL OR u.lastSignedIn < DATE_SUB(NOW(), INTERVAL 30 DAY))");
await q("Who holds the most UTL duties (check in-charges are not at the top)", "SELECT r.utl_user_id AS user_id, u.name, r.department_id, COUNT(*) AS duties, SUM(r.assignment_status='pending_acceptance') AS pending, SUM(r.assignment_status='active') AS accepted FROM shift_utl_rosters r JOIN users u ON u.id = r.utl_user_id GROUP BY r.utl_user_id, u.name, r.department_id ORDER BY duties DESC LIMIT 15");
await connection.end();
