import { describe, expect, it } from "vitest";
import { integritySignals, type AttemptRow } from "./acls-integrity";

const row = (o: Partial<AttemptRow>): AttemptRow => ({ userId: 1, kind: "drill", role: "compressor_1", total: 6, passed: true, startedAt: 0, completedAt: 60_000, ...o });

describe("ACLS integrity signals", () => {
  it("flags a pass that is too fast but not a fast fail or a normal pass", () => {
    expect(integritySignals([row({ completedAt: 8_000 })])[0]?.type).toBe("too_fast");
    expect(integritySignals([row({ completedAt: 8_000, passed: false })])).toHaveLength(0);
    expect(integritySignals([row({})])).toHaveLength(0);
  });
  it("uses a lower floor for live role runs", () => {
    expect(integritySignals([row({ kind: "role_run", total: 10, completedAt: 25_000 })])).toHaveLength(0);
    expect(integritySignals([row({ kind: "role_run", total: 10, completedAt: 15_000 })])).toHaveLength(1);
  });
  it("flags five attempts inside an hour once per learner", () => {
    const five = Array.from({ length: 6 }, (_, i) => row({ passed: false, startedAt: i * 60_000, completedAt: i * 60_000 + 40_000 }));
    expect(integritySignals(five).filter((s) => s.type === "rapid_retries")).toHaveLength(1);
    const spread = Array.from({ length: 6 }, (_, i) => row({ passed: false, startedAt: i * 7_200_000, completedAt: i * 7_200_000 + 40_000 }));
    expect(integritySignals(spread)).toHaveLength(0);
  });
});
