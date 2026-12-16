#!/usr/bin/env node
/**
 * Migration 0230 - ResusPass check codes: one new table, no existing table changed. Idempotent.
 *
 * Run: pnpm run db:apply-0230
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0230] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS resusPasses (
    id INT NOT NULL AUTO_INCREMENT, userId INT NOT NULL, code VARCHAR(64) NOT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY resus_passes_user_uq (userId), UNIQUE KEY resus_passes_code_uq (code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log("[0230] resusPasses ready.");
} finally {
  await conn.end();
}
