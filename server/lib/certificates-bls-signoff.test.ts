import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: unknown[][] = [];
let assessmentRows: unknown[] = [];
function chain() {
  const c: Record<string, unknown> = {};
  const self = () => c;
  for (const m of ["select", "from", "where", "orderBy", "innerJoin", "leftJoin"]) c[m] = self;
  c.limit = () => Promise.resolve(rows.shift() ?? []);
  return c;
}
const fakeDb = {
  select: () => chain(),
  execute: async () => [assessmentRows],
  update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
};
vi.mock("../db", () => ({ getDb: async () => fakeDb }));
vi.mock("../lib/ensure-institutional-life-support-catalog", () => ({ ensureInstitutionalLifeSupportCatalog: async () => undefined }));

import { signOffPracticalSkills } from "../certificates";

beforeEach(() => { rows.length = 0; assessmentRows = []; });

describe("signOffPracticalSkills for BLS", () => {
  it("refuses sign-off until a passing skills checklist is on file", async () => {
    rows.push([{ instructorApprovedAt: new Date(), name: "I" }]);
    rows.push([{ id: 5, userId: 9, programType: "bls", paymentStatus: "completed" }]);
    const update = vi.spyOn(fakeDb, "update");
    const r = await signOffPracticalSkills(5, 1, "I");
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/skills checklist/i);
    expect(update).not.toHaveBeenCalled();
  });
});
