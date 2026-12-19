#!/usr/bin/env node
/**
 * Migration 0235 - "Done BLS elsewhere".
 *
 *  - enrollments.closedReason / doneElsewhereMonth / doneElsewhereRecordedBy: why and when an enrolment was closed
 *    because the learner did BLS outside Paeds Resus. Closed rows are enrollmentStatus='cancelled'.
 *  - marketingConsents: opt-in marketing consent with its date (Kenya Data Protection Act 2019).
 *
 * No data is changed or deleted. Idempotent: safe to re-run.
 *
 * Run: pnpm run db:apply-0235
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0235] DATABASE_URL is required.");
  process.exit(1);
}

const conn = await createMysqlConnection(databaseUrl, mysql);

async function columnExists(table, column) {
  const [rows] = await conn.query(
    "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1",
    [table, column],
  );
  return rows.length > 0;
}

async function tableExists(table) {
  const [rows] = await conn.query(
    "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1",
    [table],
  );
  return rows.length > 0;
}

try {
  if (!(await tableExists("enrollments"))) {
    console.error("[0235] enrollments table not found. Nothing to migrate.");
    process.exit(1);
  }

  const columns = [
    ["closedReason", "VARCHAR(40) NULL"],
    ["doneElsewhereMonth", "VARCHAR(7) NULL"],
    ["doneElsewhereRecordedBy", "ENUM('learner','admin') NULL"],
  ];
  for (const [name, definition] of columns) {
    if (await columnExists("enrollments", name)) {
      console.log(`[0235] enrollments.${name} already exists.`);
    } else {
      await conn.query(`ALTER TABLE enrollments ADD COLUMN \`${name}\` ${definition}`);
      console.log(`[0235] Added enrollments.${name}.`);
    }
  }

  if (await tableExists("marketingConsents")) {
    console.log("[0235] marketingConsents already exists.");
  } else {
    await conn.query(`CREATE TABLE marketingConsents (
      id INT AUTO_INCREMENT PRIMARY KEY,
      userId INT NOT NULL,
      listKey VARCHAR(40) NOT NULL,
      consentedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      source VARCHAR(64) NULL,
      withdrawnAt TIMESTAMP NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY marketingConsents_user_list_unique (userId, listKey)
    )`);
    console.log("[0235] Created marketingConsents.");
  }
  console.log("[0235] Done.");
} finally {
  await conn.end();
}
