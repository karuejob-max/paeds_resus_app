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
    const d = renderDigest({ programs: [{ label: "IERP", enrolled: 10, paidInFull: 1, collectedKes: 15000, outstandingKes: 135000 }], newEnrolments: ["A enrolled"], newPayments: ["B paid"], credentialsWaiting: 2, profilesWaiting: 1, needSimulation: ["C (ACLS)"] });
    expect(d.subject).toContain("1 new");
    expect(d.text).toContain("IERP: 10 enrolled");
    expect(d.text).toContain("WAITING FOR YOU: 2 credential(s), 1 intern posting letter(s)");
    expect(d.text).toContain("C (ACLS)");
  });
  it("creates both tables idempotently", () => {
    expect(OWNER_ALERT_DDL).toHaveLength(2);
    for (const s of OWNER_ALERT_DDL) expect(s).toContain("CREATE TABLE IF NOT EXISTS");
  });
});
