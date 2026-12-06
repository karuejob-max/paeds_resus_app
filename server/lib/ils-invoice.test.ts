import { describe, expect, it } from "vitest";
import { buildIlsInvoice, ilsInvoiceNumber, ILS_INVOICE_VALID_DAYS } from "./ils-invoice";

describe("ILSP invoice", () => {
  const order = { id: 42, createdAt: "2026-12-06T10:00:00Z", providerCount: 8, amountPerProviderKes: 7000, totalAmountKes: 56000, paymentStatus: "pending" };
  it("numbers invoices from the order and year", () => {
    expect(ilsInvoiceNumber(42, order.createdAt)).toBe("PR-ILSP-2026-00042");
  });
  it("computes list total, discount and due date", () => {
    const inv = buildIlsInvoice(order, { companyName: "Test Hospital" });
    expect(inv.listTotalKes).toBe(80000);
    expect(inv.discountKes).toBe(24000);
    expect(inv.paid).toBe(false);
    expect(Math.round((inv.dueAt.getTime() - inv.issuedAt.getTime()) / 86400000)).toBe(ILS_INVOICE_VALID_DAYS);
  });
  it("marks completed orders paid and never shows a negative discount", () => {
    const inv = buildIlsInvoice({ ...order, totalAmountKes: 90000, paymentStatus: "completed" }, { companyName: "X" });
    expect(inv.paid).toBe(true);
    expect(inv.discountKes).toBe(0);
  });
});
