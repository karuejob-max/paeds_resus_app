import { beforeEach, describe, expect, it, vi } from "vitest";

const scope = vi.fn();
const holds = vi.fn();
vi.mock("./institution-scope", () => ({ resolveFullInstitutionScope: (...args: unknown[]) => scope(...args) }));
vi.mock("./institution-product-roles", () => ({ userHoldsProductRole: (...args: unknown[]) => holds(...args) }));

import { resolveCpdSessionOperator } from "./cpd-session-authority";

const user = { id: 9, role: "user", email: "x@y.z" };

describe("who may run CPD sessions", () => {
  beforeEach(() => {
    scope.mockReset();
    holds.mockReset().mockResolvedValue(false);
  });

  it.each(["admin", "chair", "department"] as const)("a %s role runs sessions for every department", async kind => {
    scope.mockResolvedValue({ kind, departmentIds: kind === "department" ? [4] : null });
    expect(await resolveCpdSessionOperator({}, user, 3)).toEqual({ roleKey: "cpd_coordinator", departmentIds: null });
  });

  it("a CPD Portal coordinator or reviewer role is enough", async () => {
    scope.mockResolvedValue({ kind: "none", departmentIds: [] });
    holds.mockResolvedValue(true);
    expect(await resolveCpdSessionOperator({}, user, 3)).toEqual({ roleKey: "cpd_coordinator", departmentIds: null });
  });

  it("an ordinary member cannot run sessions", async () => {
    scope.mockResolvedValue({ kind: "none", departmentIds: [] });
    expect(await resolveCpdSessionOperator({}, user, 3)).toBeNull();
  });
});
