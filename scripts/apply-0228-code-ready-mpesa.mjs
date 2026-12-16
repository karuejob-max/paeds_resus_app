#!/usr/bin/env node
/**
 * Migration 0228 - Code Ready checkout: one new table of M-Pesa requests. No existing table changed. Idempotent.
 *
 * Run: pnpm run db:apply-0228
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0228] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyMpesaPayments (
    id INT NOT NULL AUTO_INCREMENT, userId INT NOT NULL, amountKes INT NOT NULL, checkoutRequestId VARCHAR(120) NULL,
    phoneNumber VARCHAR(20) NULL, mpesaReceiptNumber VARCHAR(50) NULL,
    status ENUM('pending','completed','failed') NOT NULL DEFAULT 'pending', failureReason VARCHAR(500) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY code_ready_mpesa_checkout_uq (checkoutRequestId), KEY code_ready_mpesa_user_idx (userId, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log("[0228] codeReadyMpesaPayments ready.");
} finally {
  await conn.end();
}
