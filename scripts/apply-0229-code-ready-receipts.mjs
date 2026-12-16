#!/usr/bin/env node
/**
 * Migration 0229 - lets paymentThanks record Code Ready receipts: adds 'codeready' to the source list. Existing
 * rows are unchanged. Idempotent.
 *
 * Run: pnpm run db:apply-0229
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0229] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  const [rows] = await conn.query(
    "SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'paymentThanks' AND COLUMN_NAME = 'source'",
  );
  if (!rows.length) {
    console.log("[0229] paymentThanks does not exist yet; the server creates it with 'codeready' on start.");
  } else if (String(rows[0].t).includes("'codeready'")) {
    console.log("[0229] already applied.");
  } else {
    await conn.query("ALTER TABLE paymentThanks MODIFY source ENUM('payments','ierp','codeready') NOT NULL");
    console.log("[0229] paymentThanks.source now includes 'codeready'.");
  }
} finally {
  await conn.end();
}
