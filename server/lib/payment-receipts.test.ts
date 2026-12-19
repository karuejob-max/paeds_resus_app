import { describe, expect, it } from "vitest";
import { buildThankYouEmail } from "./payment-thanks";
import { renderReceiptPdf, signReceiptToken, verifyReceiptToken, type ReceiptData } from "./payment-receipts";

const sample: ReceiptData = {
  source: "payments", paymentId: 42, userId: 7, receiptNumber: "PR-202612-P000042", paidAt: new Date("2026-12-07T09:00:00Z"),
  amountKes: 2500, mpesaReceipt: "TLH1ABC234", phone: null, program: "nerp", title: "Nurses Emergency Readiness Program (NERP)",
  detail: "Instalment 1", paidToDateKes: 2500, totalKes: 15000, balanceKes: 12500, learnerName: "Grace Wanjiru", email: "g@example.com",
};

describe("payment receipts and thank-you", () => {
  it("receipt tokens verify and reject tampering", () => {
    const t = signReceiptToken("payments", 42);
    expect(verifyReceiptToken(t)).toEqual({ source: "payments", paymentId: 42 });
    expect(verifyReceiptToken(t.replace(".42.", ".43."))).toBeNull();
    expect(verifyReceiptToken("p.42.deadbeef")).toBeNull();
  });
  it("thank-you states what was paid for, the balance and the invite", () => {
    const m = buildThankYouEmail(sample, { baseUrl: "https://www.paedsresus.com", code: "abc12", referrals: 1 });
    expect(m.subject).toContain("KES 2,500");
    expect(m.html).toContain("Nurses Emergency Readiness Program");
    expect(m.html).toContain("KES 12,500");
    expect(m.html).toContain("1 of 5");
    expect(m.html).toContain("/api/receipt/");
    expect(m.html).toContain("ref=abc12");
  });
  it("renders a PDF", async () => {
    const pdf = await renderReceiptPdf(sample);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  });
});

describe("Code Ready receipt", () => {
  const receipt: ReceiptData = {
    source: "codeready", paymentId: 7, userId: 1, receiptNumber: "PR-202612-C000007", paidAt: new Date("2026-12-16T09:00:00Z"),
    amountKes: 1000, mpesaReceipt: "ABC123", phone: "254712345678", program: "code_ready", title: "Code Ready",
    detail: "Payment towards BLS and ACLS", paidToDateKes: 1000, totalKes: 7000, balanceKes: 6000, learnerName: "Test Nurse", email: "t@example.com",
  };

  it("points at the team page and the next step, without the NERP or IERP invitation", () => {
    const mail = buildThankYouEmail(receipt, { baseUrl: "https://example.test", code: "X", referrals: 0 });
    expect(mail.text).toContain("https://example.test/code-ready/team");
    expect(mail.html).toContain("Bring a colleague into your cohort");
    expect(mail.html).toContain("KES 2,000 opens ACLS");
    expect(mail.text).not.toContain("nerp-acls");
    expect(mail.html).not.toContain("nerp-acls");
  });
});
