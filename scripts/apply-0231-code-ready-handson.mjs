#!/usr/bin/env node
/**
 * Migration 0231 - Code Ready hands-on days: three new tables, no existing table changed. Idempotent.
 *
 * Run: pnpm run db:apply-0231
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0231] DATABASE_URL is required.");
  process.exit(1);
}
const options = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyHandsOnDays (
    id INT NOT NULL AUTO_INCREMENT, teamId INT NOT NULL, requestedByUserId INT NOT NULL,
    preferredDate VARCHAR(10) NULL, requestNote VARCHAR(500) NULL, venue VARCHAR(255) NULL,
    status ENUM('requested','scheduled','completed','cancelled') NOT NULL DEFAULT 'requested',
    scheduledFor TIMESTAMP NULL, instructorUserId INT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY cr_days_team_idx (teamId), KEY cr_days_instructor_idx (instructorUserId)
  ) ${options}`);
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyHandsOnResults (
    id INT NOT NULL AUTO_INCREMENT, dayId INT NOT NULL, userId INT NOT NULL,
    blsMarks TEXT NULL, aclsMarks TEXT NULL, checklistVersions VARCHAR(64) NULL, videoKey VARCHAR(512) NULL,
    assessorId INT NULL, signedOffAt TIMESTAMP NULL, payoutKes INT NULL, payoutPaidAt TIMESTAMP NULL,
    PRIMARY KEY (id), UNIQUE KEY cr_results_day_user_uq (dayId, userId)
  ) ${options}`);
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyDayReviews (
    id INT NOT NULL AUTO_INCREMENT, dayId INT NOT NULL, instructorUserId INT NOT NULL, reviewerId INT NOT NULL,
    outcome ENUM('pass','fail') NOT NULL, note VARCHAR(1000) NULL, liftedAt TIMESTAMP NULL, liftedByUserId INT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_reviews_day_uq (dayId)
  ) ${options}`);
  console.log("[0231] Code Ready hands-on tables ready.");
} finally {
  await conn.end();
}
