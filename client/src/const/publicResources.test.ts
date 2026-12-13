import { describe, expect, it } from "vitest";
import { PUBLIC_RESOURCES } from "./publicResources";

describe("ACLS public authority resource", () => {
  it("contains approved pricing, Kenya intent, and practical-session boundaries", () => {
    const resource = PUBLIC_RESOURCES.find((item) => item.slug === "acls-course-cost-kenya");
    expect(resource).toBeDefined();

    const text = [
      resource?.title,
      resource?.summary,
      resource?.question,
      ...(resource?.body ?? []),
    ].join(" ");

    expect(text).toContain("ACLS training in Kenya");
    expect(text).toContain("KES 17,500 per person");
    expect(text).toContain("Black November offer");
    expect(text).toContain("practical megacode session");
    expect(text).not.toContain("Consolata Hospital Mathari");
  });
});

describe("Hospital preparedness resources", () => {
  it("has the preparedness guides with approved prices and safe wording", () => {
    const text = PUBLIC_RESOURCES.map(r => [r.title, ...r.body].join(" ")).join(" ");
    expect(PUBLIC_RESOURCES.some(r => r.slug === "hospital-preparedness-kenya")).toBe(true);
    expect(text).toContain("You start with KES 2,500 by M-Pesa and pay the rest of the KES 15,000 in instalments");
    expect(text).toContain("An expired licence is accepted");
    expect(text).not.toMatch(/guarantee/i);
    expect(new Set(PUBLIC_RESOURCES.map(r => r.slug)).size).toBe(PUBLIC_RESOURCES.length);
  });
});
