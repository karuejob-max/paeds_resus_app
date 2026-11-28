import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

function loadWorker() {
  const handlers: Record<string, (event: unknown) => void> = {};
  const self = {
    location: { origin: "https://example.test" },
    addEventListener: (type: string, fn: (event: unknown) => void) => { handlers[type] = fn; },
    skipWaiting: () => undefined,
    clients: { claim: () => undefined },
  };
  const source = readFileSync(path.resolve(__dirname, "../../public/service-worker.js"), "utf8");
  vm.runInNewContext(source, { self, caches: { match: () => Promise.resolve(undefined), open: () => Promise.resolve({ put: () => undefined }), keys: () => Promise.resolve([]), delete: () => Promise.resolve(true) }, fetch: () => Promise.resolve({ status: 500, clone: () => ({}) }), URL, Response, Promise, clients: {} });
  return handlers;
}

function fetchEvent(pathname: string, init: { method?: string; mode?: string } = {}) {
  let responded = false;
  return {
    event: {
      request: { method: init.method ?? "GET", url: `https://example.test${pathname}`, mode: init.mode ?? "cors" },
      respondWith: () => { responded = true; },
    },
    wasHandled: () => responded,
  };
}

describe("service worker caching policy", () => {
  const handlers = loadWorker();

  it("never intercepts personal API responses", () => {
    for (const p of ["/api/trpc/auth.me", "/api/trpc/provider.getProfile", "/api/trpc/institutionAccountability.getMyCredentials"]) {
      const { event, wasHandled } = fetchEvent(p);
      handlers.fetch(event);
      expect(wasHandled(), p).toBe(false);
    }
  });

  it("only caches the non-personal calculators", () => {
    const { event, wasHandled } = fetchEvent("/api/trpc/drugCalculations.compute");
    handlers.fetch(event);
    expect(wasHandled()).toBe(true);
  });

  it("serves fingerprinted bundles and page loads but leaves other requests alone", () => {
    const hashed = fetchEvent("/assets/index-T4W-Sp3_.js");
    handlers.fetch(hashed.event);
    expect(hashed.wasHandled()).toBe(true);
    const nav = fetchEvent("/home", { mode: "navigate" });
    handlers.fetch(nav.event);
    expect(nav.wasHandled()).toBe(true);
    const other = fetchEvent("/assets/course-images/a.png");
    handlers.fetch(other.event);
    expect(other.wasHandled()).toBe(false);
    const post = fetchEvent("/api/trpc/x", { method: "POST" });
    handlers.fetch(post.event);
    expect(post.wasHandled()).toBe(false);
  });
});
