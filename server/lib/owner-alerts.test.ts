import { describe, expect, it } from "vitest";
import { kes, paymentAlertText, renderDigest } from "./owner-alerts";
import { OWNER_ALERT_DDL } from "./owner-alert-ddl";

describe("owner alerts", () => {
  it("words a part-payment with the balance", () => {
    const t = paymentAlertText({ userName: "Sharon", programLabel: "IERP", totalPaidKes: 2500, totalDueKes: 15000, balanceKes: 12500 });
    expect(t.title).toBe("Sharon paid");
    expect(t.body).toContain("KES 2,500 of KES 15,000");
    expect(t.body).toContain("Balance KES 12,500");
  });
  it("says paid in full when nothing is owed", () => {
    expect(paymentAlertText({ userName: null, programLabel: "NERP", totalPaidKes: 15000, totalDueKes: 15000, balanceKes: 0 }).body).toContain("Paid in full");
  });
  it("formats money", () => { expect(kes(15000)).toBe("KES 15,000"); });
  it("renders a digest with every section", () => {
    const counts = [
      { course: "bls" as const, enrolled: 104, phase1: 67, phase1AwaitingProof: 0, phase2: 30, phase3: 22, finalExam: 0, readyForPhase3: 9, readyNoSession: 6 },
      { course: "acls" as const, enrolled: 41, phase1: 20, phase1AwaitingProof: 3, phase2: 8, phase3: 7, finalExam: 1, readyForPhase3: 2, readyNoSession: 2 },
      { course: "nrp" as const, enrolled: 0, phase1: 0, phase1AwaitingProof: 0, phase2: 0, phase3: 0, finalExam: 0, readyForPhase3: 0, readyNoSession: 0 },
    ];
    const d = renderDigest({
      programs: [{ label: "IERP", enrolled: 10, paidInFull: 1, collectedKes: 15000, outstandingKes: 135000 }], newEnrolments: ["A enrolled"], newPayments: ["B paid"], credentialsWaiting: 2, profilesWaiting: 1,
      lifeSupport: { counts, proofsWaiting: 3, examResultsWaiting: 0, ierpEvidenceWaiting: 0, requestedDays: [{ date: "2026-12-15", learners: 4 }], requestLearners: 5 },
    });
    expect(d.subject).toContain("1 new");
    expect(d.text).toContain("IERP: 10 enrolled");
    expect(d.text).toContain("WHAT NEEDS YOU: 4 item(s)");
    expect(d.text).toContain("1. Verify 3 AHA eLearning certificate upload(s)");
    expect(d.text).toContain("8 learner(s) are ready with no hands-on session booked (BLS 6, ACLS 2). Days they asked for most: Tue 15 Dec (4).");
    expect(d.text).toContain("• BLS: 104 enrolled, Phase 1 67, Phase 2 30, Phase 3 22. Ready for Phase 3: 9.");
    expect(d.text).toContain("• ACLS: 41 enrolled, Phase 1 20 (+3 with certificates to check), Phase 2 8, Phase 3 7, final exam 1.");
    expect(d.text).not.toContain("NRP:");
    expect(renderDigest({ programs: [], newEnrolments: [], newPayments: [], credentialsWaiting: 0, profilesWaiting: 0 }).text).toContain("WHAT NEEDS YOU: nothing today");
  });
  it("creates both tables idempotently", () => {
    expect(OWNER_ALERT_DDL).toHaveLength(2);
    for (const s of OWNER_ALERT_DDL) expect(s).toContain("CREATE TABLE IF NOT EXISTS");
  });
});
