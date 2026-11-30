import { describe, expect, it } from "vitest";
import { generateReadinessBriefPdf } from "./readiness-brief-pdf";
import { buildInstitutionBrief } from "../../shared/readiness-brief";

const PNG_1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const brief = buildInstitutionBrief({ scopeLabel: "Consolata Hospital Mathari", departments: [], openCriticalGaps: 0, readinessChecks30d: 0, notReadyChecks30d: 0, roleDeclines: [], focus: "learning" });

async function render(brand?: Parameters<typeof generateReadinessBriefPdf>[0]["brand"]) {
  const chunks: Buffer[] = [];
  for await (const c of generateReadinessBriefPdf({ title: "Learning and CPD brief", subtitle: "x", brief, brand })) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}

describe("branded brief PDF", () => {
  it("renders with the institution name, colour and logo", async () => {
    const pdf = await render({ name: "Consolata Hospital Mathari", accent: "#1e3a8a", logoPng: PNG_1x1 });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1500);
  });
  it("still renders when the logo cannot be drawn", async () => {
    const pdf = await render({ name: "Consolata Hospital Mathari", accent: "#1e3a8a", logoPng: Buffer.from("not a png") });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
  it("still renders the plain Paeds Resus version without a brand", async () => {
    expect((await render()).subarray(0, 5).toString()).toBe("%PDF-");
  });
});
