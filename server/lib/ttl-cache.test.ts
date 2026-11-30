import { describe, expect, it, vi } from "vitest";
import { ttlCached } from "./ttl-cache";

describe("ttlCached", () => {
  it("serves repeat calls from cache until the ttl passes", async () => {
    let t = 0;
    const fn = vi.fn(async (n: number) => n * 2);
    const c = ttlCached(1000, fn, n => String(n), () => t);
    expect(await c(2)).toBe(4);
    expect(await c(2)).toBe(4);
    expect(fn).toHaveBeenCalledTimes(1);
    t = 1500;
    await c(2);
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("shares in-flight calls and does not cache failures", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(1);
    const c = ttlCached(1000, fn as any, () => "k");
    await expect(c(0)).rejects.toThrow("x");
    expect(await c(0)).toBe(1);
    const [a, b] = await Promise.all([c(0), c(0)]);
    expect([a, b]).toEqual([1, 1]);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
