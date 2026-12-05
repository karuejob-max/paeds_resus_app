import { describe, expect, it } from "vitest";
import { parseAttribution } from "./attribution";

describe("parseAttribution", () => {
  it("reads utm tags", () => {
    const a = parseAttribution("?utm_source=WhatsApp&utm_medium=Status&utm_campaign=NERP-Dec", "", "/programs/nerp-acls", "paedsresus.com");
    expect(a).toMatchObject({ source: "whatsapp", medium: "status", campaign: "nerp-dec", landing: "/programs/nerp-acls" });
  });
  it("classifies social and search referrers", () => {
    expect(parseAttribution("", "https://l.facebook.com/x", "/", "paedsresus.com")).toMatchObject({ source: "facebook", medium: "social" });
    expect(parseAttribution("", "https://www.google.com/", "/", "paedsresus.com")).toMatchObject({ source: "google", medium: "organic" });
  });
  it("ignores own site and defaults to direct", () => {
    expect(parseAttribution("", "https://www.paedsresus.com/about", "/", "www.paedsresus.com")).toMatchObject({ source: "direct", medium: "none" });
  });
  it("treats an invite ref as referral", () => {
    expect(parseAttribution("?ref=abc123", "", "/invite", "paedsresus.com")).toMatchObject({ source: "invite", medium: "referral", ref: "abc123" });
  });
  it("strips unsafe characters", () => {
    expect(parseAttribution("?utm_source=<script>x", "", "/", "p.com").source).toBe("scriptx");
  });
});
