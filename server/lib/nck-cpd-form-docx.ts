import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { nckFormRows, type NckFormSession } from "../../shared/cpd-nck-form";

/**
 * Fills the NCK "CPD Secret Code Award Application Form" (NCK/RL/L/F/002) for one
 * CPD session. The official layout is kept by editing the Word template in
 * server/assets/nck: each answer cell holds a {{KEY}} placeholder in a single run.
 * A .docx is a zip, so this file carries a tiny zip reader/writer instead of a
 * new dependency.
 */

const TEMPLATE_PATH = path.join(process.cwd(), "server", "assets", "nck", "cpd-secret-code-award-form-template.docx");

const KEYS = [
  "TOPIC",
  "PROVIDER",
  "FACILITATOR",
  "COORDINATOR",
  "OUTCOME",
  "VENUE",
  "DATETIME",
  "DURATION",
  "OBJECTIVES",
  "TARGET",
  "EXPECTED",
  "STRATEGY",
  "MODE",
  "ACTIVITIES",
  "EVALUATION",
] as const;

type ZipEntry = { name: string; data: Buffer };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function readZip(zip: Buffer): ZipEntry[] {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Invalid template: zip end record not found");
  const count = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error("Invalid template: bad central directory");
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const localExtraLength = zip.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const raw = zip.subarray(start, start + compressedSize);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!data) throw new Error(`Invalid template: unsupported compression for ${name}`);
    entries.push({ name, data });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

export function writeZip(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const compressed = zlib.deflateRawSync(entry.data);
    const crc = crc32(entry.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12); // 1980-01-01
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + compressed.length;
  }
  const centralSize = centrals.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Text for one run; several lines become line breaks inside the same run. */
function runText(value: string | string[]): string {
  const lines = (Array.isArray(value) ? value : [value]).map(line => escapeXml(line));
  return lines.map(line => `<w:t xml:space="preserve">${line}</w:t>`).join("<w:br/>");
}

export function fillNckDocumentXml(xml: string, session: NckFormSession): string {
  const rows = nckFormRows(session);
  let out = xml;
  KEYS.forEach((key, index) => {
    const placeholder = new RegExp(`<w:t(?: [^>]*)?>\\{\\{${key}\\}\\}</w:t>`);
    if (!placeholder.test(out)) throw new Error(`NCK form template is missing {{${key}}}`);
    out = out.replace(placeholder, runText(rows[index].value));
  });
  return out;
}

export function buildNckFormDocx(session: NckFormSession, template?: Buffer): Buffer {
  const entries = readZip(template ?? fs.readFileSync(TEMPLATE_PATH));
  const filled = entries.map(entry =>
    entry.name === "word/document.xml"
      ? { name: entry.name, data: Buffer.from(fillNckDocumentXml(entry.data.toString("utf8"), session), "utf8") }
      : entry,
  );
  return writeZip(filled);
}
