#!/usr/bin/env node
/**
 * Migration 0239 - Code Ready Community Option B foundation.
 *
 * Additive and idempotent. This file is an implementation artifact only and
 * must not be executed against production without separate approval.
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const O = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
const conn = await createMysqlConnection(databaseUrl, mysql);

const columns = [
  ["locationType", "ENUM('kenya','international') NOT NULL DEFAULT 'kenya'"],
  ["country", "VARCHAR(120) NOT NULL DEFAULT 'Kenya'"],
  ["emailVerificationStatus", "ENUM('pending','verified','superseded','legacy_unverified') NOT NULL DEFAULT 'legacy_unverified'"],
  ["emailVerifiedAt", "TIMESTAMP NULL"],
  ["emailVerificationVersion", "INT NOT NULL DEFAULT 1"],
  ["calendarDeliveryGeneration", "INT NOT NULL DEFAULT 0"],
];
const sessionColumns = [["learningObjectives", "TEXT NULL"]];

const tables = {
  codeReadyCommunityEmailIdentities: `CREATE TABLE IF NOT EXISTS codeReadyCommunityEmailIdentities (
    id BIGINT NOT NULL AUTO_INCREMENT, registrationId INT NOT NULL, identityVersion INT NOT NULL,
    normalizedEmail VARCHAR(320) NOT NULL, emailHmac VARCHAR(128) NOT NULL, verifiedAt TIMESTAMP NOT NULL,
    deliveryGeneration INT NOT NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_email_identity_version_uq (registrationId, identityVersion),
    UNIQUE KEY cr_community_email_identity_generation_uq (registrationId, deliveryGeneration),
    KEY cr_community_email_identity_registration_idx (registrationId, createdAt)
  ) ${O}`,
  codeReadyCommunityEmailIdentityEvents: `CREATE TABLE IF NOT EXISTS codeReadyCommunityEmailIdentityEvents (
    id BIGINT NOT NULL AUTO_INCREMENT, emailIdentityId BIGINT NOT NULL,
    eventType ENUM('verified','superseded','revoked','redaction_approved') NOT NULL,
    occurredAt TIMESTAMP NOT NULL, actorUserId INT NULL, reason VARCHAR(500) NULL,
    metadataRedacted TEXT NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY cr_community_email_identity_event_idx (emailIdentityId, occurredAt)
  ) ${O}`,
  codeReadyCommunityEmailVerificationChallenges: `CREATE TABLE IF NOT EXISTS codeReadyCommunityEmailVerificationChallenges (
    id BIGINT NOT NULL AUTO_INCREMENT, registrationId INT NOT NULL, emailVersion INT NOT NULL,
    emailHmac VARCHAR(128) NOT NULL, tokenHash VARCHAR(128) NOT NULL,
    status ENUM('pending','consumed','expired','superseded','revoked') NOT NULL DEFAULT 'pending',
    expiresAt TIMESTAMP NOT NULL, consumedAt TIMESTAMP NULL, requestedIpHmac VARCHAR(128) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_email_challenge_token_uq (tokenHash),
    KEY cr_community_email_challenge_lookup_idx (registrationId, emailVersion, status),
    KEY cr_community_email_challenge_expiry_idx (expiresAt, status)
  ) ${O}`,
  codeReadyCommunityCalendarMappings: `CREATE TABLE IF NOT EXISTS codeReadyCommunityCalendarMappings (
    id BIGINT NOT NULL AUTO_INCREMENT, sessionId INT NOT NULL, mappingVersion INT NOT NULL, isCurrent TINYINT NOT NULL DEFAULT 1,
    calendarId VARCHAR(255) NOT NULL, calendarEventId VARCHAR(255) NOT NULL, expectedMeetCode VARCHAR(64) NOT NULL,
    expectedStartsAt TIMESTAMP NOT NULL, expectedEndsAt TIMESTAMP NULL,
    verificationStatus ENUM('pending','verified','mismatch','disabled') NOT NULL DEFAULT 'pending',
    verifiedAt TIMESTAMP NULL, verifiedByUserId INT NULL, changedByUserId INT NULL, changeReason VARCHAR(500) NULL,
    previousMappingId BIGINT NULL, lastVerifiedEventEtag VARCHAR(255) NULL, lastErrorCode VARCHAR(128) NULL,
    lastErrorMessageRedacted VARCHAR(1000) NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_calendar_mapping_version_uq (sessionId, mappingVersion),
    KEY cr_community_calendar_mapping_current_idx (sessionId, isCurrent)
  ) ${O}`,
  codeReadyCommunityCalendarInvitations: `CREATE TABLE IF NOT EXISTS codeReadyCommunityCalendarInvitations (
    id BIGINT NOT NULL AUTO_INCREMENT, registrationId INT NOT NULL, sessionId INT NOT NULL, deliveryGeneration INT NOT NULL,
    emailIdentityId BIGINT NOT NULL, recipientEmailHmac VARCHAR(128) NOT NULL, calendarId VARCHAR(255) NOT NULL,
    calendarEventId VARCHAR(255) NOT NULL, mappingId BIGINT NOT NULL,
    status ENUM('pending','processing','invited','confirmed_by_readback','failed_retryable','failed_permanent','blocked_manual_review','cancelled','superseded') NOT NULL DEFAULT 'pending',
    leaseOwner VARCHAR(128) NULL, leaseExpiresAt TIMESTAMP NULL, lastHeartbeatAt TIMESTAMP NULL, attemptCount INT NOT NULL DEFAULT 0,
    nextAttemptAt TIMESTAMP NULL, providerEventEtag VARCHAR(255) NULL, providerAttendeeResponse VARCHAR(64) NULL,
    lastProviderRequestId VARCHAR(255) NULL, lastErrorCode VARCHAR(128) NULL, lastErrorMessageRedacted VARCHAR(1000) NULL,
    firstAttemptAt TIMESTAMP NULL, lastAttemptAt TIMESTAMP NULL, invitedAt TIMESTAMP NULL,
    providerMutationStartedAt TIMESTAMP NULL, providerMutationCompletedAt TIMESTAMP NULL,
    providerMutationOutcome ENUM('not_submitted','succeeded','failed','unknown','succeeded_after_cancel','succeeded_after_identity_supersession','succeeded_after_mapping_change') NULL,
    completionDisposition ENUM('normal','late_external_success','late_external_failure','ambiguous_readback') NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_calendar_delivery_uq (registrationId, deliveryGeneration),
    KEY cr_community_calendar_delivery_status_idx (status, nextAttemptAt), KEY cr_community_calendar_delivery_lease_idx (status, leaseExpiresAt)
  ) ${O}`,
  codeReadyCommunityProviderSideEffects: `CREATE TABLE IF NOT EXISTS codeReadyCommunityProviderSideEffects (
    id BIGINT NOT NULL AUTO_INCREMENT, deliveryId BIGINT NOT NULL, registrationId INT NOT NULL, sessionId INT NOT NULL,
    deliveryGeneration INT NOT NULL, emailIdentityId BIGINT NOT NULL, mappingId BIGINT NOT NULL,
    leaseOwnerAtSubmission VARCHAR(128) NOT NULL, operationKey VARCHAR(255) NOT NULL, providerRequestId VARCHAR(255) NULL,
    submittedAt TIMESTAMP NOT NULL, completedAt TIMESTAMP NULL,
    outcome ENUM('submitted','succeeded','failed','unknown','succeeded_after_cancel','succeeded_after_identity_supersession','succeeded_after_mapping_change') NOT NULL,
    reconciliationDeadlineAt TIMESTAMP NULL, readbackAttemptCount INT NOT NULL DEFAULT 0, readbackConfirmed TINYINT NOT NULL DEFAULT 0,
    redactedProviderError VARCHAR(1000) NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_provider_operation_uq (operationKey), KEY cr_community_provider_delivery_idx (deliveryId, outcome)
  ) ${O}`,
  codeReadyCommunityEmailVerificationOutbox: `CREATE TABLE IF NOT EXISTS codeReadyCommunityEmailVerificationOutbox (
    id BIGINT NOT NULL AUTO_INCREMENT, challengeId BIGINT NOT NULL, registrationId INT NOT NULL,
    recipientEmailHmac VARCHAR(128) NOT NULL, tokenCiphertext VARCHAR(512) NOT NULL, templateId VARCHAR(120) NOT NULL,
    status ENUM('pending','processing','sent','failed_retryable','failed_permanent','cancelled') NOT NULL DEFAULT 'pending',
    leaseOwner VARCHAR(128) NULL, leaseExpiresAt TIMESTAMP NULL, attemptCount INT NOT NULL DEFAULT 0,
    nextAttemptAt TIMESTAMP NULL, providerMessageId VARCHAR(255) NULL, lastErrorRedacted VARCHAR(1000) NULL,
    sentAt TIMESTAMP NULL, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_email_outbox_challenge_uq (challengeId),
    KEY cr_community_email_outbox_status_idx (status, nextAttemptAt), KEY cr_community_email_outbox_lease_idx (status, leaseExpiresAt)
  ) ${O}`,
  codeReadyCommunityCertificates: `CREATE TABLE IF NOT EXISTS codeReadyCommunityCertificates (
    id BIGINT NOT NULL AUTO_INCREMENT, registrationId INT NOT NULL, sessionId INT NOT NULL,
    certificateNumber VARCHAR(120) NOT NULL, verificationCode VARCHAR(128) NOT NULL,
    downloadTokenHash VARCHAR(128) NOT NULL, cpdPoints VARCHAR(16) NOT NULL DEFAULT '1.0',
    issuedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, emailedAt TIMESTAMP NULL,
    revokedAt TIMESTAMP NULL, revokedReason VARCHAR(500) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_community_certificate_registration_uq (registrationId),
    UNIQUE KEY cr_community_certificate_number_uq (certificateNumber),
    UNIQUE KEY cr_community_certificate_verification_uq (verificationCode),
    UNIQUE KEY cr_community_certificate_token_uq (downloadTokenHash),
    KEY cr_community_certificate_session_idx (sessionId, issuedAt)
  ) ${O}`,
};

try {
  for (const [name, ddl] of Object.entries(tables)) await conn.query(ddl);
  for (const [name, ddl] of sessionColumns) {
    const [rows] = await conn.query("SHOW COLUMNS FROM codeReadyCommunitySessions LIKE ?", [name]);
    if (!Array.isArray(rows) || rows.length === 0) {
      await conn.query(`ALTER TABLE codeReadyCommunitySessions ADD COLUMN \`${name}\` ${ddl}`);
    }
  }
  for (const [name, ddl] of columns) {
    const [rows] = await conn.query("SHOW COLUMNS FROM codeReadyCommunityRegistrations LIKE ?", [name]);
    if (!Array.isArray(rows) || rows.length === 0) {
      await conn.query(`ALTER TABLE codeReadyCommunityRegistrations ADD COLUMN ${name} ${ddl}`);
    }
  }
  console.log("[0239] Option B foundation migration completed.");
} finally {
  await conn.end();
}
