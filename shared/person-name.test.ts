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

import { checkNameParts, composeFullName, splitFullName } from "./person-name";
describe("three name boxes", () => {
  it("splits and joins names", () => {
    expect(splitFullName("Jane Wanjiru Muthoni")).toEqual({ first: "Jane", second: "Wanjiru", surname: "Muthoni" });
    expect(splitFullName("Jane Muthoni")).toEqual({ first: "Jane", second: "", surname: "Muthoni" });
    expect(splitFullName("Mary Jane Wanjiru Kamau")).toEqual({ first: "Mary", second: "Jane Wanjiru", surname: "Kamau" });
    expect(composeFullName({ first: " Jane ", second: "", surname: "Muthoni" })).toBe("Jane Muthoni");
  });
  it("needs every box unless the person has two names", () => {
    expect(checkNameParts({ first: "Jane", second: "", surname: "Muthoni" }).ok).toBe(false);
    expect(checkNameParts({ first: "Jane", second: "", surname: "Muthoni" }, { onlyTwoNames: true }).ok).toBe(true);
    expect(checkNameParts({ first: "Jane", second: "Wanjiru", surname: "Muthoni" })).toEqual({ ok: true, name: "Jane Wanjiru Muthoni" });
    expect(checkNameParts({ first: "", second: "Wanjiru", surname: "Muthoni" }).ok).toBe(false);
  });
});

import { capitalizeNameWords } from "./person-name";
describe("capitalizeNameWords", () => {
  it("capitalises each part", () => expect(capitalizeNameWords("esther wairimu mwangi")).toBe("Esther Wairimu Mwangi"));
  it("handles hyphens and apostrophes", () => expect(capitalizeNameWords("mary-jane o'neil")).toBe("Mary-Jane O'Neil"));
  it("keeps typed capitals", () => expect(capitalizeNameWords("McDonald")).toBe("McDonald"));
  it("works while typing", () => expect(capitalizeNameWords("j")).toBe("J"));
});
