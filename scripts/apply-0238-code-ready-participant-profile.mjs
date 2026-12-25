#!/usr/bin/env node
/**
 * Migration 0238 - Code Ready participant profile Gate 2.
 * Additive and idempotent. It does not backfill ambiguous historical records,
 * rewrite existing payment data, or create institutional membership.
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0238] DATABASE_URL is required.");
  process.exit(1);
}
const OPTS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";

async function hasTable(conn, table) {
  const [rows] = await conn.query("SHOW TABLES LIKE ?", [table]);
  return Array.isArray(rows) && rows.length > 0;
}
async function hasColumn(conn, table, column) {
  const [rows] = await conn.query("SHOW COLUMNS FROM ?? LIKE ?", [table, column]);
  return Array.isArray(rows) && rows.length > 0;
}
async function addColumn(conn, table, column, definition) {
  if (!(await hasColumn(conn, table, column))) {
    await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`[0238] added ${table}.${column}`);
  }
}
async function columnType(conn, table, column) {
  const [rows] = await conn.query("SHOW COLUMNS FROM ?? LIKE ?", [table, column]);
  return Array.isArray(rows) && rows[0] ? String(rows[0].Type) : null;
}
async function addIndex(conn, table, name, expression, unique = false) {
  const [rows] = await conn.query("SHOW INDEX FROM ?? WHERE Key_name = ?", [table, name]);
  if (!Array.isArray(rows) || rows.length === 0) {
    await conn.query(`ALTER TABLE \`${table}\` ADD ${unique ? "UNIQUE " : ""}INDEX \`${name}\` ${expression}`);
    console.log(`[0238] added ${table}.${name}`);
  }
}

const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyParticipantProfiles (
    id BIGINT NOT NULL AUTO_INCREMENT, userId INT NOT NULL, cadre VARCHAR(128) NULL,
    cadreOther VARCHAR(128) NULL, cadreTaxonomyVersion VARCHAR(32) NULL, county VARCHAR(120) NULL,
    affiliationStatus ENUM('not_provided','not_affiliated','self_declared') NOT NULL DEFAULT 'not_provided',
    kmhflFacilityId INT NULL, affiliationLabel VARCHAR(255) NULL, profileVersion INT NOT NULL DEFAULT 1,
    lastConfirmedAt TIMESTAMP NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_participant_profile_user_uq (userId),
    KEY cr_participant_profile_county_idx (county, updatedAt), KEY cr_participant_profile_cadre_idx (cadre, updatedAt),
    KEY cr_participant_profile_facility_idx (kmhflFacilityId, updatedAt)
  ) ${OPTS}`);
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyParticipantProfileRevisions (
    id BIGINT NOT NULL AUTO_INCREMENT, profileId BIGINT NOT NULL, userId INT NOT NULL, revisionNumber INT NOT NULL,
    changeSource ENUM('community_claim','paid_enrolment','profile_edit','admin_correction') NOT NULL,
    actorUserId INT NULL, cadre VARCHAR(128) NULL, cadreOther VARCHAR(128) NULL, cadreTaxonomyVersion VARCHAR(32) NULL,
    county VARCHAR(120) NULL, affiliationStatus ENUM('not_provided','not_affiliated','self_declared') NOT NULL DEFAULT 'not_provided',
    kmhflFacilityId INT NULL, affiliationLabel VARCHAR(255) NULL, previousRevisionId BIGINT NULL, idempotencyKey VARCHAR(128) NULL,
    changeReason VARCHAR(500) NULL, confirmedAt TIMESTAMP NOT NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_profile_revision_number_uq (profileId, revisionNumber),
    KEY cr_profile_revision_user_idx (userId, confirmedAt), UNIQUE KEY cr_profile_revision_idempotency_uq (idempotencyKey)
  ) ${OPTS}`);
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyEnrolmentSnapshots (
    id BIGINT NOT NULL AUTO_INCREMENT, codeReadyEnrollmentId INT NOT NULL, userId INT NOT NULL,
    snapshotType ENUM('initial_enrolment','profile_refresh','admin_correction') NOT NULL,
    sourceRoute ENUM('community_claim','direct_paid','returning_participant') NOT NULL,
    sourceCommunityRegistrationId INT NULL, profileRevisionId BIGINT NULL, cadre VARCHAR(128) NULL,
    cadreOther VARCHAR(128) NULL, cadreTaxonomyVersion VARCHAR(32) NULL, county VARCHAR(120) NULL,
    affiliationStatus ENUM('not_provided','not_affiliated','self_declared') NOT NULL DEFAULT 'not_provided',
    affiliationLabel VARCHAR(255) NULL, kmhflFacilityId INT NULL, facilityNameSnapshot VARCHAR(255) NULL,
    facilityCodeSnapshot VARCHAR(64) NULL, facilityCountySnapshot VARCHAR(120) NULL, confirmedByUserId INT NOT NULL,
    confirmedAt TIMESTAMP NOT NULL, snapshotVersion VARCHAR(32) NOT NULL DEFAULT 'code-ready-profile-v1',
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (id),
    KEY cr_enrolment_snapshot_enrollment_idx (codeReadyEnrollmentId, confirmedAt),
    KEY cr_enrolment_snapshot_user_idx (userId, confirmedAt)
  ) ${OPTS}`);

  await addColumn(conn, "codeReadyParticipantProfileRevisions", "idempotencyKey", "VARCHAR(128) NULL");
  await addIndex(conn, "codeReadyParticipantProfileRevisions", "cr_profile_revision_idempotency_uq", "(`idempotencyKey`)", true);

  if (await hasTable(conn, "codeReadyCommunityRegistrations")) {
    const registrationColumns = [
      ["kmhflFacilityId", "INT NULL"], ["facilityNameSnapshot", "VARCHAR(255) NULL"],
      ["facilityCodeSnapshot", "VARCHAR(64) NULL"], ["facilityCountySnapshot", "VARCHAR(120) NULL"],
      ["affiliationStatusSnapshot", "ENUM('not_provided','not_affiliated','self_declared') NOT NULL DEFAULT 'not_provided'"],
      ["affiliationLabelSnapshot", "VARCHAR(255) NULL"],
      ["profileSource", "ENUM('guest_registration','claimed_profile_review') NOT NULL DEFAULT 'guest_registration'"],
      ["snapshotVersion", "VARCHAR(32) NOT NULL DEFAULT 'code-ready-profile-v1'"],
    ];
    for (const [column, definition] of registrationColumns) await addColumn(conn, "codeReadyCommunityRegistrations", column, definition);
  }
  if (await hasTable(conn, "codeReadyCommunityAttendance")) {
    const attendanceColumns = [
      ["participantUserIdAtAttendance", "INT NULL"], ["cadreSnapshotAtAttendance", "VARCHAR(128) NULL"],
      ["cadreOtherSnapshotAtAttendance", "VARCHAR(128) NULL"], ["cadreTaxonomyVersionAtAttendance", "VARCHAR(32) NULL"],
      ["countySnapshotAtAttendance", "VARCHAR(120) NULL"],
      ["affiliationStatusAtAttendance", "ENUM('not_provided','not_affiliated','self_declared') NOT NULL DEFAULT 'not_provided'"],
      ["facilityNameAtAttendance", "VARCHAR(255) NULL"], ["facilityCodeAtAttendance", "VARCHAR(64) NULL"],
      ["facilityCountyAtAttendance", "VARCHAR(120) NULL"], ["kmhflFacilityIdAtAttendance", "INT NULL"],
      ["affiliationLabelAtAttendance", "VARCHAR(255) NULL"],
      ["attributionSource", "ENUM('community_registration','unresolved') NOT NULL DEFAULT 'community_registration'"],
      ["attributionSnapshotAvailability", "ENUM('available','legacy_unavailable') NOT NULL DEFAULT 'legacy_unavailable'"],
      ["attributionSourceId", "BIGINT NULL"], ["snapshotVersion", "VARCHAR(32) NOT NULL DEFAULT 'code-ready-profile-v1'"],
      ["attributedAt", "TIMESTAMP NULL"], ["attendanceAttributionKey", "VARCHAR(128) NULL"],
    ];
    for (const [column, definition] of attendanceColumns) await addColumn(conn, "codeReadyCommunityAttendance", column, definition);
    const attendanceAttributionType = await columnType(conn, "codeReadyCommunityAttendance", "attributionSource");
    if (attendanceAttributionType?.includes("paid_enrolment")) {
      const [ambiguous] = await conn.query("SELECT COUNT(*) AS n FROM codeReadyCommunityAttendance WHERE attributionSource = 'paid_enrolment'");
      if (Number(ambiguous[0]?.n ?? 0) > 0) {
        throw new Error("[0238] Refusing to rewrite paid_enrolment community attendance rows; resolve them explicitly first.");
      }
      await conn.query("ALTER TABLE codeReadyCommunityAttendance MODIFY attributionSource ENUM('community_registration','unresolved') NOT NULL DEFAULT 'community_registration'");
    }
    await addIndex(conn, "codeReadyCommunityAttendance", "cr_community_attendance_attr_key_uq", "(`attendanceAttributionKey`)", true);
  }

  if (await hasTable(conn, "codeReadyHandsOnResults")) {
    const paidActivityColumns = [
      ["paidEnrolmentSnapshotId", "BIGINT NULL"], ["attributionSnapshotAvailability", "ENUM('available','legacy_unavailable') NOT NULL DEFAULT 'legacy_unavailable'"], ["attributionResolution", "ENUM('resolved','unresolved') NOT NULL DEFAULT 'unresolved'"],
      ["attributionSource", "ENUM('paid_enrolment','unresolved') NOT NULL DEFAULT 'unresolved'"],
      ["cadreSnapshotAtActivity", "VARCHAR(128) NULL"], ["cadreOtherSnapshotAtActivity", "VARCHAR(128) NULL"],
      ["cadreTaxonomyVersionAtActivity", "VARCHAR(32) NULL"], ["countySnapshotAtActivity", "VARCHAR(120) NULL"],
      ["affiliationStatusAtActivity", "ENUM('not_provided','not_affiliated','self_declared') NOT NULL DEFAULT 'not_provided'"],
      ["facilityNameAtActivity", "VARCHAR(255) NULL"], ["facilityCodeAtActivity", "VARCHAR(64) NULL"],
      ["facilityCountyAtActivity", "VARCHAR(120) NULL"], ["kmhflFacilityIdAtActivity", "INT NULL"],
      ["affiliationLabelAtActivity", "VARCHAR(255) NULL"], ["snapshotVersion", "VARCHAR(32) NOT NULL DEFAULT 'code-ready-profile-v1'"],
      ["attributedAt", "TIMESTAMP NULL"], ["activityAttributionKey", "VARCHAR(160) NULL"],
    ];
    for (const [column, definition] of paidActivityColumns) await addColumn(conn, "codeReadyHandsOnResults", column, definition);
    await addIndex(conn, "codeReadyHandsOnResults", "cr_handson_activity_attr_key_uq", "(`activityAttributionKey`)", true);
  }

  // ACLS participant-to-room activity is required for paid simulation attribution.
  // Create the exact current table shape when absent; never silently skip it.
  await conn.query(`CREATE TABLE IF NOT EXISTS acls_team_members (
    id INT NOT NULL AUTO_INCREMENT, room_id INT NOT NULL, user_id INT NOT NULL, role VARCHAR(40) NOT NULL,
    joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY acls_team_members_user (room_id, user_id), UNIQUE KEY acls_team_members_role (room_id, role)
  ) ${OPTS}`);
  for (const [column, definition] of [
    ["paidEnrolmentSnapshotId", "BIGINT NULL"], ["attributionSnapshotAvailability", "ENUM('available','legacy_unavailable') NOT NULL DEFAULT 'legacy_unavailable'"],
    ["attributionResolution", "ENUM('resolved','unresolved') NOT NULL DEFAULT 'unresolved'"],
    ["attributionSource", "ENUM('paid_enrolment','unresolved') NOT NULL DEFAULT 'unresolved'"],
    ["snapshotVersion", "VARCHAR(32) NOT NULL DEFAULT 'code-ready-profile-v1'"], ["activityAttributionKey", "VARCHAR(160) NULL"],
  ]) await addColumn(conn, "acls_team_members", column, definition);
  await addIndex(conn, "acls_team_members", "acls_team_members_attr_key_uq", "(`activityAttributionKey`)", true);

  // Application-facing immutability guard; corrections are appended as new revisions.
  await conn.query(`DROP TRIGGER IF EXISTS cr_profile_revision_no_update`);
  await conn.query(`CREATE TRIGGER cr_profile_revision_no_update BEFORE UPDATE ON codeReadyParticipantProfileRevisions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Profile revisions are append-only'`);
  await conn.query(`DROP TRIGGER IF EXISTS cr_profile_revision_no_delete`);
  await conn.query(`CREATE TRIGGER cr_profile_revision_no_delete BEFORE DELETE ON codeReadyParticipantProfileRevisions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Profile revisions are append-only'`);
  console.log("[0238] Gate 2 participant profile migration complete.");
} finally {
  await conn.end();
}
