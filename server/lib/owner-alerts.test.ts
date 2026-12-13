import { describe, expect, it } from "vitest";
import { digestActionItems, kes, paymentAlertText, renderDigest } from "./owner-alerts";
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
    }, { date: "2026-12-13", generatedAt: new Date("2026-12-13T04:30:00Z") });
    expect(d.subject).toBe("Paeds Resus | Daily operations brief — Sunday, 13 December 2026 | 4 actions");
    expect(d.text).toContain("IERP: 10 enrolled");
    expect(d.text).toContain("1) Verify 3 AHA certificates");
    expect(d.text).toContain("Schedule a hands-on session");
    expect(d.text).toContain("8 learners are ready for Phase 3 but do not have a session booked.");
    expect(d.text).toContain("BLS: 104 enrolled · Phase 1 67 · Phase 2 30 · Phase 3 22 · Ready/no session 6");
    expect(d.text).toContain("ACLS: 41 enrolled · Phase 1 20 · Phase 2 8 · Phase 3 7 · Ready/no session 2");
    expect(d.text).not.toContain("NRP:");
    expect(d.html).toContain("Daily operations brief");
    expect(d.html).toContain("Review certificates");
    expect(d.html).toContain("/admin/aha-proof-review");
    expect(d.html).not.toContain("<pre");
  });
  it("returns structured actions with stable links and urgency", () => {
    const actions = digestActionItems({ programs: [], newEnrolments: [], newPayments: [], credentialsWaiting: 1, profilesWaiting: 0 });
    expect(actions).toEqual([{ title: "Review 1 professional credential", detail: "Submitted credentials are waiting for your decision.", actionLabel: "Review credentials", actionUrl: "/admin/credential-verification", severity: "attention" }]);
  });
  it("renders a calm empty state without an old-style preformatted block", () => {
    const d = renderDigest({ programs: [], newEnrolments: [], newPayments: [], credentialsWaiting: 0, profilesWaiting: 0 }, { date: "2026-12-13", generatedAt: new Date("2026-12-13T04:30:00Z") });
    expect(d.subject).toContain("All clear");
    expect(d.text).toContain("Nothing requires your attention today.");
    expect(d.html).toContain("Nothing requires your attention today.");
    expect(d.html).not.toContain("<pre");
  });
  it("splits learner progress by programme", () => {
    const counts = [
      { course: "bls" as const, enrolled: 104, phase1: 67, phase2: 30, phase3: 22, readyNoSession: 6 },
      { course: "acls" as const, enrolled: 41, phase1: 20, phase2: 8, phase3: 7, readyNoSession: 2 },
    ];
    const split = renderDigest({
      programs: [], newEnrolments: [], newPayments: [], credentialsWaiting: 0, profilesWaiting: 0,
      lifeSupport: { counts, byProgramme: [{ programme: "nerp", label: "NERP", learners: 6, counts: [counts[0]] }, { programme: "free_access", label: "Joined during free access (no programme, purchase or waiver)", learners: 21, counts: [counts[1]] }], proofsWaiting: 0, examResultsWaiting: 0, ierpEvidenceWaiting: 0, requestedDays: [], requestLearners: 0 },
    } as any, { date: "2026-12-13", generatedAt: new Date("2026-12-13T04:30:00Z") });
    expect(split.text).toContain("By programme\nNERP: 6 learner(s)\n  BLS: 104 enrolled · Phase 1 67 · Phase 2 30 · Phase 3 22");
    expect(split.text).toContain("Joined during free access (no programme, purchase or waiver): 21 learner(s)");
    expect(split.html).toContain("By programme");
  });
  it("creates both tables idempotently", () => {
    expect(OWNER_ALERT_DDL).toHaveLength(2);
    for (const s of OWNER_ALERT_DDL) expect(s).toContain("CREATE TABLE IF NOT EXISTS");
  });
});
