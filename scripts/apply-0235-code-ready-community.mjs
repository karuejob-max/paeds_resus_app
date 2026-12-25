#!/usr/bin/env node
/**
 * Migration 0235 - National Code Ready Simulation Community.
 * Additive and idempotent: community programmes, materialized sessions, guest
 * registrations/claims, attendance transitions, Meet history, and audit history.
 * Existing Code Ready, CPD/IERS, payment/referral and notification semantics are unchanged.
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
const OPTS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
const tables = {
  codeReadyCommunityProgrammes: `CREATE TABLE IF NOT EXISTS codeReadyCommunityProgrammes (
    id INT NOT NULL AUTO_INCREMENT, slug VARCHAR(120) NOT NULL, name VARCHAR(255) NOT NULL,
    description TEXT NULL, status ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
    recurrenceFrequency ENUM('none','weekly','monthly') NOT NULL DEFAULT 'none', recurrenceInterval INT NOT NULL DEFAULT 1,
    recurrenceWeekday TINYINT NULL, recurrenceDayOfMonth TINYINT NULL, timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',
    startsOn DATE NULL, endsOn DATE NULL, createdByUserId INT NOT NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_programme_slug_uq (slug), KEY cr_community_programme_status_idx (status)
  ) ${OPTS}`,
  codeReadyCommunitySessions: `CREATE TABLE IF NOT EXISTS codeReadyCommunitySessions (
    id INT NOT NULL AUTO_INCREMENT, programmeId INT NOT NULL, occurrenceKey VARCHAR(80) NOT NULL, topic VARCHAR(255) NULL, description TEXT NULL,
    startsAt TIMESTAMP NOT NULL, endsAt TIMESTAMP NULL, status ENUM('scheduled','cancelled','completed') NOT NULL DEFAULT 'scheduled',
    capacity INT NULL, facilitatorUserId INT NULL, meetUrl VARCHAR(512) NULL, meetUpdatedAt TIMESTAMP NULL, meetUpdatedByUserId INT NULL,
    createdByUserId INT NOT NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_session_occurrence_uq (programmeId, occurrenceKey), KEY cr_community_session_public_idx (status, startsAt), KEY cr_community_session_programme_idx (programmeId, startsAt)
  ) ${OPTS}`,
  codeReadyCommunityMeetHistory: `CREATE TABLE IF NOT EXISTS codeReadyCommunityMeetHistory (
    id INT NOT NULL AUTO_INCREMENT, sessionId INT NOT NULL, meetUrl VARCHAR(512) NULL, changedByUserId INT NOT NULL,
    changedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, reason VARCHAR(255) NULL,
    PRIMARY KEY (id), KEY cr_community_meet_history_session_idx (sessionId, changedAt)
  ) ${OPTS}`,
  codeReadyCommunityRegistrations: `CREATE TABLE IF NOT EXISTS codeReadyCommunityRegistrations (
    id INT NOT NULL AUTO_INCREMENT, sessionId INT NOT NULL, userId INT NULL, fullName VARCHAR(255) NOT NULL,
    professionalCategory VARCHAR(120) NOT NULL, county VARCHAR(120) NOT NULL, institution VARCHAR(255) NULL, promotionalConsent TINYINT NOT NULL DEFAULT 0,
    email VARCHAR(320) NULL, phone VARCHAR(32) NULL, normalizedEmail VARCHAR(320) NULL, normalizedPhone VARCHAR(32) NULL,
    campaignSource VARCHAR(120) NULL, campaignMedium VARCHAR(120) NULL, campaignName VARCHAR(160) NULL, campaignTerm VARCHAR(160) NULL, campaignContent VARCHAR(160) NULL,
    status ENUM('registered','cancelled') NOT NULL DEFAULT 'registered', claimedAt TIMESTAMP NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_reg_email_uq (sessionId, normalizedEmail), UNIQUE KEY cr_community_reg_phone_uq (sessionId, normalizedPhone),
    KEY cr_community_reg_user_idx (userId, createdAt), KEY cr_community_reg_session_idx (sessionId, status)
  ) ${OPTS}`,
  codeReadyCommunityAttendance: `CREATE TABLE IF NOT EXISTS codeReadyCommunityAttendance (
    id INT NOT NULL AUTO_INCREMENT, registrationId INT NOT NULL, state ENUM('registered','checked_in','attended','no_show','cancelled') NOT NULL DEFAULT 'registered',
    changedByUserId INT NULL, note VARCHAR(500) NULL, changedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_attendance_reg_uq (registrationId), KEY cr_community_attendance_state_idx (state, changedAt)
  ) ${OPTS}`,
  codeReadyCommunityAttendanceHistory: `CREATE TABLE IF NOT EXISTS codeReadyCommunityAttendanceHistory (
    id INT NOT NULL AUTO_INCREMENT, registrationId INT NOT NULL, fromState VARCHAR(32) NULL, toState VARCHAR(32) NOT NULL,
    changedByUserId INT NULL, note VARCHAR(500) NULL, changedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY cr_community_att_hist_reg_idx (registrationId, changedAt)
  ) ${OPTS}`,
  codeReadyCommunityAccountClaims: `CREATE TABLE IF NOT EXISTS codeReadyCommunityAccountClaims (
    id INT NOT NULL AUTO_INCREMENT, registrationId INT NOT NULL, userId INT NOT NULL, evidenceType ENUM('email','phone') NOT NULL,
    evidenceValue VARCHAR(320) NOT NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_claim_registration_uq (registrationId), KEY cr_community_claim_user_idx (userId, createdAt)
  ) ${OPTS}`,
};
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  for (const [name, ddl] of Object.entries(tables)) {
    const [rows] = await conn.query("SHOW TABLES LIKE ?", [name]);
    if (Array.isArray(rows) && rows.length)
      console.log(`[0235] ${name} already exists.`);
    else {
      await conn.query(ddl);
      console.log(`[0235] created ${name}.`);
    }
  }
  const additiveColumns = [
    ["codeReadyCommunitySessions", "topic", "VARCHAR(255) NULL"],
    ["codeReadyCommunitySessions", "description", "TEXT NULL"],
    ["codeReadyCommunitySessions", "facilitatorUserId", "INT NULL"],
    [
      "codeReadyCommunityRegistrations",
      "professionalCategory",
      "VARCHAR(120) NOT NULL DEFAULT 'Other'",
    ],
    [
      "codeReadyCommunityRegistrations",
      "county",
      "VARCHAR(120) NOT NULL DEFAULT 'Not provided'",
    ],
    ["codeReadyCommunityRegistrations", "institution", "VARCHAR(255) NULL"],
    [
      "codeReadyCommunityRegistrations",
      "promotionalConsent",
      "TINYINT NOT NULL DEFAULT 0",
    ],
  ];
  for (const [table, column, definition] of additiveColumns) {
    const [columns] = await conn.query("SHOW COLUMNS FROM ?? LIKE ?", [
      table,
      column,
    ]);
    if (!Array.isArray(columns) || columns.length === 0) {
      await conn.query(
        `ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`
      );
      console.log(`[0235] added ${table}.${column}.`);
    }
  }
} finally {
  await conn.end();
}
