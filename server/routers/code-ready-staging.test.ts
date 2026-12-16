import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sql } from "drizzle-orm";
import { appRouter } from "../routers";
import { getDb } from "../db";
import type { TrpcContext } from "../_core/context";
import { ACLS_TEAM_DDL } from "../lib/acls-team-ddl";

/**
 * Real-router Code Ready teams test against a DISPOSABLE local database (same fail-closed rule as the IERS staging
 * tests): CODE_READY_STAGING_ENABLE=1, and CODE_READY_STAGING_DATABASE_URL points at localhost with "staging" in the
 * database name. Migration 0226 must already be applied (pnpm run db:apply-0226). Never run this against production.
 *
 *   CODE_READY_STAGING_ENABLE=1 CODE_READY_STAGING_DATABASE_URL=mysql://root@127.0.0.1:33990/coderstaging \
 *   DATABASE_URL=mysql://root@127.0.0.1:33990/coderstaging pnpm run test:code-ready:staging
 */
const stagingUrl = process.env.CODE_READY_STAGING_DATABASE_URL || "";
const isLocalStaging =
  process.env.CODE_READY_STAGING_ENABLE === "1" &&
  process.env.DATABASE_URL === stagingUrl &&
  (() => {
    try {
      const url = new URL(stagingUrl);
      return ["127.0.0.1", "localhost", "::1"].includes(url.hostname) && /staging/i.test(url.pathname);
    } catch {
      return false;
    }
  })();
const describeStaging = isLocalStaging ? describe : describe.skip;

const now = new Date();
const ctxFor = (id: number, role: "user" | "admin" = "user"): TrpcContext => ({
  user: {
    id, openId: `code-ready-staging-${id}`, name: `Nurse${id} Test`, email: `nurse${id}@example.test`, phone: null, loginMethod: "staging", passwordHash: null,
    role, institutionalRole: null, providerType: "nurse", userType: "individual", createdAt: now, updatedAt: now, lastSignedIn: now,
  },
  req: { protocol: "https", headers: {} } as TrpcContext["req"],
  res: { clearCookie: () => undefined } as TrpcContext["res"],
});
const as = (id: number, role: "user" | "admin" = "user") => appRouter.createCaller(ctxFor(id, role));

describeStaging("Code Ready teams (real router, disposable database)", () => {
  const ADMIN = 9001;
  const firstId = 5000;
  const uid = (n: number) => firstId + n;
  let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;

  const pay = (userId: number, amountKes: number, reference: string) => as(ADMIN, "admin").codeReady.adminRecordPayment({ userId, amountKes, kind: "bank", reference });
  const paidUser = async (n: number, ref = `ref-${n}`) => { await pay(uid(n), 1000, ref); return as(uid(n)); };

  beforeAll(async () => {
    process.env.CODE_READY_TEAMS_ENABLED = "true";
    db = (await getDb())!;
    await db.execute(sql`CREATE TABLE IF NOT EXISTS users (id INT NOT NULL AUTO_INCREMENT, name VARCHAR(255) NULL, PRIMARY KEY (id))`);
    for (const ddl of ACLS_TEAM_DDL) await db.execute(sql.raw(ddl));
    for (const t of ["codeReadyEvents", "codeReadyTeamSessions", "codeReadyTeamMembers", "codeReadyTeams", "codeReadyPaymentEntries", "codeReadyEnrollments", "acls_team_answers", "acls_team_members", "acls_team_rooms"]) await db.execute(sql.raw(`DELETE FROM ${t}`));
    await db.execute(sql.raw("DELETE FROM users"));
    for (let n = 0; n < 40; n++) await db.execute(sql`INSERT INTO users (id, name) VALUES (${uid(n)}, ${`Nurse${uid(n)} Test`})`);
    await db.execute(sql`INSERT INTO users (id, name) VALUES (${ADMIN}, 'Admin Test')`);
  });
  afterAll(async () => {
    for (const t of ["codeReadyEvents", "codeReadyTeamSessions", "codeReadyTeamMembers", "codeReadyTeams", "codeReadyPaymentEntries", "codeReadyEnrollments", "acls_team_answers", "acls_team_members", "acls_team_rooms", "users"]) await db.execute(sql.raw(`DELETE FROM ${t}`));
  });

  it("will not let an unpaid learner start a team, then lets them after KES 1,000", async () => {
    await expect(as(uid(0)).codeReady.createTeam({ name: "Ward 5B", mode: "ward" })).rejects.toThrow(/first KES 1,000/);
    const a = await paidUser(0);
    const t = await a.codeReady.createTeam({ name: "Ward 5B", wardName: "5B", facilityName: "Test Hospital", mode: "ward" });
    expect(t.code).toHaveLength(8);
    const me = await a.codeReady.me();
    expect(me.paidKes).toBe(1000);
    expect(me.team?.members).toHaveLength(1);
    expect(me.nextStep).toMatch(/KES 2,000 opens ACLS/);
    expect(me.features).not.toContain("acls_coursework");
  });

  it("credits a payment once per reference", async () => {
    const r1 = await pay(uid(1), 1000, "dup-1");
    const r2 = await pay(uid(1), 1000, "dup-1");
    expect(r1.credited).toBe(true);
    expect(r2.credited).toBe(false);
    expect((await as(uid(1)).codeReady.me()).paidKes).toBe(1000);
  });

  it("remembers a link followed before paying and joins when the first payment lands", async () => {
    const a = as(uid(0));
    const code = (await a.codeReady.me()).team!.team.code;
    const b = as(uid(2));
    const preview = await b.codeReady.preview({ code });
    expect(preview.memberCount).toBe(1);
    expect(preview.organiserFirstName).toBe("Nurse5000");
    const first = await b.codeReady.join({ code });
    expect(first).toMatchObject({ joined: false, needsPayment: true });
    expect((await b.codeReady.me()).team).toBeNull();
    const credited = await pay(uid(2), 1000, "pending-2");
    expect(credited.joinedTeamId).not.toBeNull();
    expect((await b.codeReady.me()).team?.team.code).toBe(code);
    expect((await a.codeReady.me()).team?.members).toHaveLength(2);
  });

  it("stops at 8 members and keeps the payment of the person who was turned away", async () => {
    const code = (await as(uid(0)).codeReady.me()).team!.team.code;
    for (let n = 3; n <= 8; n++) await (await paidUser(n)).codeReady.join({ code });
    expect((await as(uid(0)).codeReady.me()).team?.members).toHaveLength(8);
    const late = await paidUser(9);
    await expect(late.codeReady.join({ code })).rejects.toThrow(/already has 8 members/);
    expect((await late.codeReady.me()).paidKes).toBe(1000);
  });

  it("gives the last seat to only one of two people who ask at once", async () => {
    const owner = await paidUser(10);
    const { code } = await owner.codeReady.createTeam({ name: "Race team", mode: "ward" });
    for (let n = 11; n <= 16; n++) await (await paidUser(n)).codeReady.join({ code }); // 7 in the team
    const x = await paidUser(17);
    const y = await paidUser(18);
    const results = await Promise.allSettled([x.codeReady.join({ code }), y.codeReady.join({ code })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await owner.codeReady.me()).team?.members).toHaveLength(8);
  });

  it("moves a learner to another team, payments staying with them, and hands the organiser role on", async () => {
    const other = await paidUser(20);
    const { code: otherCode } = await other.codeReady.createTeam({ name: "Ward 7", mode: "ward" });
    const mover = as(uid(3));
    const before = (await mover.codeReady.me()).paidKes;
    await mover.codeReady.move({ code: otherCode });
    const after = await mover.codeReady.me();
    expect(after.paidKes).toBe(before);
    expect(after.team?.team.code).toBe(otherCode);
    expect((await as(uid(0)).codeReady.me()).team?.members).toHaveLength(7);
    // the organiser of the first team leaves: the longest-standing member takes over
    await as(uid(0)).codeReady.leave();
    const second = (await as(uid(2)).codeReady.me()).team!;
    expect(second.team.organiserUserId).toBe(uid(2));
  });

  it("closes a team when the last member leaves, and refuses a join into it", async () => {
    const solo = await paidUser(21);
    const { code } = await solo.codeReady.createTeam({ name: "Ghost", mode: "ward" });
    await solo.codeReady.leave();
    const late = await paidUser(22);
    await expect(late.codeReady.join({ code })).rejects.toThrow(/closed/);
  });

  it("finds an open team for a learner with no colleagues, local before online", async () => {
    const host = await paidUser(23);
    await host.codeReady.createTeam({ name: "Open Nairobi", county: "Nairobi", mode: "open_local" });
    const host2 = await paidUser(24);
    await host2.codeReady.createTeam({ name: "Open online", mode: "open_online" });
    const solo = await paidUser(25);
    const r = await solo.codeReady.joinOpenTeam({ county: "Nairobi" });
    expect(r).toMatchObject({ joined: true });
    expect((await solo.codeReady.me()).team?.team.name).toBe("Open Nairobi");
    expect((await solo.codeReady.openTeams({ county: "Mombasa" })).map((t) => t.name)).toContain("Open online");
  });

  it("books a session, opens a private room, and keeps outsiders out of it", async () => {
    const org = await paidUser(30);
    const { code } = await org.codeReady.createTeam({ name: "Sim team", mode: "ward" });
    const mate = await paidUser(31);
    await mate.codeReady.join({ code });
    const outsider = await paidUser(32);
    await expect(outsider.codeReady.scheduleSession({ scheduledFor: new Date(Date.now() + 3_600_000) })).rejects.toThrow(/not in a team/);
    await expect(mate.codeReady.scheduleSession({ scheduledFor: new Date(Date.now() + 3_600_000) })).rejects.toThrow(/organiser/);
    await org.codeReady.scheduleSession({ scheduledFor: new Date(Date.now() + 3_600_000) });
    const [session] = await org.codeReady.mySessions();
    const opened = await org.codeReady.openSessionRoom({ sessionId: session.id, role: "team_leader" });
    expect(opened.roomCode).toHaveLength(6);
    await expect(outsider.aclsTeam.join({ code: opened.roomCode, role: "scribe" })).rejects.toThrow(/Code Ready team you are not in/);
    await expect(mate.aclsTeam.join({ code: opened.roomCode, role: "scribe" })).resolves.toMatchObject({ code: opened.roomCode });
    expect((await mate.codeReady.openSessionRoom({ sessionId: session.id, role: "scribe" })).roomCode).toBe(opened.roomCode);
  });

  it("does not let a non-admin record payments", async () => {
    await expect(as(uid(0)).codeReady.adminRecordPayment({ userId: uid(0), amountKes: 1000, kind: "cash", reference: "sneaky" })).rejects.toThrow();
  });
});
