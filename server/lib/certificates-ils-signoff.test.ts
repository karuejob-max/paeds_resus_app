import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Life-safety regression: the general instructor sign-off must never be able to
 * pass an Institutional Life Support provider. ILS competence is recorded only
 * through the governed practical assessment (checklist, calibration, assessor).
 */

const rows: unknown[][] = [];
function chain() {
  const c: Record<string, unknown> = {};
  const self = () => c;
  for (const m of ["select", "from", "where", "orderBy", "innerJoin", "leftJoin"]) c[m] = self;
  c.limit = () => Promise.resolve(rows.shift() ?? []);
  return c;
}
const fakeDb = {
  select: () => chain(),
  update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
};

vi.mock("../db", () => ({ getDb: async () => fakeDb }));
vi.mock("../lib/ensure-institutional-life-support-catalog", () => ({
  ensureInstitutionalLifeSupportCatalog: async () => undefined,
}));

import { ILS_GOVERNED_SIGNOFF_MESSAGE, signOffPracticalSkills } from "../certificates";

beforeEach(() => {
  rows.length = 0;
});

describe("signOffPracticalSkills for ILS enrolments", () => {
  it("refuses the general instructor sign-off and records nothing", async () => {
    rows.push([{ instructorApprovedAt: new Date(), name: "Approved Instructor" }]); // instructor
    rows.push([{ id: 7, userId: 99, programType: "paeds_resus_ils", paymentStatus: "completed" }]); // enrollment
    const update = vi.spyOn(fakeDb, "update");
    const result = await signOffPracticalSkills(7, 1, "Approved Instructor");
    expect(result.success).toBe(false);
    expect(result.certificateIssued).toBe(false);
    expect(result.error).toBe(ILS_GOVERNED_SIGNOFF_MESSAGE);
    expect(update).not.toHaveBeenCalled();
  });

  it("still requires an approved instructor before anything else", async () => {
    rows.push([{ instructorApprovedAt: null, name: "Not approved" }]);
    const result = await signOffPracticalSkills(7, 1, "Not approved", { ilsGovernedAssessment: true });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/approved instructors/);
  });
});
