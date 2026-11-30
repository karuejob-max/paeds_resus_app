/**
 * Institution branding rules, shared by the screen and the server.
 * Branding is deliberately small: a name, one logo and one accent colour. Status colours
 * (red / amber / green) never change, and the accent must stay readable with white text.
 */

export const DEFAULT_ACCENT = "#1a4d4d";
export const LOGO_MAX_BYTES = 200 * 1024;
export const LOGO_MAX_WIDTH = 1200;
export const LOGO_MAX_HEIGHT = 600;

/** Dark, readable colours to pick from. Anyone can still type their own, as long as it passes the contrast check. */
export const ACCENT_PRESETS: Array<{ name: string; hex: string }> = [
  { name: "Paeds Resus teal", hex: "#1a4d4d" },
  { name: "Navy", hex: "#1e3a8a" },
  { name: "Royal blue", hex: "#1d4ed8" },
  { name: "Burgundy", hex: "#9f1239" },
  { name: "Forest", hex: "#166534" },
  { name: "Plum", hex: "#6b21a8" },
  { name: "Brown", hex: "#78350f" },
  { name: "Slate", hex: "#334155" },
];

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHexColour = (value: unknown): value is string => typeof value === "string" && HEX.test(value);

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
/** WCAG contrast ratio of white text on this colour. 4.5 is the minimum for normal text. */
export function contrastWithWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

export function checkAccent(value: unknown): { ok: true; hex: string } | { ok: false; message: string } {
  if (!isHexColour(value)) return { ok: false, message: "Use a colour like #1a4d4d." };
  if (contrastWithWhite(value) < 4.5) return { ok: false, message: "That colour is too light for white text. Pick a darker one so reports stay readable." };
  return { ok: true, hex: value.toLowerCase() };
}
export const accentOrDefault = (value: unknown): string => {
  const c = checkAccent(value);
  return c.ok ? c.hex : DEFAULT_ACCENT;
};

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Chunks a logo needs. Anything else (text, EXIF, embedded profiles) is refused so nothing hidden travels with it. */
const ALLOWED_CHUNKS = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "sRGB", "pHYs", "cHRM", "bKGD"]);

export type LogoCheck = { ok: true; width: number; height: number } | { ok: false; message: string };

/** Only a small, plain PNG is accepted. The screen resizes and re-encodes any picture into this before upload. */
export function inspectLogoPng(bytes: Uint8Array): LogoCheck {
  if (bytes.length > LOGO_MAX_BYTES) return { ok: false, message: "The logo file is too large. Use a smaller picture." };
  if (bytes.length < 33 || PNG_MAGIC.some((b, i) => bytes[i] !== b)) return { ok: false, message: "The logo must be a PNG picture." };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8, width = 0, height = 0, sawEnd = false, first = true;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    if (first && type !== "IHDR") return { ok: false, message: "The logo file is not a valid PNG." };
    if (!ALLOWED_CHUNKS.has(type)) return { ok: false, message: "The logo contains extra data. Re-save it as a plain PNG." };
    if (type === "IHDR") { width = view.getUint32(offset + 8); height = view.getUint32(offset + 12); }
    first = false;
    offset += 12 + length;
    if (type === "IEND") { sawEnd = true; break; }
  }
  if (!sawEnd || !width || !height) return { ok: false, message: "The logo file is not a valid PNG." };
  if (width > LOGO_MAX_WIDTH || height > LOGO_MAX_HEIGHT) return { ok: false, message: "The logo is too big. Use one no larger than 1200 by 600 pixels." };
  return { ok: true, width, height };
}

/**
 * Rebuilds a PNG keeping only the chunks a logo needs. Browsers and phones add colour profiles and EXIF
 * (eXIf, iCCP, cICP, iDOT, text) to perfectly good pictures; those are dropped, not rejected, so a logo copied
 * from a website just works. Returns null when the bytes are not a readable PNG.
 */
export function stripPngMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 33 || PNG_MAGIC.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8, sawEnd = false;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) return null;
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    if (ALLOWED_CHUNKS.has(type)) kept.push(bytes.subarray(offset, end));
    offset = end;
    if (type === "IEND") { sawEnd = true; break; }
  }
  if (!sawEnd) return null;
  const out = new Uint8Array(kept.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of kept) { out.set(c, at); at += c.length; }
  return out;
}

export function encodeLogoDataUrl(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(bin)}`;
}

export function decodeLogoDataUrl(dataUrl: string): Uint8Array | null {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const bin = atob(m[1]);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** What a report says about who made it, so a board never mistakes it for an audit by someone else. */
export const REPORT_ATTRIBUTION = "Prepared by Paeds Resus from records on the platform. It reflects only what has been recorded and is not an audit or a regulatory document.";
