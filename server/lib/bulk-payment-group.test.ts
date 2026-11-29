import { describe, expect, it } from "vitest";
import { bulkGroupTransactionId, MPESA_MAX_TRANSACTION_KES, parseBulkGroupTransactionId } from "./bulk-payment-group";

describe("bulk payment group ids", () => {
  it("round-trips a checkout id and enrolment id", () => {
    const id = bulkGroupTransactionId("ws_CO_30112026101010", 173);
    expect(id).toBe("BULK-GROUP-ws_CO_30112026101010-173");
    expect(parseBulkGroupTransactionId(id)).toEqual({ checkoutRequestId: "ws_CO_30112026101010", enrollmentId: 173 });
  });
  it("does not treat ordinary or malformed transaction ids as a group", () => {
    expect(parseBulkGroupTransactionId("ws_CO_30112026101010")).toBeNull();
    expect(parseBulkGroupTransactionId("BULK-PENDING-5-123")).toBeNull();
    expect(parseBulkGroupTransactionId("BULK-GROUP-abc")).toBeNull();
    expect(parseBulkGroupTransactionId(null)).toBeNull();
  });
  it("keeps the M-Pesa single-transaction limit at KES 250,000", () => {
    expect(MPESA_MAX_TRANSACTION_KES).toBe(250000);
  });
});
