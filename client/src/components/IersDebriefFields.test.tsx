import { describe, expect, it } from "vitest";
import { toStructuredDebrief } from "./IersDebriefFields";

describe("toStructuredDebrief", () => {
  it("splits went-well lines and drops blanks and too-short fixes", () => {
    expect(
      toStructuredDebrief({
        wentWell: "Fast CPR\n\n  Clear leader  \nx",
        fixes: [
          { title: "  Restock BVM ", priority: "critical" },
          { title: "ab", priority: "low" },
        ],
      })
    ).toEqual({
      wentWell: ["Fast CPR", "Clear leader"],
      improvements: [{ title: "Restock BVM", priority: "critical" }],
    });
  });
});
