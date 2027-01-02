import { describe, expect, it } from "vitest";
import { communityShareMessage, communityShareUrl, whatsappShareUrl } from "./ShareCommunityButton";

describe("community sharing", () => {
  it("builds the public community simulations URL without requiring authentication", () => {
    expect(communityShareUrl("https://www.paedsresus.com")).toBe("https://www.paedsresus.com/code-ready-community");
  });

  it("keeps the destination URL in the WhatsApp message and encodes it once", () => {
    const url = communityShareUrl("https://www.paedsresus.com");
    const message = communityShareMessage(url);
    const shareUrl = whatsappShareUrl(message);
    expect(shareUrl).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(new URL(shareUrl).searchParams.get("text") ?? "")).toContain(url);
    expect(decodeURIComponent(new URL(shareUrl).searchParams.get("text") ?? "")).toContain("free Paeds Resus Community Simulations");
  });
});
