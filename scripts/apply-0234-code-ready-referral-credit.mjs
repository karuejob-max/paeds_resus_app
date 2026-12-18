#!/usr/bin/env node
/**
 * Migration 0234 - Code Ready colleague credit: adds the 'referral_credit' kind to the payment ledger. No table is
 * created or dropped. Idempotent.
 *
 * Run: pnpm run db:apply-0234
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0234] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  const [rows] = await conn.query(
    "SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'codeReadyPaymentEntries' AND COLUMN_NAME = 'kind'",
  );
  if (!rows.length) {
    console.error("[0234] codeReadyPaymentEntries.kind not found. Apply migration 0226 first.");
    process.exit(1);
  }
  if (String(rows[0].t).includes("referral_credit")) {
    console.log("[0234] referral_credit already in the ledger kinds.");
  } else {
    await conn.query("ALTER TABLE codeReadyPaymentEntries MODIFY kind ENUM('mpesa','bank','cash','carried_over','admin_credit','referral_credit') NOT NULL");
    console.log("[0234] Added referral_credit to the ledger kinds.");
  }
} finally {
  await conn.end();
}
