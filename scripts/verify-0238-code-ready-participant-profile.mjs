#!/usr/bin/env node
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0238-verify] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  const requiredTables = [
    "codeReadyParticipantProfiles",
    "codeReadyParticipantProfileRevisions",
    "codeReadyEnrolmentSnapshots",
  ];
  for (const table of requiredTables) {
    const [rows] = await conn.query("SHOW TABLES LIKE ?", [table]);
    if (!Array.isArray(rows) || rows.length !== 1) throw new Error(`Missing ${table}`);
  }
  const [attendanceColumns] = await conn.query("SHOW COLUMNS FROM codeReadyCommunityAttendance");
  const attendance = new Map(attendanceColumns.map(row => [row.Field, row.Type]));
  if (!attendance.has("attendanceAttributionKey") || !attendance.get("attributionSnapshotAvailability")?.includes("legacy_unavailable") || !attendance.get("attributionSource")?.includes("community_registration") || attendance.get("attributionSource")?.includes("paid_enrolment")) {
    throw new Error("Community attendance attributionSource is not restricted to community_registration/unresolved");
  }
  const [aclsColumns] = await conn.query("SHOW COLUMNS FROM acls_team_members");
  const acls = new Map(aclsColumns.map(row => [row.Field, row.Type]));
  if (!acls.has("paidEnrolmentSnapshotId") || !acls.has("attributionSnapshotAvailability")) throw new Error("Deterministic ACLS activity attribution columns missing");
  const [triggers] = await conn.query("SHOW TRIGGERS LIKE 'codeReadyParticipantProfileRevisions'");
  const triggerNames = new Set(triggers.map(row => row.Trigger));
  if (!triggerNames.has("cr_profile_revision_no_update") || !triggerNames.has("cr_profile_revision_no_delete")) throw new Error("Revision immutability triggers missing");
  const [ambiguous] = await conn.query("SELECT COUNT(*) AS n FROM codeReadyCommunityAttendance WHERE attributionSource = 'paid_enrolment'");
  if (Number(ambiguous[0]?.n ?? 0) !== 0) throw new Error("Ambiguous paid community attendance rows remain");
  console.log("[0238-verify] PASS: Gate 2 profile tables, community attribution restriction, and revision immutability are present.");
} finally {
  await conn.end();
}
