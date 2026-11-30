import { describe, expect, it } from "vitest";
import { generateCpdCertificatePdf } from "../cpd/certificate";

const ONE_PIXEL_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const base = { fullName: "Jane Doe", cadre: "MSN", eventName: "Sepsis update", eventDate: "2026-11-01", institutionName: "Consolata Hospital Mathari" };

async function pdfOf(extra: object): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const s = generateCpdCertificatePdf({ ...base, ...extra });
  for await (const c of s) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}

describe("CPD certificate logo", () => {
  it("embeds the institution logo as an image", async () => {
    const withLogo = await pdfOf({ logoPng: ONE_PIXEL_PNG });
    const without = await pdfOf({});
    expect(withLogo.subarray(0, 4).toString()).toBe("%PDF");
    expect(withLogo.toString("latin1")).toMatch(/\/Subtype \/Image/);
    expect(without.toString("latin1")).not.toMatch(/\/Subtype \/Image/);
  });
  it("still produces a certificate when the logo is unreadable", async () => {
    const pdf = await pdfOf({ logoPng: Buffer.from("not a png") });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  });
});
