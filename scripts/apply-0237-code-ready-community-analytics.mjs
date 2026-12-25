#!/usr/bin/env node
/**
 * Migration 0237 - Code Ready Community classification and conversion analytics.
 * Additive and idempotent. Preserves the original submitted category while
 * adding a canonical historical cadre snapshot and explicit interest state.
 *
 * Run: pnpm run db:apply-0237
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0237] DATABASE_URL is required.");
  process.exit(1);
}

const additions = [
  ["cadre", "VARCHAR(128) NULL"],
  ["cadreOther", "VARCHAR(128) NULL"],
  ["cadreTaxonomyVersion", "VARCHAR(32) NULL"],
  ["referralCode", "VARCHAR(120) NULL"],
  [
    "interestStatus",
    "ENUM('none','interested','enquiry','application') NOT NULL DEFAULT 'none'",
  ],
  ["interestAt", "TIMESTAMP NULL"],
  ["interestNote", "VARCHAR(500) NULL"],
];

const indexes = [
  ["cr_community_reg_cadre_idx", "(`cadre`, `createdAt`)"],
  ["cr_community_reg_interest_idx", "(`interestStatus`, `interestAt`)"],
];

const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  for (const [column, definition] of additions) {
    const [rows] = await conn.query("SHOW COLUMNS FROM ?? LIKE ?", [
      "codeReadyCommunityRegistrations",
      column,
    ]);
    if (!Array.isArray(rows) || rows.length === 0) {
      await conn.query(
        `ALTER TABLE \`codeReadyCommunityRegistrations\` ADD COLUMN \`${column}\` ${definition}`
      );
      console.log(`[0237] added ${column}.`);
    } else {
      console.log(`[0237] ${column} already exists.`);
    }
  }
  for (const [name, expression] of indexes) {
    const [rows] = await conn.query(
      "SHOW INDEX FROM ?? WHERE Key_name = ?",
      ["codeReadyCommunityRegistrations", name]
    );
    if (!Array.isArray(rows) || rows.length === 0) {
      await conn.query(
        `ALTER TABLE \`codeReadyCommunityRegistrations\` ADD INDEX \`${name}\` ${expression}`
      );
      console.log(`[0237] added ${name}.`);
    } else {
      console.log(`[0237] ${name} already exists.`);
    }
  }
} finally {
  await conn.end();
}
