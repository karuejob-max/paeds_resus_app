#!/usr/bin/env node
/**
 * Read-only verifier for migration 0240.
 * It never creates, alters, or writes records.
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const conn = await createMysqlConnection(databaseUrl, mysql);

const requiredTables = {
  codeReadyCommunityProgrammeEnrollments: [
    "id", "programmeId", "sourceRegistrationId", "userId", "normalizedEmail", "timezone",
    "consentVersion", "consentedAt", "status", "cancelledAt", "cancellationReason", "createdAt", "updatedAt",
  ],
  codeReadyCommunityReminderDeliveries: [
    "id", "registrationId", "sessionId", "reminderType", "scheduledAt", "status", "leaseOwner",
    "leaseExpiresAt", "attemptCount", "providerMessageId", "lastErrorRedacted", "sentAt", "createdAt", "updatedAt",
  ],
};

try {
  const [registrationColumns] = await conn.query("SHOW COLUMNS FROM codeReadyCommunityRegistrations LIKE 'programmeEnrollmentId'");
  if (!Array.isArray(registrationColumns) || registrationColumns.length !== 1) {
    throw new Error("Missing codeReadyCommunityRegistrations.programmeEnrollmentId");
  }

  for (const [table, columns] of Object.entries(requiredTables)) {
    const [rows] = await conn.query(`SHOW COLUMNS FROM ${table}`);
    const actual = new Set((rows || []).map(row => row.Field));
    const missing = columns.filter(column => !actual.has(column));
    if (missing.length) throw new Error(`${table} missing columns: ${missing.join(", ")}`);
  }

  const [indexes] = await conn.query("SHOW INDEX FROM codeReadyCommunityProgrammeEnrollments");
  const [reminderIndexes] = await conn.query("SHOW INDEX FROM codeReadyCommunityReminderDeliveries");
  const indexNames = new Set([...(indexes || []), ...(reminderIndexes || [])].map(row => row.Key_name));
  for (const required of [
    "cr_community_programme_enrolment_source_uq",
    "cr_community_reminder_registration_type_uq",
  ]) {
    if (!indexNames.has(required)) throw new Error(`Missing required index ${required}`);
  }

  console.log(JSON.stringify({
    migration: "0240",
    status: "verified",
    readOnly: true,
    verifiedAt: new Date().toISOString(),
    tables: Object.keys(requiredTables),
    registrationLinkage: "present",
    requiredUniqueIndexes: "present",
  }, null, 2));
} finally {
  await conn.end();
}
