#!/usr/bin/env node
/**
 * Migration 0232 - Code Ready teams point at one facility (codeReadyTeams.facilityId). Idempotent.
 * Run BEFORE the code that reads the column is deployed.
 *
 * Run: pnpm run db:apply-0232
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0232] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  const [columns] = await conn.query("SHOW COLUMNS FROM codeReadyTeams LIKE 'facilityId'");
  if (!columns.length) await conn.query("ALTER TABLE codeReadyTeams ADD COLUMN facilityId INT NULL");
  console.log("[0232] codeReadyTeams.facilityId ready.");
} finally {
  await conn.end();
}
