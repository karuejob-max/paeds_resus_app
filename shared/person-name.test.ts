import { describe, expect, it } from "vitest";
import { checkFullName } from "./person-name";

describe("checkFullName", () => {
  it("accepts three names and tidies spacing", () => {
    expect(checkFullName("  Jane   Wanjiru Muthoni ")).toEqual({ ok: true, name: "Jane Wanjiru Muthoni" });
    expect(checkFullName("Mary-Anne O'Neil Kamau").ok).toBe(true);
  });
  it("rejects one or two names unless the person says they have two", () => {
    expect(checkFullName("Jane").ok).toBe(false);
    expect(checkFullName("Jane Muthoni").ok).toBe(false);
    expect(checkFullName("Jane Muthoni", { onlyTwoNames: true }).ok).toBe(true);
    expect(checkFullName("Jane", { onlyTwoNames: true }).ok).toBe(false);
  });
  it("rejects initials, digits and symbols", () => {
    expect(checkFullName("J W Muthoni").ok).toBe(false);
    expect(checkFullName("Jane W4 Muthoni").ok).toBe(false);
    expect(checkFullName("Jane <b> Muthoni").ok).toBe(false);
    expect(checkFullName("").ok).toBe(false);
    expect(checkFullName(undefined).ok).toBe(false);
  });
});
