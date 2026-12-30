import { describe, expect, it } from "vitest";
import { paymentBlockedMessage, readCodeReadyReconciliation } from "./code-ready-reconciliation";

type Result = unknown[];

function fakeDb(results: Result[]) {
  let call = 0;
  return {
    select() {
      const result = results[call++] ?? [];
      const chain: any = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve(result),
        then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
      };
      return chain;
    },
  };
}

function rows({ enrollment = [], ledger = [], nerp = [], ierp = [], direct = [], external = [], certificates = [] }: {
  enrollment?: Result;
  ledger?: Result;
  nerp?: Result;
  ierp?: Result;
  direct?: Result;
  external?: Result;
  certificates?: Result;
} = {}) {
  return [enrollment, ledger, nerp, ierp, direct, external, certificates];
}

describe("Code Ready reconciliation", () => {
  it("marks a clean new Code Ready learner clear and payment-allowed", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ enrollment: [{ paidKes: 1000, movedAt: null, movedFrom: null }], ledger: [{ amountKes: 1000 }] })), 1);
    expect(result.status).toBe("clear");
    expect(result.paymentAllowed).toBe(true);
    expect(result.sources.paymentLedgerKes).toBe(1000);
  });

  it("does not convert a direct BLS course into Code Ready payment", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ direct: [{ programType: "bls" }] })), 2);
    expect(result.status).toBe("completion_access_overlap");
    expect(result.paymentAllowed).toBe(true);
    expect(result.sources.directCourseEvidence.bls).toBe(1);
    expect(result.sources.codeReadyPaidKes).toBe(0);
  });

  it("keeps free or granted BLS access informational and does not block payment", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ enrollment: [{ paidKes: 0, movedAt: null, movedFrom: null }], direct: [{ programType: "bls" }] })), 3);
    expect(result.status).toBe("completion_access_overlap");
    expect(result.financiallyAmbiguous).toBe(false);
    expect(result.paymentAllowed).toBe(true);
  });

  it("keeps a moved NERP learner with the AHA card agreement payable", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ enrollment: [{ paidKes: 5000, movedAt: new Date(), movedFrom: "nerp", keepsAclsCard: true }], ledger: [{ amountKes: 5000 }] })), 4);
    expect(result.status).toBe("clear");
    expect(result.paymentAllowed).toBe(true);
    expect(result.sources.movedFrom).toBe("nerp");
  });

  it("keeps a moved NERP learner who dropped the card payable when the ledger agrees", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ enrollment: [{ paidKes: 3000, movedAt: new Date(), movedFrom: "nerp", keepsAclsCard: false }], ledger: [{ amountKes: 3000 }] })), 5);
    expect(result.status).toBe("clear");
    expect(result.paymentAllowed).toBe(true);
  });

  it("flags simultaneous active IERP and NERP records for review", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ nerp: [{ id: 10 }], ierp: [{ id: 11 }] })), 6);
    expect(result.status).toBe("legacy_review");
    expect(result.financiallyAmbiguous).toBe(true);
    expect(result.paymentAllowed).toBe(false);
    expect(paymentBlockedMessage(result)).toContain("previous programme records");
  });

  it("preserves completed BLS and ACLS evidence without treating it as payment", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ enrollment: [{ paidKes: 1000, movedAt: null, movedFrom: null }], ledger: [{ amountKes: 1000 }], direct: [{ programType: "bls" }, { programType: "acls" }], certificates: [{ programType: "bls" }, { programType: "acls" }] })), 7);
    expect(result.status).toBe("completion_access_overlap");
    expect(result.paymentAllowed).toBe(true);
    expect(result.sources.directCourseEvidence).toEqual({ bls: 1, acls: 1 });
    expect(result.sources.certificates).toEqual({ bls: 1, acls: 1 });
    expect(result.sources.codeReadyPaidKes).toBe(1000);
  });

  it("blocks payment when the enrolment total and payment ledger disagree", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ enrollment: [{ paidKes: 2000, movedAt: null, movedFrom: null }], ledger: [{ amountKes: 1000 }] })), 8);
    expect(result.status).toBe("payment_mismatch");
    expect(result.financiallyAmbiguous).toBe(true);
    expect(result.paymentAllowed).toBe(false);
    expect(paymentBlockedMessage(result)).toContain("payment records need review");
  });

  it("blocks a moved learner with no recorded source pathway", async () => {
    const result = await readCodeReadyReconciliation(fakeDb(rows({ enrollment: [{ paidKes: 1000, movedAt: new Date(), movedFrom: null }], ledger: [{ amountKes: 1000 }] })), 9);
    expect(result.status).toBe("legacy_review");
    expect(result.paymentAllowed).toBe(false);
  });
});
