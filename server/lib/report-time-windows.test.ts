import { describe, it, expect } from "vitest";
import { rollingHoursAgo } from "./report-time-windows";

describe("rollingHoursAgo", () => {
  it("returns a timestamp approximately lastDays * 24h before now", () => {
    const lastDays = 7;
    const d = rollingHoursAgo(lastDays);
    const diffMs = Date.now() - d.getTime();
    const expected = lastDays * 24 * 60 * 60 * 1000;
    expect(Math.abs(diffMs - expected)).toBeLessThan(2000);
  });
});

describe("rollingHoursAgo call sites", () => {
  it("is always called with DAYS (1-366), never hours", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(dir, e.name)] : []
      );
    const offenders = walk(join(__dirname, "..")).filter(f => /rollingHoursAgo\([^)]*\*\s*24/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
