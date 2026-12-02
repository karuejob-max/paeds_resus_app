import { describe, expect, it } from "vitest";
import { analyseItems, MIN_ATTEMPTS_FOR_FLAG } from "./acls-item-analysis";

describe("item analysis", () => {
  it("flags by difficulty only once there is enough data", () => {
    const r = analyseItems([
      { itemId: "a", attempts: 3, correct: 0 },
      { itemId: "b", attempts: MIN_ATTEMPTS_FOR_FLAG, correct: 1 },
      { itemId: "c", attempts: 20, correct: 6 },
      { itemId: "d", attempts: 40, correct: 40 },
      { itemId: "e", attempts: 20, correct: 14 },
    ]);
    const f = Object.fromEntries(r.map((x) => [x.itemId, x.flag]));
    expect(f).toEqual({ a: "low_data", b: "check_key", c: "too_hard", d: "too_easy", e: null });
  });
  it("sorts hardest first and low-data last", () => {
    const r = analyseItems([{ itemId: "x", attempts: 2, correct: 0 }, { itemId: "y", attempts: 20, correct: 15 }, { itemId: "z", attempts: 20, correct: 5 }]);
    expect(r.map((x) => x.itemId)).toEqual(["z", "y", "x"]);
  });
});
