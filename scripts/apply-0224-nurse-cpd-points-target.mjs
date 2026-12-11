#!/usr/bin/env node
/**
 * Migration 0224 — learning targets can be "CPD points per nurse" (NCK asks 20 a year).
 * Widens institutionLearningTargets.metricKey with 'nurse_cpd_points'. Idempotent.
 * The server also applies this at startup (server/lib/learning-targets-ddl.ts).
 *
 * Run: pnpm run db:apply-0224
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const KEYS = ["cpd_sessions", "cpd_attendance_rate", "cne_sessions", "clinical_cpd_sessions", "m_and_m_sessions", "life_support_completed", "course_phase_completion", "nurse_cpd_points"];
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0224] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  const [cols] = await conn.query("SHOW COLUMNS FROM institutionLearningTargets LIKE 'metricKey'");
  const type = String(cols[0]?.Type ?? "");
  if (KEYS.every(key => type.includes(`'${key}'`))) console.log("[0224] metricKey already up to date.");
  else {
    await conn.query(`ALTER TABLE institutionLearningTargets MODIFY COLUMN metricKey ENUM(${KEYS.map(k => `'${k}'`).join(",")}) NOT NULL`);
    console.log("[0224] metricKey widened with nurse_cpd_points.");
  }
} finally {
  await conn.end();
}
