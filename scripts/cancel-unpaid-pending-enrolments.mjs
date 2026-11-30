import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

/**
 * Cancels (reversibly) active enrolments that are still paymentStatus=pending and have NO completed payment,
 * and closes their pending payment rows. Never touches an enrolment that has any completed payment.
 * Dry run unless --apply is passed. Prints ids/counts only.
 * Usage: node scripts/cancel-unpaid-pending-enrolments.mjs [--apply] [--program=bls]
 */
const apply = process.argv.includes("--apply");
const program = process.argv.find(a => a.startsWith("--program="))?.split("=")[1];
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const conn = await createMysqlConnection(url, mysql);
const reason = "Cancelled by platform owner: bulk enrolment was never paid for (payment failed) and is not expected.";

try {
  const rows = (await conn.query(
    `SELECT e.id FROM enrollments e
      WHERE e.paymentStatus = 'pending' AND e.enrollmentStatus = 'active'
        ${program ? "AND e.programType = ?" : ""}
        AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.enrollmentId = e.id AND p.status = 'completed')`,
    program ? [program] : [],
  ))[0];
  const ids = rows.map(r => r.id);
  console.log(`${apply ? "APPLY" : "DRY RUN"}: ${ids.length} unpaid pending enrolments${ids.length ? " ids=" + ids.join(",") : ""}`);
  if (apply && ids.length) {
    const [p] = await conn.query(`UPDATE payments SET status='cancelled', updatedAt=NOW() WHERE enrollmentId IN (?) AND status='pending'`, [ids]);
    const [e] = await conn.query(
      `UPDATE enrollments SET enrollmentStatus='cancelled', cancelledAt=NOW(), cancellationReason=?, updatedAt=NOW()
        WHERE id IN (?) AND paymentStatus='pending' AND enrollmentStatus='active'`,
      [reason, ids],
    );
    console.log(`payments closed: ${p.affectedRows}; enrolments cancelled: ${e.affectedRows}`);
  }
} finally {
  await conn.end();
}
