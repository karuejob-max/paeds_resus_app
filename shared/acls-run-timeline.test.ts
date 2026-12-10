import { describe, expect, it } from "vitest";
import { describeRun } from "./acls-stuck-points";
describe("describeRun", () => {
  it("shows what was pressed and the tone of the reply", () => {
    const r = describeRun([{ timestamp: 4, type: "defibrillation", description: "Shock given", judgement: "critical", pressed: "defibrillate" }, { type: "time_advanced", description: "x" }, { type: "ok", text: "Good", action: "start_cpr" }]);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ at: 4, pressed: "defibrillate", tone: "bad" });
    expect(r[1]).toMatchObject({ pressed: "start cpr", tone: "good" });
  });
  it("copes with junk", () => { expect(describeRun(null)).toEqual([]); });
});
