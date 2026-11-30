import { describe, expect, it } from "vitest";
import { ACCENT_PRESETS, accentOrDefault, checkAccent, contrastWithWhite, decodeLogoDataUrl, DEFAULT_ACCENT, inspectLogoPng, stripPngMetadata } from "./institution-branding";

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

describe("stripPngMetadata", () => {
  const chunk = (type: string, data: number[]) => { const b = new Uint8Array(12 + data.length); const v = new DataView(b.buffer); v.setUint32(0, data.length); for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i); b.set(data, 8); return b; };
  const png = (...chunks: Uint8Array[]) => { const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]; const out = new Uint8Array(8 + chunks.reduce((n, c) => n + c.length, 0)); out.set(magic); let at = 8; for (const c of chunks) { out.set(c, at); at += c.length; } return out; };
  const ihdr = chunk("IHDR", [0, 0, 1, 0, 0, 0, 0, 64, 8, 6, 0, 0, 0]);
  it("drops browser metadata chunks so a copied web logo is accepted", () => {
    const dirty = png(ihdr, chunk("iCCP", [1, 2, 3]), chunk("cICP", [9, 9, 9, 9]), chunk("eXIf", [4, 5]), chunk("iDOT", [7]), chunk("IDAT", [1, 2, 3, 4]), chunk("IEND", []));
    expect(inspectLogoPng(dirty).ok).toBe(false);
    const clean = stripPngMetadata(dirty)!;
    const check = inspectLogoPng(clean);
    expect(check).toEqual({ ok: true, width: 256, height: 64 });
  });
  it("returns null for something that is not a PNG", () => {
    expect(stripPngMetadata(new Uint8Array(100))).toBeNull();
  });
});
