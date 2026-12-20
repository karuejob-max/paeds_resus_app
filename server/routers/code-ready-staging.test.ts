import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { sql } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/mysql-core";
import { careFacilities, certificates, completeFourReferrals, providerProfiles, ierpPayments, ierpProgramEnrollments, nerpOfferEnrollments, payments } from "../../drizzle/schema";
import { appRouter } from "../routers";
import { getDb } from "../db";
import type { TrpcContext } from "../_core/context";
import { ACLS_TEAM_DDL } from "../lib/acls-team-ddl";
import { reconcileCodeReadyMpesaPayment } from "../lib/code-ready-checkout";
import { codeReadyOpened } from "../lib/code-ready-access";
import { checkResusPass, gatePassFilter, myResusPass } from "../lib/resuspass";
import { loadReceiptData, signReceiptToken, verifyReceiptToken } from "../lib/payment-receipts";

/**
 * Real-router Code Ready teams test against a DISPOSABLE local database (same fail-closed rule as the IERS staging
 * tests): CODE_READY_STAGING_ENABLE=1, and CODE_READY_STAGING_DATABASE_URL points at localhost with "staging" in the
 * database name. Migrations 0226 to 0234 must already be applied. Never run this against production.
 *
 *   CODE_READY_STAGING_ENABLE=1 CODE_READY_STAGING_DATABASE_URL=mysql://root@127.0.0.1:33990/coderstaging \
 *   DATABASE_URL=mysql://root@127.0.0.1:33990/coderstaging pnpm run test:code-ready:staging
 */
// No email leaves a test either: it "fails" (no credentials) unless a case switches pretend delivery on.
const mail = vi.hoisted(() => ({ works: false }));
vi.mock("../email", async (original) => ({
  ...(await original<typeof import("../email")>()),
  sendEmail: vi.fn(async () => (mail.works ? { success: true as const } : { success: false as const, error: "no mail credentials in tests" })),
}));
// No prompt is ever sent to a phone from a test.
vi.mock("../mpesa", async (original) => {
  let n = 0;
  return {
    ...(await original<typeof import("../mpesa")>()),
    initiateStkPush: vi.fn(async () => ({ success: true, checkoutRequestID: `ws_CO_test_${++n}` })),
    queryStk: vi.fn(async () => ({ resultCode: "pending", resultDesc: "still waiting" })),
  };
});

// These cases check the invitation path, so the switch is not open to everyone here.
process.env.CODE_READY_SWITCH_OPEN = "false";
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

const LEGACY = [careFacilities, nerpOfferEnrollments, payments, ierpProgramEnrollments, ierpPayments, certificates, providerProfiles];
/** Bare copies of the old ledgers: every column nullable, which is all a read-only carry-over needs. */
const bareTable = (t: (typeof LEGACY)[number]) => {
  const c = getTableConfig(t);
  const cols = c.columns.map((x) => (x.name === "id" ? "`id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY" : `\`${x.name}\` ${x.getSQLType()} NULL`));
  return `CREATE TABLE \`${c.name}\` (${cols.join(", ")})`;
};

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
    await db.execute(sql`DROP TABLE IF EXISTS users`);
    await db.execute(sql`CREATE TABLE users (id INT NOT NULL AUTO_INCREMENT, name VARCHAR(255) NULL, email VARCHAR(320) NULL, role VARCHAR(20) NOT NULL DEFAULT 'user', createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (id))`);
    await db.execute(sql.raw("CREATE TABLE IF NOT EXISTS completeFourReferrals (id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, referrerUserId INT NOT NULL, referredUserId INT NOT NULL UNIQUE, createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)"));
    await db.execute(sql.raw("DELETE FROM completeFourReferrals"));
    for (const ddl of ACLS_TEAM_DDL) await db.execute(sql.raw(ddl));
    for (const t of ["resusPasses", "codeReadyCardOrders", "codeReadyMpesaPayments", "codeReadyEvents", "codeReadyTeamSessions", "codeReadyTeamMembers", "codeReadyTeams", "codeReadyPaymentEntries", "codeReadyEnrollments", "acls_team_answers", "acls_team_members", "acls_team_rooms"]) await db.execute(sql.raw(`DELETE FROM ${t}`));
    await db.execute(sql.raw("DELETE FROM users"));
    for (const t of LEGACY) {
      await db.execute(sql.raw(`DROP TABLE IF EXISTS \`${getTableConfig(t).name}\``));
      await db.execute(sql.raw(bareTable(t)));
    }
    for (let n = 0; n < 90; n++) await db.execute(sql`INSERT INTO users (id, name) VALUES (${uid(n)}, ${`Nurse${uid(n)} Test`})`);
    await db.execute(sql`INSERT INTO users (id, name) VALUES (${ADMIN}, 'Admin Test')`);
  });
  afterAll(async () => {
    for (const t of ["codeReadyEvents", "codeReadyTeamSessions", "codeReadyTeamMembers", "codeReadyTeams", "codeReadyPaymentEntries", "codeReadyEnrollments", "acls_team_answers", "acls_team_members", "acls_team_rooms", "users"]) await db.execute(sql.raw(`DELETE FROM ${t}`));
  });

  it("will not let an unpaid learner start a team, then lets them after KES 1,000", async () => {
    await expect(as(uid(0)).codeReady.createTeam({ name: "Code Ready team", mode: "ward" })).rejects.toThrow(/first KES 1,000/);
    const a = await paidUser(0);
    const t = await a.codeReady.createTeam({ name: "ICU team", wardName: "ICU", mode: "ward" });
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
    const { code } = await owner.codeReady.createTeam({ name: "Code Ready team", mode: "ward" });
    for (let n = 11; n <= 16; n++) await (await paidUser(n)).codeReady.join({ code }); // 7 in the team
    const x = await paidUser(17);
    const y = await paidUser(18);
    const results = await Promise.allSettled([x.codeReady.join({ code }), y.codeReady.join({ code })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await owner.codeReady.me()).team?.members).toHaveLength(8);
  });

  it("moves a learner to another team, payments staying with them, and hands the organiser role on", async () => {
    const other = await paidUser(20);
    const { code: otherCode } = await other.codeReady.createTeam({ name: "Code Ready team", mode: "ward" });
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
    const { code } = await solo.codeReady.createTeam({ name: "Code Ready team", mode: "ward" });
    await solo.codeReady.leave();
    const late = await paidUser(22);
    await expect(late.codeReady.join({ code })).rejects.toThrow(/closed/);
  });

  it("finds an open team for a learner with no colleagues, local before online", async () => {
    const host = await paidUser(23);
    await host.codeReady.createTeam({ name: "Code Ready day team", county: "Nairobi", mode: "open_local" });
    const host2 = await paidUser(24);
    await host2.codeReady.createTeam({ name: "Code Ready night team", mode: "open_online" });
    const solo = await paidUser(25);
    const r = await solo.codeReady.joinOpenTeam({ county: "Nairobi" });
    expect(r).toMatchObject({ joined: true });
    expect((await solo.codeReady.me()).team?.team.name).toBe("Code Ready day team");
    expect((await solo.codeReady.openTeams({ county: "Mombasa" })).map((t) => t.name)).toContain("Code Ready night team");
  });

  it("books a session, opens a private room, and keeps outsiders out of it", async () => {
    const org = await paidUser(30);
    const { code } = await org.codeReady.createTeam({ name: "Code Ready team", mode: "ward" });
    const mate = await paidUser(31);
    await mate.codeReady.join({ code });
    const outsider = await paidUser(32);
    await pay(uid(30), 4000, "sim-host-top-up");
    await expect(outsider.codeReady.scheduleSession({ scheduledFor: new Date(Date.now() + 3_600_000) })).rejects.toThrow(/not in a team/);
    await expect(mate.codeReady.scheduleSession({ scheduledFor: new Date(Date.now() + 3_600_000) })).rejects.toThrow(/organiser/);
    await org.codeReady.scheduleSession({ scheduledFor: new Date(Date.now() + 3_600_000) });
    const [session] = await org.codeReady.mySessions();
    const opened = await org.codeReady.openSessionRoom({ sessionId: session.id, role: "team_leader" });
    expect(opened.roomCode).toHaveLength(6);
    await expect(outsider.aclsTeam.join({ code: opened.roomCode, role: "scribe" })).rejects.toThrow(/Code Ready team you are not in/);
    // The team simulations open at the third step (KES 5,000 paid).
    await expect(mate.aclsTeam.join({ code: opened.roomCode, role: "scribe" })).rejects.toThrow(/KES 2,000 opens ACLS/);
    await expect(mate.codeReady.openSessionRoom({ sessionId: session.id, role: "scribe" })).rejects.toThrow(/KES 2,000 opens ACLS/);
    await pay(uid(31), 4000, "sim-mate-top-up");
    await expect(mate.aclsTeam.join({ code: opened.roomCode, role: "scribe" })).resolves.toMatchObject({ code: opened.roomCode });
    expect((await mate.codeReady.openSessionRoom({ sessionId: session.id, role: "scribe" })).roomCode).toBe(opened.roomCode);
  });

  it("takes eCard money separately, once, and lets an admin mark it issued", async () => {
    const buyer = await paidUser(88);
    await expect(buyer.codeReady.orderCard({ card: "bls", phoneNumber: "0712345678" })).rejects.toThrow(/part of your Code Ready bundle/);
    await expect(as(uid(89)).codeReady.orderCard({ card: "pals", phoneNumber: "0712345678" })).rejects.toThrow(/first Code Ready step/);
    const { orderId, amountKes } = await buyer.codeReady.orderCard({ card: "pals", phoneNumber: "0712345678" });
    expect(amountKes).toBeGreaterThan(0);
    const [rows]: any = await db.execute(sql`SELECT checkoutRequestId FROM codeReadyCardOrders WHERE id = ${orderId}`);
    const callback = { checkoutRequestId: rows[0].checkoutRequestId, resultCode: 0, resultDesc: "ok", amount: amountKes, mpesaReceiptNumber: "ECARD1" };
    expect((await reconcileCodeReadyMpesaPayment(db, callback))?.status).toBe("completed");
    expect((await reconcileCodeReadyMpesaPayment(db, callback))?.duplicate).toBe(true);
    expect((await codeReadyOpened(db, uid(88))).paidKes).toBe(1000);
    await expect(buyer.codeReady.orderCard({ card: "pals", phoneNumber: "0712345678" })).rejects.toThrow(/already paid/);
    await as(ADMIN, "admin").codeReady.adminMarkCardIssued({ orderId });
    expect(await buyer.codeReady.myCards()).toEqual([{ card: "pals", issued: true }]);
  });

  it("moves a NERP learner: preview writes nothing, apply carries each payment once, later payments on a rerun", async () => {
    const u = uid(40);
    await db.execute(sql`INSERT INTO nerp_offer_enrollments (id, user_id, offer_key, status, total_amount_kes, monthly_installment_kes, installment_count, amount_paid_kes) VALUES (1, ${u}, 'nerp-acls-2026', 'active', 15000, 2500, 6, 2500)`);
    await db.execute(sql`INSERT INTO payments (id, enrollmentId, userId, amount, status, nerpOfferEnrollmentId) VALUES (101, 1, ${u}, 2500, 'completed', 1)`);
    const admin = as(ADMIN, "admin").codeReady;
    const preview = (await admin.adminMovePreview()).find((r) => r.userId === u)!;
    expect(preview).toMatchObject({ programme: "nerp", paidKes: 2500, openedStage: 3, blocked: false, alreadyMoved: false });
    expect((await as(u).codeReady.me()).paidKes).toBe(0);
    await admin.adminMoveApply({ userIds: [u] });
    await admin.adminMoveApply({ userIds: [u] });
    let me = await as(u).codeReady.me();
    expect(me.paidKes).toBe(2500);
    expect(me.stage).toBe(3);
    expect(me.features).toContain("acls_coursework");
    expect(me.legacy).toMatchObject({ from: "nerp", keepsAclsCard: true, owedKes: 15000, balanceKes: 12500 });
    await db.execute(sql`INSERT INTO payments (id, enrollmentId, userId, amount, status, nerpOfferEnrollmentId) VALUES (102, 1, ${u}, 2500, 'completed', 1)`);
    await db.execute(sql`UPDATE nerp_offer_enrollments SET amount_paid_kes = 5000 WHERE id = 1`);
    await admin.adminMoveApply({ userIds: [u] });
    me = await as(u).codeReady.me();
    expect(me.paidKes).toBe(5000);
    await as(u).codeReady.setCardChoice({ keep: false });
    me = await as(u).codeReady.me();
    expect(me.legacy).toMatchObject({ keepsAclsCard: false, owedKes: 7000, balanceKes: 2000 });
    await admin.adminMarkCardBought({ userId: u });
    await expect(as(u).codeReady.setCardChoice({ keep: false })).rejects.toThrow(/already bought/);
    expect((await as(u).codeReady.me()).legacy).toMatchObject({ keepsAclsCard: true, cardBought: true });
  });

  it("will not send a welcome note while teams are switched off, or to someone not moved", async () => {
    const admin = as(ADMIN, "admin").codeReady;
    process.env.CODE_READY_TEAMS_ENABLED = "false";
    await expect(admin.adminSendWelcome({ userId: uid(40) })).rejects.toThrow(/Turn Code Ready teams on/);
    process.env.CODE_READY_TEAMS_ENABLED = "true";
    await expect(admin.adminSendWelcome({ userId: uid(44) })).rejects.toThrow(/Move this learner first/);
    // No mail credentials here, so nothing can leave the machine: the failed send must release the claim for a retry.
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.AWS_SECRET_ACCESS_KEY;
    await db.execute(sql`UPDATE users SET email = 'learner@example.test' WHERE id = ${uid(40)}`);
    await expect(admin.adminSendWelcome({ userId: uid(40) })).rejects.toThrow(/did not send/);
    await expect(admin.adminSendWelcome({ userId: uid(40) })).rejects.toThrow(/did not send/);
  });

  it("carries a paid-in-full intern with the hands-on stage open, and holds a sponsored one for review", async () => {
    const full = uid(41);
    const sponsored = uid(42);
    await db.execute(sql`INSERT INTO ierpProgramEnrollments (id, userId, lifecycleStatus, totalPaidAmount, paymentStatus) VALUES (1, ${full}, 'active', 15000, 'paid_in_full'), (2, ${sponsored}, 'active', 0, 'not_required')`);
    await db.execute(sql`INSERT INTO ierpPayments (id, programEnrollmentId, userId, amountKsh, status) VALUES (1, 1, ${full}, 15000, 'completed')`);
    const result = await as(ADMIN, "admin").codeReady.adminMoveApply({ userIds: [full, sponsored, uid(43)] });
    expect(result).toEqual([
      { userId: full, moved: true },
      { userId: sponsored, moved: false, reason: "sponsored_or_discounted_fee_review" },
      { userId: uid(43), moved: false, reason: "Not a NERP or IERP learner." },
    ]);
    const me = await as(full).codeReady.me();
    expect(me.stage).toBe(4);
    expect(me.legacy).toMatchObject({ from: "ierp", balanceKes: 0 });
    await expect(as(sponsored).codeReady.setCardChoice({ keep: false })).rejects.toThrow(/NERP or IERP/);
  });

  it("charges the next step by M-Pesa, credits it once, and joins the team followed before paying", async () => {
    const host = await paidUser(50);
    const { code } = await host.codeReady.createTeam({ name: "Code Ready team", mode: "ward" });
    const u = as(uid(51));
    await u.codeReady.join({ code });
    const started = await u.codeReady.pay({ phoneNumber: "0712345678" });
    expect(started.amountKes).toBe(1000);
    await expect(u.codeReady.pay({ phoneNumber: "0712345678" })).rejects.toThrow(/already on your phone/);
    const [[row]] = (await db.execute(sql`SELECT checkoutRequestId AS c FROM codeReadyMpesaPayments WHERE id = ${started.paymentId}`)) as unknown as [[{ c: string }]];
    const callback = { checkoutRequestId: row.c, resultCode: 0, resultDesc: "ok", amount: 1000, mpesaReceiptNumber: "TEST123" };
    expect(await reconcileCodeReadyMpesaPayment(db, { ...callback, amount: 1 })).toMatchObject({ status: "amount_mismatch" });
    expect((await u.codeReady.me()).paidKes).toBe(0);
    await reconcileCodeReadyMpesaPayment(db, callback);
    expect(await reconcileCodeReadyMpesaPayment(db, callback)).toMatchObject({ duplicate: true });
    const me = await u.codeReady.me();
    expect(me.paidKes).toBe(1000);
    expect(me.team?.team.code).toBe(code);
    expect((await u.codeReady.paymentStatus({ paymentId: started.paymentId })).status).toBe("completed");
    await expect(as(uid(50)).codeReady.paymentStatus({ paymentId: started.paymentId })).rejects.toThrow(/not found/);
    expect((await u.codeReady.pay({ phoneNumber: "0712345678", amountKes: 6000 })).amountKes).toBe(6000);
  });

  const nerpLearner = async (id: number, offerId: number, recorded: number, paid: number) => {
    await db.execute(sql`INSERT INTO nerp_offer_enrollments (id, user_id, offer_key, status, total_amount_kes, monthly_installment_kes, installment_count, amount_paid_kes) VALUES (${offerId}, ${id}, 'nerp-acls-2026', 'active', 15000, 2500, 6, ${recorded})`);
    await db.execute(sql`INSERT INTO payments (id, enrollmentId, userId, amount, status, nerpOfferEnrollmentId) VALUES (${offerId * 100}, 1, ${id}, ${paid}, 'completed', ${offerId})`);
  };

  it("lets an invited NERP learner switch themselves and then pay any amount towards their own total", async () => {
    const id = uid(80);
    await nerpLearner(id, 20, 5000, 3000);
    const me = as(id).codeReady;
    expect(await me.switchOffer()).toBeNull();
    await expect(me.switch({ keepsAclsCard: true })).rejects.toThrow(/not open for your account/);
    await expect(me.pay({ phoneNumber: "0712345678" })).rejects.toThrow(/until you switch/);
    await as(ADMIN, "admin").codeReady.adminInviteSwitch({ userIds: [id] });
    expect(await me.switchOffer()).toMatchObject({ status: "available", paidKes: 5000, keep: { balanceKes: 10000 }, drop: { balanceKes: 2000 } });
    await me.switch({ keepsAclsCard: true });
    await me.switch({ keepsAclsCard: true });
    expect(await me.switchOffer()).toEqual({ status: "switched" });
    expect((await me.me()).legacy).toMatchObject({ balanceKes: 10000, pay: { minKes: 1000 } });
    await expect(me.pay({ phoneNumber: "0712345678", amountKes: 999 })).rejects.toThrow(/between KES 1,000 and KES 10,000/);
    expect((await me.pay({ phoneNumber: "0712345678", amountKes: 1500 })).amountKes).toBe(1500);
    // A prompt sent from the old page before the switch lands now. KES 2,000 of it was already counted by hand.
    await db.execute(sql`INSERT INTO payments (id, enrollmentId, userId, amount, status, nerpOfferEnrollmentId) VALUES (2001, 1, ${id}, 1000, 'completed', 20)`);
    await db.execute(sql`UPDATE nerp_offer_enrollments SET amount_paid_kes = 6000 WHERE id = 20`);
    expect((await me.me()).paidKes).toBe(6000);
    expect((await me.me()).paidKes).toBe(6000);
    await expect(as(id).ierp.initiatePayment({ amountKsh: 2500, phase: "general", phoneNumber: "0712345678" })).rejects.toThrow(/switched to Code Ready/);
  });

  it("keeps the card for a learner who paid above KES 7,000, and sends a record that does not add up to a person", async () => {
    const above = uid(81);
    const odd = uid(82);
    await nerpLearner(above, 21, 10000, 10000);
    await nerpLearner(odd, 22, 1000, 2500);
    await as(ADMIN, "admin").codeReady.adminInviteSwitch({ userIds: [above, odd] });
    expect(await as(above).codeReady.switchOffer()).toMatchObject({ status: "available", drop: null });
    await expect(as(above).codeReady.switch({ keepsAclsCard: false })).rejects.toThrow(/may already be bought/);
    await as(above).codeReady.switch({ keepsAclsCard: true });
    await expect(as(above).codeReady.setCardChoice({ keep: false })).rejects.toThrow(/may already be bought/);
    expect(await as(odd).codeReady.switchOffer()).toEqual({ status: "check" });
    await expect(as(odd).codeReady.switch({ keepsAclsCard: true })).rejects.toThrow(/not open/);
  });

  it("takes the team's place from the facility list and checks the chosen amount", async () => {
    await db.execute(sql`INSERT INTO careFacilities (id, name, county, country) VALUES (9901, 'Test County Hospital', 'MURANGA', 'Kenya') ON DUPLICATE KEY UPDATE name = name`);
    const u = await paidUser(70);
    await expect(u.codeReady.createTeam({ name: "ICU team", wardName: "Made up ward", facilityId: 9901, mode: "ward" })).rejects.toThrow(/ward from the list/);
    await expect(u.codeReady.createTeam({ name: "My own words", wardName: "ICU", facilityId: 9901, mode: "ward" })).rejects.toThrow(/team name from the list/);
    await u.codeReady.createTeam({ name: "ICU team", wardName: "ICU", facilityId: 9901, county: "Nairobi", mode: "ward" });
    expect((await u.codeReady.me()).team?.team).toMatchObject({ facilityName: "Test County Hospital", county: "Murang'a" });
    const [[saved]] = (await db.execute(sql`SELECT facilityId AS f FROM codeReadyTeams WHERE organiserUserId = ${uid(70)}`)) as unknown as [[{ f: number }]];
    expect(saved.f).toBe(9901);
    await expect(u.codeReady.pay({ phoneNumber: "0712345678", amountKes: 1999 })).rejects.toThrow(/between KES 2,000 and KES 6,000/);
    await expect(u.codeReady.pay({ phoneNumber: "0712345678", amountKes: 6001 })).rejects.toThrow(/between/);
    expect((await u.codeReady.pay({ phoneNumber: "0712345678", amountKes: 3500 })).amountKes).toBe(3500);
  });

  it("ignores callbacks that are not Code Ready, records a refusal, and does not charge NERP or IERP learners", async () => {
    expect(await reconcileCodeReadyMpesaPayment(db, { checkoutRequestId: "ws_CO_someone_else", resultCode: 0, resultDesc: "", amount: 5, mpesaReceiptNumber: null })).toBeNull();
    const u = as(uid(52));
    const started = await u.codeReady.pay({ phoneNumber: "0712345678" });
    const [[row]] = (await db.execute(sql`SELECT checkoutRequestId AS c FROM codeReadyMpesaPayments WHERE id = ${started.paymentId}`)) as unknown as [[{ c: string }]];
    await reconcileCodeReadyMpesaPayment(db, { checkoutRequestId: row.c, resultCode: 1032, resultDesc: "Cancelled by user", amount: null, mpesaReceiptNumber: null });
    expect((await u.codeReady.paymentStatus({ paymentId: started.paymentId })).status).toBe("failed");
    expect((await u.codeReady.me()).paidKes).toBe(0);
    // uid(42) is an intern who has not switched.
    await expect(as(uid(42)).codeReady.pay({ phoneNumber: "0712345678" })).rejects.toThrow(/NERP or IERP/);
  });

  it("opens BLS then ACLS as the steps are paid, and can produce a receipt for an M-Pesa step", async () => {
    const u = as(uid(60));
    expect((await codeReadyOpened(db, uid(60))).features).toEqual([]);
    const started = await u.codeReady.pay({ phoneNumber: "0712345678" });
    const [[row]] = (await db.execute(sql`SELECT checkoutRequestId AS c FROM codeReadyMpesaPayments WHERE id = ${started.paymentId}`)) as unknown as [[{ c: string }]];
    expect(await loadReceiptData(db, "codeready", started.paymentId)).toBeNull();
    await reconcileCodeReadyMpesaPayment(db, { checkoutRequestId: row.c, resultCode: 0, resultDesc: "ok", amount: 1000, mpesaReceiptNumber: "RCPT1" });
    let opened = await codeReadyOpened(db, uid(60));
    expect(opened.features).toContain("bls_coursework");
    expect(opened.features).not.toContain("acls_coursework");
    await pay(uid(60), 2000, "step-two");
    opened = await codeReadyOpened(db, uid(60));
    expect(opened.features).toContain("acls_coursework");
    expect(opened.features).not.toContain("hands_on_booking");
    expect(await loadReceiptData(db, "codeready", started.paymentId)).toMatchObject({ program: "code_ready", amountKes: 1000, paidToDateKes: 3000, balanceKes: 4000, mpesaReceipt: "RCPT1" });
    const token = signReceiptToken("codeready", started.paymentId);
    expect(verifyReceiptToken(token)).toEqual({ source: "codeready", paymentId: started.paymentId });
  });

  it("gives a ResusPass only for completed courses, checks it publicly, and hides Code Ready phase certificates", async () => {
    const u = uid(61);
    await pay(u, 1000, "pass-1");
    expect((await myResusPass(db, u)).code).toBeNull();
    await db.execute(sql`INSERT INTO certificates (enrollmentId, userId, recipientName, certificateNumber, programType, issueDate, expiryDate) VALUES
      (1, ${u}, 'Test Holder', ${`C1-${u}`}, 'bls_cognitive', NOW(), NULL),
      (1, ${u}, 'Test Holder', ${`C2-${u}`}, 'paeds_resus_bls_provider', NOW(), DATE_ADD(NOW(), INTERVAL 2 YEAR))`);
    const mine = await myResusPass(db, u);
    expect(mine.code).toMatch(/^[a-f0-9]{32}$/);
    expect((await myResusPass(db, u)).code).toBe(mine.code);
    expect(mine.courses.map((c) => c.course)).toEqual(["bls"]);
    expect(mine.stamps).toEqual([{ course: "bls", phases: [true, false, false] }]);
    const checked = await checkResusPass(db, mine.code!);
    expect(checked).toMatchObject({ found: true, name: "Test Holder" });
    expect(JSON.stringify(checked)).not.toMatch(/email|phone|paidKes/i);
    expect(await checkResusPass(db, "0".repeat(32))).toEqual({ found: false });
    const isGatePass = await gatePassFilter(db, u);
    expect(isGatePass({ programType: "bls_cognitive", issueDate: new Date(Date.now() + 86_400_000) })).toBe(true);
    expect(isGatePass({ programType: "bls_cognitive", issueDate: new Date("2025-01-01") })).toBe(false);
    expect(isGatePass({ programType: "paeds_resus_bls_provider", issueDate: new Date(Date.now() + 86_400_000) })).toBe(false);
    expect((await gatePassFilter(db, uid(40)))({ programType: "bls_cognitive", issueDate: new Date(Date.now() + 86_400_000) })).toBe(false);
  });

  it("gives the sharer a team named after them the moment a colleague arrives, and fills it whichever way round they act", async () => {
    const R = uid(83), F1 = uid(84), F2 = uid(85);
    await pay(R, 1000, "col-r");
    const me = (id: number) => as(id).codeReady.me();
    const code = (await me(R)).refCode;
    expect((await me(R)).team).toBeNull();
    // The friend arrives before the sharer has a team: the sharer's team now exists and the friend holds a seat.
    expect(await as(F1).completeFour.claimReferral({ code })).toEqual({ result: "claimed" });
    expect((await me(R)).team!.team.name).toBe("Nurse5083's team");
    expect((await me(F1)).colleagues.invitedBy).toEqual({ firstName: "Nurse5083", hasTeam: true });
    expect((await me(F1)).team).toBeNull();
    const credited = await pay(F1, 1000, "col-f1");
    expect(credited.joinedTeamId).not.toBeNull();
    expect((await me(R)).team!.members.map((m) => m.userId).sort()).toEqual([R, F1].sort());
    // A second friend arrives after the team exists: held at once, joined on payment.
    await as(F2).completeFour.claimReferral({ code });
    await pay(F2, 1000, "col-f2");
    expect((await me(R)).team!.members).toHaveLength(3);
    // Their own choice wins: a second claim changes nothing.
    expect(await as(F2).completeFour.claimReferral({ code })).toEqual({ result: "already_referred" });
    // The founder renames the team; a member cannot.
    await as(R).codeReady.renameTeam({ name: "ICU Nairobi West" });
    expect((await me(R)).team!.team.name).toBe("ICU Nairobi West");
    await expect(as(F1).codeReady.renameTeam({ name: "Mine now" })).rejects.toThrow(/founder/);
    await expect(as(R).codeReady.renameTeam({ name: "x" })).rejects.toThrow(/2 to 40/);
    // The landing page can say who invited you, by first name only.
    expect(await as(F1).codeReady.inviter({ ref: code })).toMatchObject({ firstName: "Nurse5083" });
    expect(await as(F1).codeReady.inviter({ ref: "zzzzzz" })).toBeNull();
  });

  it("starts a new team when the sharer's is full, and later colleagues join that one", async () => {
    const R = uid(62);
    await pay(R, 1000, "ov-r");
    const code = (await as(R).codeReady.me()).refCode;
    for (let n = 71; n <= 79; n++) await as(uid(n)).completeFour.claimReferral({ code });
    // R and 7 held seats fill R's team; the 8th colleague starts a team of their own and the 9th joins it.
    const own = (await as(uid(78)).codeReady.me()).team;
    expect(own?.team.name).toBe("Nurse5078's team");
    await pay(uid(79), 1000, "ov-79");
    expect((await as(uid(79)).codeReady.me()).team?.team.id).toBe(own!.team.id);
    await pay(uid(71), 1000, "ov-71");
    expect((await as(R).codeReady.me()).team!.members.map((m) => m.userId).sort()).toEqual([R, uid(71)].sort());
  });

  it("credits the sharer KES 500 for each colleague who pays KES 3,000 of their own money, once, within the cap and the switch", async () => {
    const R = uid(63);
    await pay(R, 1000, "cr-r");
    const code = (await as(R).codeReady.me()).refCode;
    for (const n of [64, 65, 66, 67]) await as(uid(n)).completeFour.claimReferral({ code });
    await pay(uid(64), 2999, "cr-64a");
    expect((await as(R).codeReady.me()).rewards).toMatchObject({ earnedKes: 0, colleaguesJoined: 4 });
    await pay(uid(64), 1, "cr-64b");
    let mine = await as(R).codeReady.me();
    expect(mine.rewards).toMatchObject({ earnedKes: 500, colleaguesCredited: 1, perColleagueKes: 500 });
    expect(mine.paidKes).toBe(1500);
    await pay(uid(64), 1000, "cr-64c");
    expect((await as(R).codeReady.me()).rewards.earnedKes).toBe(500);
    await pay(uid(65), 3000, "cr-65");
    expect((await as(R).codeReady.me()).rewards.earnedKes).toBe(1000);
    // Switched off, nothing is credited; the owner can then apply what was earned meanwhile.
    process.env.CODE_READY_REFERRAL_CREDIT_KES = "0";
    await pay(uid(66), 3000, "cr-66");
    await pay(uid(67), 3000, "cr-67");
    expect((await as(R).codeReady.me()).rewards.earnedKes).toBe(1000);
    delete process.env.CODE_READY_REFERRAL_CREDIT_KES;
    const done = await as(ADMIN, "admin").codeReady.adminBackfillCredits();
    expect(done).toMatchObject({ granted: 2, totalKes: 1000 });
    mine = await as(R).codeReady.me();
    expect(mine.rewards.earnedKes).toBe(2000);
    expect(mine.paidKes).toBe(3000);
    expect((await as(ADMIN, "admin").codeReady.adminBackfillCredits()).granted).toBe(0);
    await expect(as(uid(0)).codeReady.adminBackfillCredits()).rejects.toThrow();
  });

  it("gives someone who invited colleagues on NERP their team, with those colleagues in it, when they are moved", async () => {
    const founder = uid(68), friend = uid(69);
    await nerpLearner(founder, 40, 5000, 3000);
    // An invitation recorded before teams existed: no placement has ever run for it.
    await db.execute(sql`INSERT INTO completeFourReferrals (referrerUserId, referredUserId) VALUES (${founder}, ${friend})`);
    const admin = as(ADMIN, "admin").codeReady;
    const listed = (await admin.adminReferrals()).find((r) => r.userId === founder)!;
    expect(listed.colleagues).toEqual([{ userId: friend, name: `Nurse${friend} Test`, paidKes: 0, where: "No team yet" }]);
    await admin.adminMoveApply({ userIds: [founder] });
    const mine = await as(founder).codeReady.me();
    expect(mine.team!.team.name).toBe("Nurse5068's team");
    expect(mine.colleagues.held).toEqual([{ firstName: "Nurse5069" }]);
    expect((await admin.adminReferrals()).find((r) => r.userId === founder)!.colleagues[0].where).toBe("Holding a seat in Nurse5068's team");
    await pay(friend, 1000, "fnd-69");
    expect((await as(founder).codeReady.me()).team!.members.map((m) => m.userId).sort()).toEqual([founder, friend].sort());
    // Repeating the backfill changes nothing, and only admins may run it.
    expect(await admin.adminBuildFounderTeams()).toMatchObject({ colleaguesPlaced: 0 });
    await expect(as(uid(0)).codeReady.adminBuildFounderTeams()).rejects.toThrow();
    await expect(as(uid(0)).codeReady.adminReferrals()).rejects.toThrow();
  });

  it("counts a current BLS or ACLS final certificate as paid, once, and leaves moved learners alone", async () => {
    const [b, a2, old] = [uid(45), uid(46), uid(47)];
    await db.execute(sql`INSERT INTO certificates (enrollmentId, userId, recipientName, certificateNumber, programType, issueDate, expiryDate) VALUES
      (9001, ${b}, 'B', 'GF-B', 'paeds_resus_bls_phase3', NOW(), DATE_ADD(NOW(), INTERVAL 1 YEAR)),
      (9002, ${a2}, 'A', 'GF-A1', 'bls', NOW(), DATE_ADD(NOW(), INTERVAL 1 YEAR)),
      (9003, ${a2}, 'A', 'GF-A2', 'acls', NOW(), DATE_ADD(NOW(), INTERVAL 1 YEAR)),
      (9004, ${old}, 'O', 'GF-O', 'bls', NOW(), DATE_SUB(NOW(), INTERVAL 1 DAY))`);
    const admin = as(ADMIN, "admin").codeReady;
    const listed = await admin.adminGrandfatherPreview();
    expect(listed.find((r) => r.userId === b)).toMatchObject({ creditKes: 1000 });
    expect(listed.find((r) => r.userId === a2)).toMatchObject({ creditKes: 7000 });
    expect(listed.find((r) => r.userId === old)).toBeUndefined(); // expired
    expect(await admin.adminGrandfatherApply()).toMatchObject({ credited: expect.any(Number) });
    expect((await as(b).codeReady.me()).paidKes).toBe(1000);
    expect((await as(a2).codeReady.me()).paidKes).toBe(7000);
    expect((await admin.adminGrandfatherApply()).credited).toBe(0);
    await expect(as(uid(0)).codeReady.adminGrandfatherApply()).rejects.toThrow();
  });

  it("moves everyone who can be moved, lists the rest, and is safe to repeat", async () => {
    await nerpLearner(uid(86), 30, 5000, 3000);
    await nerpLearner(uid(87), 31, 1000, 2500);
    const admin = as(ADMIN, "admin").codeReady;
    const first = await admin.adminMoveAll();
    expect(first.moved).toBeGreaterThanOrEqual(1);
    expect(first.needsLook.map((n) => n.userId)).toContain(uid(87));
    expect((await as(uid(86)).codeReady.me()).legacy).toMatchObject({ from: "nerp" });
    expect((await as(uid(87)).codeReady.me()).legacy).toBeNull();
    const again = await admin.adminMoveAll();
    expect(again.moved).toBe(0);
  });

  it("emails the team update once to each moved learner and reports who could not be emailed", async () => {
    await db.execute(sql`UPDATE users SET email = 'n86@example.test' WHERE id = ${uid(86)}`);
    const admin = as(ADMIN, "admin").codeReady;
    expect((await admin.adminTeamUpdatePending()).pending).toBeGreaterThanOrEqual(1);
    // A failed send releases the claim so it can be tried again.
    await expect(admin.adminSendTeamUpdate({ userId: uid(86) })).rejects.toThrow(/did not send/);
    mail.works = true;
    try {
      await admin.adminSendTeamUpdate({ userId: uid(86) });
      await expect(admin.adminSendTeamUpdate({ userId: uid(86) })).rejects.toThrow(/already had/);
      const rest = await admin.adminSendTeamUpdates();
      expect(rest.failed.every((f) => /no email/.test(f.reason))).toBe(true);
    } finally {
      mail.works = false;
    }
    await expect(as(uid(0)).codeReady.adminSendTeamUpdates()).rejects.toThrow();
  });

  it("builds the funnel for an admin only", async () => {
    await expect(as(uid(0)).codeReady.adminFunnel({ days: 30 })).rejects.toThrow();
    const f = await as(ADMIN, "admin").codeReady.adminFunnel({ days: 30 });
    expect(f.money.map((s) => s.key)).toEqual(["accounts", "started", "paid_1000", "paid_3000", "paid_5000", "paid_7000"]);
    expect(f.bySource.throughALink.people).toBeGreaterThanOrEqual(2);
    expect(f.movedLearners).toBeGreaterThanOrEqual(1);
    expect(f.team.find((s) => s.key === "in_team")!.count).toBeGreaterThanOrEqual(1);
  });

  describe("AHA card bundles", () => {
    const owedOf = async (id: number) => (await as(id).codeReady.me()).bundle as any;

    it("prices each bundle for a learner, the December offer first, and shows only what is left to pay", async () => {
      const cases: [number, { track: "code_ready" | "bls_only"; blsCard: boolean; aclsCard: boolean }, number][] = [
        [100, { track: "bls_only", blsCard: true, aclsCard: false }, 5500],
        [101, { track: "code_ready", blsCard: false, aclsCard: true }, 15000],
        [102, { track: "code_ready", blsCard: true, aclsCard: true }, 19500],
        [103, { track: "code_ready", blsCard: false, aclsCard: false }, 7000],
        [104, { track: "bls_only", blsCard: false, aclsCard: false }, 4000],
      ];
      for (const [n, choice, owed] of cases) {
        const l = as(uid(n));
        await pay(uid(n), 1000, `bundle-${n}`);
        await l.codeReady.chooseBundle(choice);
        const b = await owedOf(uid(n));
        expect(JSON.stringify(b)).toContain(String(owed));
        expect((await l.codeReady.me()).track).toBe(choice.track);
      }
      const list = await as(uid(100)).codeReady.bundles();
      expect(list.offerOpen).toBe(true);
      const price = (k: string) => list.bundles.find((b: any) => b.key === k)!;
      expect(price("bls_card").priceKes).toBe(5500);
      expect(price("cr_acls_card").priceKes).toBe(15000);
      expect(price("cr_both_cards").priceKes).toBe(19500);
      expect(price("code_ready").priceKes).toBe(7000);
      expect([price("bls").standardKes, price("bls_card").standardKes, price("code_ready").standardKes, price("cr_bls_card").standardKes, price("cr_acls_card").standardKes, price("cr_both_cards").standardKes]).toEqual([4000, 7500, 7000, 10500, 17500, 21000]);
    });

    it("lets a solo learner book a hands-on day with no team, and keeps BLS only learners to the BLS station", async () => {
      const solo = uid(103);
      await pay(solo, 6000, "solo-rest");
      const me = await as(solo).codeReady.me();
      expect(me.paidKes).toBe(7000);
      const requested = await as(solo).codeReady.requestHandsOnDay({ note: "solo test" } as any);
      expect(requested).toBeTruthy();
      const hands = await as(solo).codeReady.myHandsOnDay();
      expect(JSON.stringify(hands)).toContain("hasTeam");
      await expect(as(uid(104)).codeReady.requestHandsOnDay({ note: "bls only" } as any)).rejects.toThrow();
    });
  });

  it("does not let a non-admin record payments", async () => {
    await expect(as(uid(0)).codeReady.adminRecordPayment({ userId: uid(0), amountKes: 1000, kind: "cash", reference: "sneaky" })).rejects.toThrow();
  });
});
