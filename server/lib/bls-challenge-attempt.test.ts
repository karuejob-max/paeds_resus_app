import { describe, expect, it } from "vitest";
import { BLS_ATTEMPT_MAX_PER_HOUR, recordBlsChallengeAttempt } from "./bls-challenge-attempt";
import { createBlsChallengeToken } from "./challenge-token";
import { encodeReferralCode } from "./referral-code";

const FULL = ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "comp_adult", "ratio_30_2", "attach_aed", "aed_analyse", "deliver_shock", "resume_cpr", "hand_over_ems"];
const token = (score: number) => createBlsChallengeToken({ scenarioId: "adult-witnessed-collapse", score });
const ref = encodeReferralCode(42);

function fakeDb(recent = 0) {
  const inserted: any[] = [];
  return { inserted, select: () => ({ from: () => ({ where: async () => [{ n: recent }] }) }), insert: () => ({ values: async (v: any) => { inserted.push(v); } }) };
}

describe("recordBlsChallengeAttempt", () => {
  it("tells the sharer a colleague beat them, with the replayed score and no name", async () => {
    const db = fakeDb();
    const r = await recordBlsChallengeAttempt(db, { token: token(60), ref, actions: FULL });
    expect(r).toEqual({ recorded: true, beatSharer: true });
    expect(db.inserted[0]).toMatchObject({ userId: 42, type: "bls_challenge_attempt", title: "A colleague beat your BLS score", actionUrl: "/bls-practice?situation=adult-witnessed-collapse", read: false });
    expect(db.inserted[0].body).toContain("100%");
    expect(db.inserted[0].body).toContain("you scored 60%");
  });

  it("tells the sharer their link works when they are still ahead", async () => {
    const db = fakeDb();
    // A perfect run cannot be beaten: sharer 100, visitor 100 is a tie, not a beat.
    const r = await recordBlsChallengeAttempt(db, { token: token(100), ref, actions: FULL });
    expect(r).toEqual({ recorded: true, beatSharer: false });
    expect(db.inserted[0].title).toBe("A colleague tried your BLS challenge");
  });

  it("records nothing for a forged link, a missing sharer, the sharer's own play, or an unfinished run", async () => {
    const db = fakeDb();
    expect((await recordBlsChallengeAttempt(db, { token: token(60).replace(".60.", ".10."), ref, actions: FULL })).reason).toBe("invalid_link");
    expect((await recordBlsChallengeAttempt(db, { token: token(60), ref: undefined, actions: FULL })).reason).toBe("no_sharer");
    expect((await recordBlsChallengeAttempt(db, { token: token(60), ref, actions: FULL, viewerUserId: 42 })).reason).toBe("own_link");
    expect((await recordBlsChallengeAttempt(db, { token: token(60), ref, actions: FULL.slice(0, 3) })).reason).toBe("not_finished");
    expect((await recordBlsChallengeAttempt(db, { token: token(60), ref, actions: ["fly_away"] })).reason).toBe("not_finished");
    expect(db.inserted).toHaveLength(0);
  });

  it("scores a visitor on the patient they were actually given, and refuses a patient the situation does not have", async () => {
    // Same link as ever; the visitor happened to get the patient whose AED advises no shock, so there is no shock step.
    const noShock = FULL.filter((a) => a !== "deliver_shock");
    const db = fakeDb();
    expect(await recordBlsChallengeAttempt(db, { token: token(60), ref, actions: noShock, variant: "no-shock" })).toEqual({ recorded: true, beatSharer: true });
    expect(db.inserted[0].body).toContain("100%");
    // The same actions on the original patient are not a finished run, so nothing is claimed.
    expect((await recordBlsChallengeAttempt(fakeDb(), { token: token(60), ref, actions: noShock })).reason).toBe("not_finished");
    expect((await recordBlsChallengeAttempt(fakeDb(), { token: token(60), ref, actions: FULL, variant: "mild" })).reason).toBe("not_finished");
  });

  it("cannot flood a sharer's inbox", async () => {
    const db = fakeDb(BLS_ATTEMPT_MAX_PER_HOUR);
    expect((await recordBlsChallengeAttempt(db, { token: token(60), ref, actions: FULL })).reason).toBe("rate_limited");
    expect(db.inserted).toHaveLength(0);
  });

  it("never throws if the database fails", async () => {
    const db = { select: () => { throw new Error("down"); } };
    expect(await recordBlsChallengeAttempt(db, { token: token(60), ref, actions: FULL })).toEqual({ recorded: false, reason: "failed" });
  });
});
