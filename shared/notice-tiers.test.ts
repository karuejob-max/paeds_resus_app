import { describe, expect, it } from "vitest";
import { inQuietHours, pushPolicy, shiftRoleTier, shouldPush } from "./notice-tiers";

const at = (hourNairobi: number) => new Date(Date.UTC(2026, 11, 4, (hourNairobi + 21) % 24, 0, 0));

describe("notice tiers", () => {
  it("routine notices never push", () => expect(shouldPush({ tier: "routine", now: at(10), pushesToday: 0 })).toBe(false));
  it("critical always pushes, even at night and over the cap", () => {
    expect(shouldPush({ tier: "critical", now: at(2), pushesToday: 50 })).toBe(true);
    expect(pushPolicy("critical").requireInteraction).toBe(true);
  });
  it("important pushes are quiet at night and capped per day", () => {
    expect(inQuietHours(at(22))).toBe(true);
    expect(inQuietHours(at(5))).toBe(true);
    expect(inQuietHours(at(9))).toBe(false);
    expect(shouldPush({ tier: "important", now: at(22), pushesToday: 0 })).toBe(false);
    expect(shouldPush({ tier: "important", now: at(9), pushesToday: 2 })).toBe(true);
    expect(shouldPush({ tier: "important", now: at(9), pushesToday: 3 })).toBe(false);
    expect(pushPolicy("important").requireInteraction).toBe(false);
  });
  it("a role for a shift starting soon is critical", () => {
    expect(shiftRoleTier(6)).toBe("critical");
    expect(shiftRoleTier(48)).toBe("important");
  });
});
