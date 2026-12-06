import { describe, expect, it } from "vitest";
import { ILS_CONTRACT_CLAUSES, ilsContractNumber } from "./ils-contract";
import { assertIlsContractApproved } from "../routers/ils-contracts";

const dbWith = (rows: unknown[]) => ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }) });

describe("ILSP agreement", () => {
  it("numbers agreements from id and year", () => {
    expect(ilsContractNumber(7, "2026-12-06T00:00:00Z")).toBe("PR-CON-2026-00007");
  });
  it("covers payment, hands-on cohorts and certificate boundary", () => {
    const text = JSON.stringify(ILS_CONTRACT_CLAUSES);
    expect(text).toContain("7,000");
    expect(text).toContain("cohorts");
    expect(text).toContain("not American Heart Association");
  });
  it("blocks orders until an agreement is approved, but not platform admins", async () => {
    await expect(assertIlsContractApproved(dbWith([]), { role: "user" }, 1)).rejects.toThrow(/Sign the Paeds Resus agreement/);
    await expect(assertIlsContractApproved(dbWith([{ id: 1 }]), { role: "user" }, 1)).resolves.toBeUndefined();
    await expect(assertIlsContractApproved(dbWith([]), { role: "admin" }, 1)).resolves.toBeUndefined();
  });
});
