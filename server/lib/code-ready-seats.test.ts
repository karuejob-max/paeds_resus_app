import { describe, expect, it, vi, beforeEach } from "vitest";

const credit = vi.fn();
const paid = vi.fn();
vi.mock("./code-ready-teams", () => ({ creditPayment: (...a: unknown[]) => credit(...a), getPaidKes: (...a: unknown[]) => paid(...a) }));

import { grantCodeReadySeat } from "./code-ready-seats";

describe("grantCodeReadySeat", () => {
  beforeEach(() => { credit.mockReset(); paid.mockReset(); });

  it("credits the institution's payment with a sponsor reference", async () => {
    paid.mockResolvedValue(0); credit.mockResolvedValue({ credited: true });
    expect(await grantCodeReadySeat({}, { userId: 5, institutionId: 9, orderId: 3, institutionPaidKes: 7000 })).toBe(7000);
    expect(credit.mock.calls[0][1]).toMatchObject({ userId: 5, amountKes: 7000, kind: "admin_credit", reference: "ilsp-seat:9:order3-user5" });
  });
  it("adds only what is left when the learner already paid", async () => {
    paid.mockResolvedValue(3000); credit.mockResolvedValue({ credited: true });
    expect(await grantCodeReadySeat({}, { userId: 5, institutionId: 9, orderId: 3, institutionPaidKes: 7000 })).toBe(4000);
  });
  it("does nothing when already fully paid", async () => {
    paid.mockResolvedValue(7000);
    expect(await grantCodeReadySeat({}, { userId: 5, institutionId: 9, orderId: 3, institutionPaidKes: 7000 })).toBe(0);
    expect(credit).not.toHaveBeenCalled();
  });
  it("reports zero on a repeated run", async () => {
    paid.mockResolvedValue(0); credit.mockResolvedValue({ credited: false });
    expect(await grantCodeReadySeat({}, { userId: 5, institutionId: 9, orderId: 3, institutionPaidKes: 7000 })).toBe(0);
  });
  it("never throws", async () => {
    paid.mockResolvedValue(0); credit.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await grantCodeReadySeat({}, { userId: 5, institutionId: 9, orderId: 3, institutionPaidKes: 7000 })).toBe(0);
  });
});
