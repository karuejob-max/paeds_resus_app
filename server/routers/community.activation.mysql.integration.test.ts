// @vitest-environment node
import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import mysql from "mysql2/promise";
import { communityRouter } from "./community";
import {
  APPROVED_PROGRAMME,
  APPROVED_SESSION_MANIFEST,
} from "./community";
import { closeDb } from "../db";

const databaseUrl = process.env.COMMUNITY_ACTIVATION_MYSQL_URL;
const enabled = Boolean(databaseUrl);
const suite = enabled ? describe : describe.skip;

type Pool = mysql.Pool;
type Connection = mysql.Connection;

function caller() {
  return communityRouter.createCaller({
    user: { id: 1, role: "admin" },
    req: { headers: {} },
  } as any);
}

async function connectionId(connection: Connection) {
  const [rows] = await connection.query<any[]>("SELECT CONNECTION_ID() AS id");
  return Number(rows[0].id);
}

async function waitForPublicationSessionLockAttempt(
  connection: Connection,
  database: string,
  excludedThread: number,
  timeoutMs = 5000
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [rows] = await connection.query<any[]>(
      `SELECT processlist.ID AS thread_id
       FROM information_schema.PROCESSLIST processlist
       WHERE processlist.DB = ?
         AND processlist.ID <> ?
         AND processlist.COMMAND <> 'Sleep'
         AND LOWER(COALESCE(processlist.INFO, '')) LIKE '%codereadycommunitysessions%'
         AND LOWER(COALESCE(processlist.INFO, '')) LIKE '%for update%'
       LIMIT 1`,
      [database, excludedThread]
    );
    if (rows[0]) return Number(rows[0].thread_id);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error("Timed out waiting for the publication transaction to reach its session-lock query");
}

async function waitForWriterProgrammeLockAttempt(
  connection: Connection,
  database: string,
  excludedThread: number,
  secondExcludedThread?: number,
  timeoutMs = 5000
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [rows] = await connection.query<any[]>(
      `SELECT processlist.ID AS thread_id
       FROM information_schema.PROCESSLIST processlist
       WHERE processlist.DB = ?
         AND processlist.ID <> ?
         AND processlist.COMMAND <> 'Sleep'
         AND (? IS NULL OR processlist.ID <> ?)
         AND LOWER(COALESCE(processlist.INFO, '')) LIKE '%codereadycommunityprogrammes%'
         LIMIT 1`,
      [database, excludedThread, secondExcludedThread ?? null, secondExcludedThread ?? null]
    );
    if (rows[0]) return Number(rows[0].thread_id);
    const [lockQueries] = await connection.query<any[]>(
      `SELECT processlist.ID AS thread_id
       FROM information_schema.PROCESSLIST processlist
       WHERE processlist.DB = ?
         AND processlist.ID <> ?
         AND processlist.COMMAND <> 'Sleep'
         AND (? IS NULL OR processlist.ID <> ?)
         AND LOWER(COALESCE(processlist.INFO, '')) LIKE '%for update%'
       LIMIT 1`,
      [database, excludedThread, secondExcludedThread ?? null, secondExcludedThread ?? null]
    );
    if (lockQueries[0]) return Number(lockQueries[0].thread_id);
    const [waits] = await connection.query<any[]>(
      `SELECT
         waiting_trx.trx_mysql_thread_id AS waiting_thread,
         blocking_trx.trx_mysql_thread_id AS blocking_thread
       FROM information_schema.innodb_lock_waits waits
       JOIN information_schema.innodb_trx waiting_trx
         ON waiting_trx.trx_id = waits.requesting_trx_id
       JOIN information_schema.innodb_trx blocking_trx
         ON blocking_trx.trx_id = waits.blocking_trx_id
       WHERE blocking_trx.trx_mysql_thread_id = ?
       LIMIT 1`,
      [excludedThread]
    );
    if (waits[0]) return Number(waits[0].waiting_thread);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error("Timed out waiting for the writer transaction to reach its parent-lock query");
}

async function readSession(pool: Pool, id: number) {
  const [rows] = await pool.query<any[]>(
    "SELECT programmeId, topic, meetUrl FROM codeReadyCommunitySessions WHERE id = ?",
    [id]
  );
  return rows[0];
}

suite("Code Ready activation route-level MySQL concurrency", () => {
  let pool: Pool;
  let dbName: string;
  let activationId: number;
  let sessionId: number;
  let otherProgrammeId: number;
  let probe: Connection;

  beforeAll(async () => {
    if (!databaseUrl) return;
    await closeDb();
    const url = new URL(databaseUrl);
    const admin = await mysql.createConnection({
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      multipleStatements: true,
    });
    dbName = `cr_activation_test_${process.pid}_${Date.now()}`;
    await admin.query(`CREATE DATABASE \`${dbName}\``);
    await admin.end();
    pool = mysql.createPool({
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: dbName,
      connectionLimit: 12,
      multipleStatements: true,
    });
    probe = await mysql.createConnection({
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: dbName,
    });
    await pool.query(`
      CREATE TABLE codeReadyCommunityProgrammes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        slug VARCHAR(120) NOT NULL UNIQUE,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        status ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
        recurrenceFrequency ENUM('none','weekly','monthly') NOT NULL DEFAULT 'none',
        recurrenceInterval INT NOT NULL DEFAULT 1,
        recurrenceWeekday INT,
        recurrenceDayOfMonth INT,
        timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',
        startsOn DATE,
        endsOn DATE,
        createdByUserId INT NOT NULL,
        createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      );
      CREATE TABLE codeReadyCommunitySessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        programmeId INT NOT NULL,
        occurrenceKey VARCHAR(80) NOT NULL,
        topic VARCHAR(255),
        description TEXT,
        startsAt TIMESTAMP NOT NULL,
        endsAt TIMESTAMP NULL,
        status ENUM('scheduled','cancelled','completed') NOT NULL DEFAULT 'scheduled',
        capacity INT NULL,
        facilitatorUserId INT NULL,
        meetUrl VARCHAR(512),
        meetUpdatedAt TIMESTAMP NULL,
        meetUpdatedByUserId INT NULL,
        createdByUserId INT NOT NULL,
        createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY session_occurrence (programmeId, occurrenceKey),
        KEY session_programme (programmeId)
      );
      CREATE TABLE codeReadyCommunityMeetHistory (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sessionId INT NOT NULL,
        meetUrl VARCHAR(512),
        changedByUserId INT NOT NULL,
        changedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        reason VARCHAR(255)
      );
      CREATE TABLE adminAuditLog (
        id INT AUTO_INCREMENT PRIMARY KEY,
        adminUserId INT NOT NULL,
        procedurePath VARCHAR(255) NOT NULL,
        inputSummary TEXT NULL,
        createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS adminAuditLog (
        id INT AUTO_INCREMENT PRIMARY KEY,
        adminUserId INT NOT NULL,
        procedurePath VARCHAR(255) NOT NULL,
        inputSummary TEXT NULL,
        createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    const [fixtureTables] = await pool.query<any[]>(
      "SHOW TABLES LIKE 'adminAuditLog'"
    );
    expect(fixtureTables).toHaveLength(1);
    process.env.DATABASE_URL = `${databaseUrl.replace(/\/$/, "")}/${dbName}`;
    const [programmeResult] = await pool.query<any>(
      `INSERT INTO codeReadyCommunityProgrammes
       (slug,name,description,status,recurrenceFrequency,recurrenceInterval,timezone,startsOn,endsOn,createdByUserId)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [APPROVED_PROGRAMME.slug, APPROVED_PROGRAMME.name, APPROVED_PROGRAMME.description, "draft", "none", 1, APPROVED_PROGRAMME.timezone, APPROVED_PROGRAMME.startsOn, APPROVED_PROGRAMME.endsOn, 1]
    );
    activationId = Number(programmeResult.insertId);
    const [otherResult] = await pool.query<any>(
      `INSERT INTO codeReadyCommunityProgrammes
       (slug,name,description,status,recurrenceFrequency,recurrenceInterval,timezone,startsOn,endsOn,createdByUserId)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      ["other-test-programme", "Other test programme", null, "draft", "none", 1, "Africa/Nairobi", "2027-02-01", "2027-02-01", 1]
    );
    otherProgrammeId = Number(otherResult.insertId);
    for (const [occurrenceKey, topic, startsAt, endsAt] of APPROVED_SESSION_MANIFEST) {
      const [result] = await pool.query<any>(
        `INSERT INTO codeReadyCommunitySessions
         (programmeId,occurrenceKey,topic,startsAt,endsAt,status,capacity,facilitatorUserId,meetUrl,createdByUserId)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [activationId, occurrenceKey, topic, new Date(startsAt), new Date(endsAt), "scheduled", null, null, `https://meet.google.com/test-${occurrenceKey}`, 1]
      );
      if (!sessionId) sessionId = Number(result.insertId);
    }
  });

  beforeEach(async () => {
    if (!pool) return;
    await pool.query("UPDATE codeReadyCommunityProgrammes SET status = 'draft' WHERE id IN (?, ?)", [activationId, otherProgrammeId]);
    await pool.query(
      "UPDATE codeReadyCommunitySessions SET programmeId = ?, topic = ?, meetUrl = ? WHERE id = ?",
      [activationId, APPROVED_SESSION_MANIFEST[0][1], `https://meet.google.com/test-${APPROVED_SESSION_MANIFEST[0][0]}`, sessionId]
    );
  });

  afterAll(async () => {
    if (!pool) return;
    await probe?.end();
    await pool.end();
    await closeDb();
    const url = new URL(databaseUrl!);
    const admin = await mysql.createConnection({ host: url.hostname, port: Number(url.port || 3306), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), multipleStatements: true });
    await admin.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
    await admin.end();
  });

  async function publishWhileWriterWaits(writer: () => Promise<unknown>) {
    const sessionHolder = await pool.getConnection();
    let publication: Promise<unknown> | undefined;
    let pendingWriter: Promise<unknown> | undefined;
    let holderReleased = false;
    try {
      await sessionHolder.beginTransaction();
      await sessionHolder.query("SELECT id FROM codeReadyCommunitySessions WHERE id = ? FOR UPDATE", [sessionId]);
      const holderThread = await connectionId(sessionHolder);

      const readiness = await caller().adminProgrammeActivationReadiness({ programmeId: activationId });
      expect(readiness.canPublish).toBe(true);
      publication = caller().adminPublishProgramme({
        programmeId: activationId,
        confirmation: true,
        fingerprint: readiness.fingerprint!,
      });
      void publication.catch(() => {});
      const publicationThread = await waitForPublicationSessionLockAttempt(
        probe,
        dbName,
        holderThread
      );

      pendingWriter = writer();
      void pendingWriter.catch(() => {});
      const writerThread = await waitForWriterProgrammeLockAttempt(
        probe,
        dbName,
        publicationThread,
        holderThread
      );
      expect(writerThread).toBeGreaterThan(0);

      await sessionHolder.commit();
      sessionHolder.release();
      holderReleased = true;
      await expect(publication).resolves.toMatchObject({ success: true, programmeId: activationId });
      let writerError: any;
      try {
        await pendingWriter;
      } catch (error) {
        writerError = error;
      }
      expect(writerError).toMatchObject({ code: "CONFLICT" });

      const [programmeRows] = await pool.query<any[]>("SELECT status FROM codeReadyCommunityProgrammes WHERE id = ?", [activationId]);
      expect(programmeRows[0].status).toBe("published");
    } catch (error) {
      if (!holderReleased) {
        await sessionHolder.rollback().catch(() => {});
        sessionHolder.release();
      }
      await Promise.allSettled([publication, pendingWriter].filter(Boolean) as Promise<unknown>[]);
      throw error;
    }
  }

  it("uses the actual publication mutation and blocks Meet URL update after it commits", async () => {
    await publishWhileWriterWaits(() => caller().adminUpdateMeet({ sessionId, meetUrl: "https://meet.google.com/after-publish", reason: "race" }));
    const [rows] = await pool.query<any[]>("SELECT meetUrl FROM codeReadyCommunitySessions WHERE id = ?", [sessionId]);
    expect(rows[0].meetUrl).not.toBe("https://meet.google.com/after-publish");
    const [history] = await pool.query<any[]>("SELECT COUNT(*) AS count FROM codeReadyCommunityMeetHistory WHERE sessionId = ?", [sessionId]);
    expect(Number(history[0].count)).toBe(0);
  });

  it("uses the actual publication mutation and blocks session update after it commits", async () => {
    await publishWhileWriterWaits(() => caller().adminUpdateSession({ id: sessionId, programmeId: activationId, occurrenceKey: APPROVED_SESSION_MANIFEST[0][0], topic: "changed", startsAt: new Date(APPROVED_SESSION_MANIFEST[0][2]), endsAt: new Date(APPROVED_SESSION_MANIFEST[0][3]) }));
    expect((await readSession(pool, sessionId)).topic).toBe(APPROVED_SESSION_MANIFEST[0][1]);
  });

  it("uses the actual publication mutation and blocks a concurrent session move after it commits", async () => {
    await publishWhileWriterWaits(() => caller().adminUpdateSession({ id: sessionId, programmeId: otherProgrammeId, occurrenceKey: APPROVED_SESSION_MANIFEST[0][0], topic: "move", startsAt: new Date(APPROVED_SESSION_MANIFEST[0][2]), endsAt: new Date(APPROVED_SESSION_MANIFEST[0][3]) }));
    expect((await readSession(pool, sessionId)).programmeId).toBe(activationId);
  });

  it("uses the actual publication mutation and blocks session insertion after it commits", async () => {
    await publishWhileWriterWaits(() => caller().adminCreateSession({ programmeId: activationId, occurrenceKey: "new", topic: "new", startsAt: new Date("2027-02-01T17:00:00Z") }));
    const [rows] = await pool.query<any[]>("SELECT COUNT(*) AS count FROM codeReadyCommunitySessions WHERE programmeId = ? AND occurrenceKey = 'new'", [activationId]);
    expect(Number(rows[0].count)).toBe(0);
  });

  it("uses the actual publication mutation and blocks materialization after it commits", async () => {
    await publishWhileWriterWaits(() => caller().adminMaterialize({ programmeId: activationId, from: new Date("2027-02-01T17:00:00Z"), until: new Date("2027-02-01T17:00:00Z") }));
    const [rows] = await pool.query<any[]>("SELECT COUNT(*) AS count FROM codeReadyCommunitySessions WHERE programmeId = ? AND occurrenceKey = '2027-02-01'", [activationId]);
    expect(Number(rows[0].count)).toBe(0);
  });

  it("uses the actual publication mutation and blocks programme metadata update after it commits", async () => {
    await publishWhileWriterWaits(() => caller().adminUpdateProgramme({ id: activationId, slug: APPROVED_PROGRAMME.slug, name: APPROVED_PROGRAMME.name, description: APPROVED_PROGRAMME.description, status: "published", recurrenceFrequency: "none", recurrenceInterval: 1, startsOn: APPROVED_PROGRAMME.startsOn, endsOn: APPROVED_PROGRAMME.endsOn }));
    const [rows] = await pool.query<any[]>("SELECT name, status FROM codeReadyCommunityProgrammes WHERE id = ?", [activationId]);
    expect(rows[0]).toMatchObject({ name: APPROVED_PROGRAMME.name, status: "published" });
  });

  it("retries a session update when its parent changes after the initial read", async () => {
    const holder = await pool.getConnection();
    await holder.beginTransaction();
    await holder.query("SELECT id FROM codeReadyCommunityProgrammes WHERE id = ? FOR UPDATE", [activationId]);
    const holderThread = await connectionId(holder);

    const pending = caller().adminUpdateSession({ id: sessionId, programmeId: otherProgrammeId, occurrenceKey: APPROVED_SESSION_MANIFEST[0][0], topic: "retried move", startsAt: new Date(APPROVED_SESSION_MANIFEST[0][2]), endsAt: new Date(APPROVED_SESSION_MANIFEST[0][3]) });
    const routeThread = await waitForWriterProgrammeLockAttempt(
      probe,
      dbName,
      holderThread
    );

    const mover = await pool.getConnection();
    await mover.beginTransaction();
    await mover.query("UPDATE codeReadyCommunitySessions SET programmeId = ? WHERE id = ?", [otherProgrammeId, sessionId]);
    await mover.commit();
    mover.release();

    await holder.commit();
    holder.release();
    await expect(pending).resolves.toMatchObject({ success: true });
    expect(routeThread).toBeGreaterThan(0);
    expect((await readSession(pool, sessionId)).programmeId).toBe(otherProgrammeId);
    expect((await readSession(pool, sessionId)).topic).toBe("retried move");
  });

  it("recovers from a real programme-lock deadlock while moving a session", async () => {
    const blocker = await pool.getConnection();
    await blocker.beginTransaction();
    await blocker.query("SELECT id FROM codeReadyCommunityProgrammes WHERE id = ? FOR UPDATE", [otherProgrammeId]);
    const blockerThread = await connectionId(blocker);

    const pending = caller().adminUpdateSession({ id: sessionId, programmeId: otherProgrammeId, occurrenceKey: APPROVED_SESSION_MANIFEST[0][0], topic: "deadlock-safe move", startsAt: new Date(APPROVED_SESSION_MANIFEST[0][2]), endsAt: new Date(APPROVED_SESSION_MANIFEST[0][3]) });
    const routeThread = await waitForWriterProgrammeLockAttempt(
      probe,
      dbName,
      blockerThread
    );
    expect(routeThread).toBeGreaterThan(0);

    let blockerError: unknown;
    try {
      await blocker.query("SELECT id FROM codeReadyCommunityProgrammes WHERE id = ? FOR UPDATE", [activationId]);
    } catch (error) {
      blockerError = error;
    }
    await blocker.rollback().catch(() => {});
    blocker.release();

    await expect(pending).resolves.toMatchObject({ success: true });
    expect((await readSession(pool, sessionId)).programmeId).toBe(otherProgrammeId);
    expect(blockerError === undefined || (blockerError as any)?.errno === 1213 || (blockerError as any)?.code === "ER_LOCK_DEADLOCK").toBe(true);
  });
});
