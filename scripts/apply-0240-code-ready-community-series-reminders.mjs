#!/usr/bin/env node
/**
 * Migration 0240 - Code Ready Community programme enrolment and reminders.
 * Additive and idempotent. Apply separately after review; it is not run by this change.
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const O = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
const conn = await createMysqlConnection(databaseUrl, mysql);

try {
  const [columnRows] = await conn.query("SHOW COLUMNS FROM codeReadyCommunityRegistrations LIKE 'programmeEnrollmentId'");
  if (!Array.isArray(columnRows) || columnRows.length === 0) {
    await conn.query("ALTER TABLE codeReadyCommunityRegistrations ADD COLUMN programmeEnrollmentId BIGINT NULL, ADD KEY cr_community_reg_programme_enrolment_idx (programmeEnrollmentId)");
  }
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyCommunityProgrammeEnrollments (
    id BIGINT NOT NULL AUTO_INCREMENT,
    programmeId INT NOT NULL,
    sourceRegistrationId INT NOT NULL,
    userId INT NULL,
    normalizedEmail VARCHAR(320) NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',
    consentVersion VARCHAR(32) NOT NULL,
    consentedAt TIMESTAMP NOT NULL,
    status ENUM('pending_verification','active','paused','cancelled','completed') NOT NULL DEFAULT 'pending_verification',
    cancelledAt TIMESTAMP NULL,
    cancellationReason VARCHAR(500) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY cr_community_programme_enrolment_source_uq (sourceRegistrationId),
    KEY cr_community_programme_enrolment_user_idx (userId, programmeId, status),
    KEY cr_community_programme_enrolment_email_idx (normalizedEmail, programmeId, status)
  ) ${O}`);
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyCommunityReminderDeliveries (
    id BIGINT NOT NULL AUTO_INCREMENT,
    registrationId INT NOT NULL,
    sessionId INT NOT NULL,
    reminderType ENUM('24h','1h','30m','start') NOT NULL,
    scheduledAt TIMESTAMP NOT NULL,
    status ENUM('pending','processing','sent','failed_retryable','failed_permanent','cancelled') NOT NULL DEFAULT 'pending',
    leaseOwner VARCHAR(128) NULL,
    leaseExpiresAt TIMESTAMP NULL,
    attemptCount INT NOT NULL DEFAULT 0,
    providerMessageId VARCHAR(255) NULL,
    lastErrorRedacted VARCHAR(1000) NULL,
    sentAt TIMESTAMP NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY cr_community_reminder_registration_type_uq (registrationId, reminderType),
    KEY cr_community_reminder_due_idx (status, scheduledAt),
    KEY cr_community_reminder_lease_idx (status, leaseExpiresAt)
  ) ${O}`);
  console.log("[0240] Code Ready Community series/reminder migration completed.");
} finally {
  await conn.end();
}
