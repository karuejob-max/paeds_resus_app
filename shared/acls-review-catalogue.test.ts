import { describe, expect, it } from "vitest";
import { ADULT_ACLS_SCENARIOS } from "./adult-acls-simulation-world";
import { ACLS_DRILL_BANK } from "./acls-role-drills";
import { ROLE_CALLS } from "./acls-role-runs";
import { buildReviewCatalogue, contentHash, renderReviewPackMarkdown } from "./acls-review-catalogue";

describe("ACLS review catalogue", () => {
  const items = buildReviewCatalogue();
  it("covers every scenario, role call and drill question exactly once", () => {
    const ids = items.map((i) => i.id); expect(new Set(ids).size).toBe(ids.length);
    for (const s of ADULT_ACLS_SCENARIOS) expect(ids).toContain(`scenario:${s.id}`);
    for (const q of ACLS_DRILL_BANK) expect(ids).toContain(`drill:${q.id}`);
    const calls = Object.values(ROLE_CALLS).reduce((n, r) => n + Object.keys(r).length, 0);
    expect(items.filter((i) => i.kind === "role_call").length).toBe(calls);
  });
  it("marks the correct answer on every question item and gives a source", () => {
    for (const i of items.filter((x) => x.kind === "role_call" || x.kind === "drill")) { expect(i.lines.filter((l) => l.startsWith("CORRECT")).length, i.id).toBe(1); expect(i.source.length).toBeGreaterThan(5); }
  });
  it("changes the hash when wording changes and not otherwise", () => {
    expect(contentHash({ a: 1 })).toBe(contentHash({ a: 1 })); expect(contentHash({ a: 1 })).not.toBe(contentHash({ a: 2 }));
    expect(buildReviewCatalogue().map((i) => i.hash)).toEqual(items.map((i) => i.hash));
  });
  it("renders a pack with status and flag counts", () => {
    const md = renderReviewPackMarkdown(items, { "scenario:pea": { status: "approved" } }, { "drill:scribe-1": 2 });
    expect(md).toContain("Status: approved"); expect(md).toContain("2 open learner flags"); expect(md).toContain("[ ] approved");
  });
});
