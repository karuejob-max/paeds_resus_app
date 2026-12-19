import { describe, it, expect, afterEach, vi } from "vitest";

const sponsored = vi.fn(async () => null as unknown);
vi.mock("./global-entitlements", () => ({ findActiveGlobalEntitlement: (...a: unknown[]) => sponsored(...(a as [])) }));

import { assertMayUseIerp, assertMayUseNerp, OLD_SIGNUPS_CLOSED_MESSAGE } from "./code-ready-launch";

/** A database whose successive lookups return these row lists. */
const dbWith = (...results: unknown[][]) => ({
  select: () => ({ from: () => ({ where: () => ({ limit: async () => results.shift() ?? [] }) }) }),
});

describe("NERP and IERP after Code Ready opens", () => {
  afterEach(() => { delete process.env.CODE_READY_OLD_SIGNUPS_OPEN; sponsored.mockResolvedValue(null); });

  it("turns away a new learner", async () => {
    await expect(assertMayUseNerp(dbWith([]), 1)).rejects.toThrow(OLD_SIGNUPS_CLOSED_MESSAGE);
    await expect(assertMayUseIerp(dbWith([], []), 1)).rejects.toThrow(OLD_SIGNUPS_CLOSED_MESSAGE);
  });

  it("lets a learner already in the programme carry on", async () => {
    await expect(assertMayUseNerp(dbWith([{ id: 1 }]), 1)).resolves.toBeUndefined();
    await expect(assertMayUseIerp(dbWith([{ id: 1 }]), 1)).resolves.toBeUndefined();
    await expect(assertMayUseIerp(dbWith([], [{ id: 2 }]), 1)).resolves.toBeUndefined();
  });

  it("honours a sponsorship that has not been used yet", async () => {
    sponsored.mockResolvedValue({ id: 9 });
    await expect(assertMayUseIerp(dbWith([], []), 1)).resolves.toBeUndefined();
  });

  it("can be reopened without a code change", async () => {
    process.env.CODE_READY_OLD_SIGNUPS_OPEN = "true";
    await expect(assertMayUseNerp(dbWith([]), 1)).resolves.toBeUndefined();
  });
});
