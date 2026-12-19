#!/usr/bin/env node
/**
 * Migration 0233 - Code Ready AHA eCard orders: one new table, no existing table changed. Idempotent.
 *
 * Run: pnpm run db:apply-0233
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0233] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyCardOrders (
    id INT NOT NULL AUTO_INCREMENT, userId INT NOT NULL, card ENUM('bls','acls','pals') NOT NULL,
    usd INT NOT NULL, amountKes INT NOT NULL, phoneNumber VARCHAR(20) NULL, checkoutRequestId VARCHAR(120) NULL,
    mpesaReceiptNumber VARCHAR(50) NULL, status ENUM('pending','completed','failed') NOT NULL DEFAULT 'pending',
    failureReason VARCHAR(500) NULL, issuedAt TIMESTAMP NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_card_orders_checkout_uq (checkoutRequestId), KEY cr_card_orders_user_idx (userId, card, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log("[0233] Code Ready eCard orders table ready.");
} finally {
  await conn.end();
}
