import { describe, expect, it } from "vitest";
import { ACCENT_PRESETS, accentOrDefault, checkAccent, contrastWithWhite, decodeLogoDataUrl, DEFAULT_ACCENT, inspectLogoPng } from "./institution-branding";

// A valid 1x1 PNG (IHDR, IDAT, IEND).
const PNG_1x1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const bytes = (b64: string) => decodeLogoDataUrl(`data:image/png;base64,${b64}`)!;

describe("accent colour", () => {
  it("every preset is readable with white text", () => {
    for (const p of ACCENT_PRESETS) expect(contrastWithWhite(p.hex), p.name).toBeGreaterThanOrEqual(4.5);
  });
  it("rejects light colours and malformed values, and falls back to the default", () => {
    expect(checkAccent("#ffff00").ok).toBe(false);
    expect(checkAccent("red").ok).toBe(false);
    expect(accentOrDefault("#ffff00")).toBe(DEFAULT_ACCENT);
    expect(accentOrDefault(null)).toBe(DEFAULT_ACCENT);
    expect(accentOrDefault("#1E3A8A")).toBe("#1e3a8a");
  });
});

describe("logo checks", () => {
  it("accepts a plain PNG", () => {
    expect(inspectLogoPng(bytes(PNG_1x1))).toEqual({ ok: true, width: 1, height: 1 });
  });
  it("refuses things that are not a PNG", () => {
    expect(inspectLogoPng(new TextEncoder().encode("<svg onload=alert(1)></svg>".repeat(5))).ok).toBe(false);
    expect(decodeLogoDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBeNull();
    expect(decodeLogoDataUrl("data:image/png;base64,@@@")).toBeNull();
  });
  it("refuses a PNG that carries extra chunks such as text", () => {
    const base = Array.from(bytes(PNG_1x1));
    // Insert a tEXt chunk right after IHDR (offset 8 + 25).
    const text = [0, 0, 0, 1, 0x74, 0x45, 0x58, 0x74, 0x41, 0, 0, 0, 0];
    const tampered = new Uint8Array([...base.slice(0, 33), ...text, ...base.slice(33)]);
    expect(inspectLogoPng(tampered).ok).toBe(false);
  });
  it("refuses oversized files", () => {
    expect(inspectLogoPng(new Uint8Array(300 * 1024)).ok).toBe(false);
  });
});
