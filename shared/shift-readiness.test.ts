import { describe, expect, it } from "vitest";
import {
  CRASH_CART_ITEMS,
  legacyCrashCartFlags,
  missingCrashCartItems,
  shiftHasStarted,
  shiftStartInstant,
} from "./shift-readiness";

describe("shift start lock (Africa/Nairobi)", () => {
  it("converts a Nairobi start time to the right UTC instant", () => {
    expect(shiftStartInstant("2026-12-06", "07:30:00")).toBe(Date.UTC(2026, 11, 6, 4, 30));
    expect(shiftStartInstant(new Date("2026-12-06T00:00:00.000Z"), "21:30")).toBe(Date.UTC(2026, 11, 6, 18, 30));
  });
  it("is closed before the start and open from the start", () => {
    const start = Date.UTC(2026, 11, 6, 4, 30);
    expect(shiftHasStarted(start - 60_000, "2026-12-06", "07:30:00")).toBe(false);
    expect(shiftHasStarted(start, "2026-12-06", "07:30:00")).toBe(true);
    expect(shiftHasStarted(new Date(start + 3_600_000), "2026-12-06", "07:30:00")).toBe(true);
  });
  it("does not block when the start time is unknown", () => {
    expect(shiftHasStarted(0, "2026-12-06", null)).toBe(true);
  });
});

describe("crash cart checklist", () => {
  it("has unique codes across the five sections", () => {
    const codes = CRASH_CART_ITEMS.map((i) => i.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it("lists exactly what was not ticked, critical first", () => {
    const present = CRASH_CART_ITEMS.map((i) => i.code).filter((c) => c !== "med_atropine" && c !== "med_adrenaline");
    const missing = missingCrashCartItems(present);
    expect(missing.map((m) => m.code)).toEqual(["med_adrenaline", "med_atropine"]);
    expect(missing[0]).toMatchObject({ section: "Medications", critical: true });
  });
  it("derives the legacy flags", () => {
    const all = CRASH_CART_ITEMS.map((i) => i.code);
    expect(Object.values(legacyCrashCartFlags(all)).every(Boolean)).toBe(true);
    expect(legacyCrashCartFlags(all.filter((c) => c !== "circ_io")).hasIoNeedles).toBe(false);
  });
});

describe("crash cart items are separate", () => {
  it("lets one half of a pair be present while the other is missing", () => {
    const all = CRASH_CART_ITEMS.map((i) => i.code);
    const withoutDriver = missingCrashCartItems(all.filter((c) => c !== "circ_io_driver"));
    expect(withoutDriver.map((m) => m.code)).toEqual(["circ_io_driver"]);
    const withoutPadsAdult = missingCrashCartItems(all.filter((c) => c !== "circ_defib_pads_adult"));
    expect(withoutPadsAdult.map((m) => m.code)).toEqual(["circ_defib_pads_adult"]);
    expect(legacyCrashCartFlags(all.filter((c) => c !== "circ_io_driver")).hasIoNeedles).toBe(false);
  });
});
