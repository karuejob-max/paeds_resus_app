#!/usr/bin/env node
/**
 * Migration 0226 - Code Ready stage 2: payment ledger, enrolments, teams, team sessions and events.
 * Six new tables, no change to any existing table. Idempotent (CREATE TABLE IF NOT EXISTS).
 *
 * Run: pnpm run db:apply-0226
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const OPTS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
const TABLES = {
  codeReadyEnrollments: `CREATE TABLE IF NOT EXISTS codeReadyEnrollments (
    id INT NOT NULL AUTO_INCREMENT, userId INT NOT NULL, paidKes INT NOT NULL DEFAULT 0,
    source ENUM('direct','nerp','ierp','admin') NOT NULL DEFAULT 'direct', pendingTeamId INT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY code_ready_enrollments_user_uq (userId)
  ) ${OPTS}`,
  codeReadyPaymentEntries: `CREATE TABLE IF NOT EXISTS codeReadyPaymentEntries (
    id INT NOT NULL AUTO_INCREMENT, userId INT NOT NULL, amountKes INT NOT NULL,
    kind ENUM('mpesa','bank','cash','carried_over','admin_credit') NOT NULL, reference VARCHAR(120) NOT NULL,
    note VARCHAR(255) NULL, recordedByUserId INT NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY code_ready_payment_entries_ref_uq (reference), KEY code_ready_payment_entries_user_idx (userId)
  ) ${OPTS}`,
  codeReadyTeams: `CREATE TABLE IF NOT EXISTS codeReadyTeams (
    id INT NOT NULL AUTO_INCREMENT, code VARCHAR(8) NOT NULL, name VARCHAR(120) NOT NULL, organiserUserId INT NOT NULL,
    facilityName VARCHAR(255) NULL, wardName VARCHAR(160) NULL, county VARCHAR(80) NULL,
    mode ENUM('ward','open_local','open_online') NOT NULL DEFAULT 'ward', visibility ENUM('private','open') NOT NULL DEFAULT 'private',
    status ENUM('forming','closed') NOT NULL DEFAULT 'forming', handsOnLockedAt TIMESTAMP NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY code_ready_teams_code_uq (code), KEY code_ready_teams_visibility_idx (visibility, status)
  ) ${OPTS}`,
  codeReadyTeamMembers: `CREATE TABLE IF NOT EXISTS codeReadyTeamMembers (
    id INT NOT NULL AUTO_INCREMENT, teamId INT NOT NULL, userId INT NOT NULL, activeUserId INT NULL,
    status ENUM('active','moved','left') NOT NULL DEFAULT 'active', movedToTeamId INT NULL,
    joinedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, endedAt TIMESTAMP NULL,
    PRIMARY KEY (id), UNIQUE KEY code_ready_team_members_active_uq (activeUserId), KEY code_ready_team_members_team_idx (teamId, status)
  ) ${OPTS}`,
  codeReadyTeamSessions: `CREATE TABLE IF NOT EXISTS codeReadyTeamSessions (
    id INT NOT NULL AUTO_INCREMENT, teamId INT NOT NULL, scheduledFor TIMESTAMP NOT NULL, scenarioId VARCHAR(64) NULL, roomCode VARCHAR(8) NULL,
    status ENUM('scheduled','open','cancelled') NOT NULL DEFAULT 'scheduled', createdByUserId INT NOT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY code_ready_team_sessions_team_idx (teamId, scheduledFor), UNIQUE KEY code_ready_team_sessions_room_uq (roomCode)
  ) ${OPTS}`,
  codeReadyEvents: `CREATE TABLE IF NOT EXISTS codeReadyEvents (
    id INT NOT NULL AUTO_INCREMENT, teamId INT NULL, userId INT NULL, kind VARCHAR(40) NOT NULL, detail VARCHAR(500) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY code_ready_events_team_idx (teamId, createdAt)
  ) ${OPTS}`,
};

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0226] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  for (const [name, ddl] of Object.entries(TABLES)) {
    const [rows] = await conn.query("SHOW TABLES LIKE ?", [name]);
    if (Array.isArray(rows) && rows.length) {
      console.log(`[0226] ${name} already exists.`);
      continue;
    }
    await conn.query(ddl);
    console.log(`[0226] created ${name}.`);
  }
} finally {
  await conn.end();
}
