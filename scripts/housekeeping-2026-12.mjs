// One-off housekeeping (Dec 2026). DRY RUN by default; pass --apply to write.
//  1. Previous-cohort interns who paid outside the platform: payment not required, enrolment withdrawn, profile closed.
//  2. UTL duties whose shift date has passed without an answer: marked ended (no notifications sent).
import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

const APPLY = process.argv.includes("--apply");
const PREVIOUS_COHORT_USER_IDS = (process.env.PREVIOUS_COHORT_USER_IDS ?? "220921,197426").split(",").map(Number);
const NOTE = "Previous intern cohort; paid outside the platform. Nothing is due and no action is needed.";
const c = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
console.log(APPLY ? "MODE: APPLY" : "MODE: dry run (add --apply to write)");

const [enr] = await c.query("SELECT e.id, e.userId, u.name, e.lifecycleStatus, e.paymentStatus FROM ierpProgramEnrollments e JOIN users u ON u.id=e.userId WHERE e.userId IN (?)", [PREVIOUS_COHORT_USER_IDS]);
const [prof] = await c.query("SELECT p.id, p.userId, u.name, p.status FROM ierpInternProfiles p JOIN users u ON u.id=p.userId WHERE p.userId IN (?)", [PREVIOUS_COHORT_USER_IDS]);
console.log("\n== Enrolments to close"); console.table(enr);
console.log("== Intern profiles to close"); console.table(prof);
const [[duties]] = await c.query("SELECT COUNT(*) AS n FROM shift_utl_rosters WHERE assignment_status='pending_acceptance' AND shift_date < CURDATE()");
console.log(`== Unanswered past UTL duties to end: ${duties.n}`);

if (APPLY) {
  const r1 = await c.query("UPDATE ierpProgramEnrollments SET paymentStatus='not_required', lifecycleStatus='withdrawn', updatedAt=NOW() WHERE userId IN (?) AND lifecycleStatus='active'", [PREVIOUS_COHORT_USER_IDS]);
  const r2 = await c.query("UPDATE ierpInternProfiles SET status='revoked', reviewReason=?, updatedAt=NOW() WHERE userId IN (?) AND status='pending'", [NOTE, PREVIOUS_COHORT_USER_IDS]);
  const r3 = await c.query("UPDATE shift_utl_rosters SET assignment_status='ended' WHERE assignment_status='pending_acceptance' AND shift_date < CURDATE()");
  console.log("\nApplied. Enrolments:", r1[0].affectedRows, "Profiles:", r2[0].affectedRows, "UTL duties ended:", r3[0].affectedRows);
}
await c.end();
