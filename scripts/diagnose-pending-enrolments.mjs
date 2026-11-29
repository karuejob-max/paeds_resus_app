import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

/**
 * READ-ONLY diagnostic: why are enrolments still `pending` after 48 h?
 * Prints counts and enrolment/payment IDs only (no names, emails, phone numbers, secrets).
 * Usage: node scripts/diagnose-pending-enrolments.mjs [hours=48]
 */
const hours = Number(process.argv[2] ?? 48);
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const conn = await createMysqlConnection(url, mysql);
const q = async (sql, params = []) => (await conn.query(sql, params))[0];
const ids = rows => rows.map(r => r.id).join(",");

try {
  const pending = await q(
    `SELECT e.id, e.userId, e.programType, e.createdAt, e.amountPaid,
            (SELECT COUNT(*) FROM payments p WHERE p.enrollmentId = e.id) AS paymentRows,
            (SELECT COUNT(*) FROM payments p WHERE p.enrollmentId = e.id AND p.status = 'completed') AS completedRows,
            (SELECT COUNT(*) FROM payments p WHERE p.enrollmentId = e.id AND p.status = 'pending') AS pendingRows,
            (SELECT COUNT(*) FROM payments p WHERE p.enrollmentId = e.id AND p.status IN ('failed','cancelled')) AS failedRows
       FROM enrollments e
      WHERE e.paymentStatus = 'pending' AND e.enrollmentStatus = 'active'
        AND e.createdAt < (NOW() - INTERVAL ? HOUR)`,
    [hours],
  );
  console.log(`\n== Active enrolments with paymentStatus=pending older than ${hours}h: ${pending.length}`);
  const count = (label, rows) => console.log(`${label}: ${rows.length}${rows.length ? "  ids=" + ids(rows) : ""}`);

  const byProgram = {};
  for (const r of pending) byProgram[r.programType] = (byProgram[r.programType] ?? 0) + 1;
  console.log("by programType:", JSON.stringify(byProgram));

  count("A. a COMPLETED payment row exists (paid but enrolment not settled)", pending.filter(r => r.completedRows > 0));
  count("B. only PENDING payment rows (STK sent, no confirmation recorded)", pending.filter(r => r.completedRows === 0 && r.pendingRows > 0));
  count("C. only FAILED/CANCELLED payment rows", pending.filter(r => r.completedRows === 0 && r.pendingRows === 0 && r.failedRows > 0));
  count("D. NO payment row at all (never reached payment)", pending.filter(r => r.paymentRows === 0));

  console.log("\n== Bulk-style clusters (same programType, created within the same minute, 3+ enrolments)");
  const clusters = await q(
    `SELECT e.programType, DATE_FORMAT(e.createdAt, '%Y-%m-%d %H:%i') AS minute, COUNT(*) AS n, MIN(e.id) AS firstId, GROUP_CONCAT(e.id ORDER BY e.id) AS enrolmentIds
       FROM enrollments e
      WHERE e.paymentStatus = 'pending' AND e.enrollmentStatus = 'active' AND e.createdAt < (NOW() - INTERVAL ? HOUR)
      GROUP BY e.programType, minute HAVING n >= 3 ORDER BY minute`,
    [hours],
  );
  for (const c of clusters) {
    const [pay] = await q(
      `SELECT id, status, amount, transactionId IS NOT NULL AS hasTxn, mpesaReceiptNumber IS NOT NULL AS hasReceipt, createdAt FROM payments WHERE enrollmentId = ? ORDER BY id DESC LIMIT 1`,
      [c.firstId],
    );
    console.log(`${c.minute} ${c.programType} n=${c.n} firstEnrolment=${c.firstId} firstPayment=${pay ? `#${pay.id} ${pay.status} KES ${pay.amount / 100} receipt=${pay.hasReceipt ? "yes" : "no"}` : "none"}\n   enrolments: ${c.enrolmentIds}`);
  }

  console.log("\n== Completed payments whose enrolment is still pending (any age)");
  const orphans = await q(
    `SELECT p.id, p.enrollmentId, p.amount, p.paymentMethod, p.createdAt
       FROM payments p JOIN enrollments e ON e.id = p.enrollmentId
      WHERE p.status = 'completed' AND e.paymentStatus = 'pending'`,
  );
  console.log(`count=${orphans.length}`);
  for (const o of orphans) console.log(`payment #${o.id} enrolment ${o.enrollmentId} KES ${o.amount / 100} ${o.paymentMethod} ${new Date(o.createdAt).toISOString()}`);

  console.log("\n== Duplicate M-Pesa receipts / transaction ids among payments");
  const dupReceipts = await q(`SELECT mpesaReceiptNumber AS k, COUNT(*) AS n FROM payments WHERE mpesaReceiptNumber IS NOT NULL GROUP BY mpesaReceiptNumber HAVING n > 1`);
  console.log(`duplicate receipts: ${dupReceipts.length}`);
  const dupTxn = await q(`SELECT COUNT(*) AS n FROM (SELECT transactionId FROM payments WHERE transactionId IS NOT NULL GROUP BY transactionId HAVING COUNT(*) > 1) t`);
  console.log(`duplicate transaction ids: ${dupTxn[0].n}`);

  console.log("\n(nothing was changed)");
} finally {
  await conn.end();
}
