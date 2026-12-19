import { describe, expect, it } from "vitest";
import { recordAclsChallengeAttempt } from "./acls-challenge-attempt";
import { createChallengeToken } from "./challenge-token";
import { CHALLENGE_NOTES_MAX_PER_HOUR } from "./challenge-sharer-note";
import { encodeReferralCode } from "./referral-code";
import { ADULT_ACLS_SCENARIOS } from "../../shared/adult-acls-simulation-world";

const id = ADULT_ACLS_SCENARIOS[0].id;
const token = createChallengeToken({ scenarioId: id, score: 82, seconds: 140 });
const ref = encodeReferralCode(42);
function fakeDb(recent = 0) {
  const inserted: any[] = [];
  return { inserted, select: () => ({ from: () => ({ where: async () => [{ n: recent }] }) }), insert: () => ({ values: async (v: any) => { inserted.push(v); } }) };
}

describe("recordAclsChallengeAttempt", () => {
  it("tells the sharer a colleague played their case, takes no score from the visitor, and names nobody", async () => {
    const db = fakeDb();
    expect(await recordAclsChallengeAttempt(db, { token, ref })).toEqual({ recorded: true });
    expect(db.inserted[0]).toMatchObject({ userId: 42, type: "acls_challenge_attempt", domain: "learning", title: "A colleague tried your ACLS challenge", actionUrl: "/simulation-hub", read: false });
    expect(db.inserted[0].body).toContain("you scored 82%");
  });
  it("records nothing for a forged link, no sharer, or the sharer's own play", async () => {
    const db = fakeDb();
    expect((await recordAclsChallengeAttempt(db, { token: token.replace(".82.", ".99."), ref })).reason).toBe("invalid_link");
    expect((await recordAclsChallengeAttempt(db, { token })).reason).toBe("no_sharer");
    expect((await recordAclsChallengeAttempt(db, { token, ref, viewerUserId: 42 })).reason).toBe("own_link");
    expect(db.inserted).toHaveLength(0);
  });
  it("shares one hourly cap with every other programme and never throws", async () => {
    expect((await recordAclsChallengeAttempt(fakeDb(CHALLENGE_NOTES_MAX_PER_HOUR), { token, ref })).reason).toBe("rate_limited");
    expect((await recordAclsChallengeAttempt({ select: () => { throw new Error("down"); } }, { token, ref })).reason).toBe("failed");
  });
});
