import PDFDocument from "pdfkit";
import { PassThrough } from "stream";
import type { Brief, BriefStatus } from "../../shared/readiness-brief";
import { REPORT_ATTRIBUTION } from "../../shared/institution-branding";

const C = { teal: "#1a4d4d", ink: "#1a2233", muted: "#5b6577", line: "#dfe6e6", good: "#2e8b57", attention: "#d98a00", urgent: "#c0392b", unknown: "#8a94a6" };
const LABEL: Record<BriefStatus, string> = { good: "On track", attention: "Needs attention", urgent: "Act now", unknown: "Not enough information" };
const PRIORITY = { 1: "Do first", 2: "Then", 3: "When you can" } as const;

export function readinessBriefFilename(label: string): string {
  const slug = (label || "Readiness").normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 60) || "Readiness";
  return `Readiness-Brief-${slug}.pdf`;
}

export interface PdfBrand { name: string; accent: string; logoPng?: Buffer | null }

export interface BriefPdfInput {
  /** When present the report reads as the institution's own: its name, logo and colour, prepared through Paeds Resus. */
  brand?: PdfBrand;
  title: string;
  subtitle: string;
  brief: Brief;
  departments?: Array<{ name: string; status: BriefStatus; nurses: number; nursesLicenceVerified: number; rotaDaysCovered: number }>;
}

/** A plain two-page-or-less readiness brief: headline, what to do next, where things stand, what is going well. */
export function generateReadinessBriefPdf(input: BriefPdfInput): PassThrough {
  const doc = new PDFDocument({ size: "A4", margins: { top: 54, bottom: 60, left: 54, right: 54 } });
  const stream = new PassThrough();
  doc.pipe(stream);
  const W = doc.page.width, contentW = W - 108;
  const ensure = (h: number) => { if (doc.y + h > doc.page.height - 70) doc.addPage(); };
  const h2 = (t: string) => { ensure(40); doc.moveDown(0.8); doc.font("Helvetica-Bold").fontSize(12).fillColor(input.brand?.accent ?? C.teal).text(t, 54, doc.y); doc.moveDown(0.3); };

  const accent = input.brand?.accent ?? C.teal;
  doc.rect(0, 0, W, 86).fill(accent);
  let logoDrawn = false;
  if (input.brand?.logoPng) {
    // A white panel keeps any logo readable on any accent colour.
    doc.roundedRect(W - 54 - 130, 14, 130, 58, 6).fill("#FFFFFF");
    try { doc.image(input.brand.logoPng, W - 54 - 124, 18, { fit: [118, 50], align: "center", valign: "center" }); logoDrawn = true; } catch { /* a logo that cannot be drawn is skipped, never fails the report */ }
  }
  const textW = logoDrawn ? contentW - 150 : contentW;
  if (input.brand) {
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(17).text(input.brand.name, 54, 20, { width: textW, height: 24, ellipsis: true });
    doc.font("Helvetica").fontSize(11).text(input.title, 54, 46, { width: textW, height: 16, ellipsis: true });
    doc.fontSize(8).fillColor("#E6EEEE").text("Prepared through Paeds Resus", 54, 66, { width: textW });
  } else {
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(17).text("Paeds Resus", 54, 22);
    doc.font("Helvetica").fontSize(11).text(input.title, 54, 46);
  }
  doc.fillColor(C.muted).font("Helvetica").fontSize(8.5).text(input.subtitle, 54, 98, { width: contentW });
  doc.y = 116;

  const tone = C[input.brief.overall];
  const boxY = doc.y;
  doc.roundedRect(54, boxY, contentW, 50, 5).lineWidth(1).strokeColor(tone).stroke();
  doc.rect(54, boxY, 6, 50).fill(tone);
  doc.fillColor(tone).font("Helvetica-Bold").fontSize(8).text(LABEL[input.brief.overall].toUpperCase(), 72, boxY + 8, { width: contentW - 30 });
  doc.fillColor(C.ink).font("Helvetica-Bold").fontSize(10.5).text(input.brief.headline, 72, boxY + 21, { width: contentW - 30 });
  doc.y = boxY + 60;

  if (input.brief.actions.length) {
    h2("What to do next");
    input.brief.actions.forEach((a, i) => {
      ensure(54);
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor(C.ink).text(`${i + 1}. ${a.title}`, 54, doc.y, { width: contentW - 80, continued: false });
      doc.font("Helvetica").fontSize(8).fillColor(C.muted).text(PRIORITY[a.priority], 54 + contentW - 78, doc.y - 11, { width: 78, align: "right" });
      doc.font("Helvetica").fontSize(8.5).fillColor(C.muted).text(a.why, 66, doc.y + 1, { width: contentW - 12 });
      doc.font("Helvetica-Oblique").fontSize(8.5).fillColor(C.ink).text(`Who: ${a.owner}`, 66, doc.y + 1, { width: contentW - 12 });
      doc.moveDown(0.5);
    });
  }

  h2("Where things stand");
  input.brief.areas.forEach(a => {
    ensure(28);
    const y = doc.y;
    doc.circle(60, y + 5, 3.5).fill(C[a.status]);
    doc.font("Helvetica-Bold").fontSize(9).fillColor(C.ink).text(`${a.title}: `, 70, y, { width: contentW - 20, continued: true }).font("Helvetica").text(a.headline);
    if (a.detail) doc.font("Helvetica").fontSize(8).fillColor(C.muted).text(a.detail, 70, doc.y, { width: contentW - 20 });
    doc.moveDown(0.35);
  });

  if (input.brief.good.length) {
    h2("What is going well");
    input.brief.good.forEach(g => { ensure(18); doc.font("Helvetica").fontSize(9).fillColor(C.ink).text(`•  ${g}`, 58, doc.y, { width: contentW - 8 }); doc.moveDown(0.2); });
  }

  if (input.brief.changes?.length) {
    h2("What has changed");
    input.brief.changes.forEach(c => { ensure(18); doc.font("Helvetica").fontSize(9).fillColor(C.ink).text(`•  ${c}`, 58, doc.y, { width: contentW - 8 }); doc.moveDown(0.2); });
  }

  if (input.departments && input.departments.length > 1) {
    h2("Department by department");
    const cols = [54, 300, 350, 435];
    doc.font("Helvetica-Bold").fontSize(8).fillColor(C.muted);
    const hy = doc.y; doc.text("DEPARTMENT", cols[0], hy); doc.text("NURSES", cols[1], hy); doc.text("LICENSED", cols[2], hy); doc.text("ROTA (14 d)", cols[3], hy);
    doc.y = hy + 14;
    input.departments.forEach(d => {
      ensure(16);
      const y = doc.y;
      doc.circle(58, y + 4, 3).fill(C[d.status]);
      doc.font("Helvetica").fontSize(8.5).fillColor(C.ink).text(d.name, 66, y, { width: 225, lineBreak: false });
      doc.text(String(d.nurses), cols[1], y, { lineBreak: false });
      doc.text(d.nurses ? `${d.nursesLicenceVerified}/${d.nurses}` : "-", cols[2], y, { lineBreak: false });
      doc.text(d.nurses ? `${d.rotaDaysCovered}/14` : "-", cols[3], y, { lineBreak: false });
      doc.y = y + 14;
    });
  }

  doc.moveDown(1);
  ensure(30);
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(`Based only on records on the Paeds Resus platform at ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. Where a record is missing the brief says so; nothing is estimated. Life support proof is used for measurement only and never decides who takes a turn. Paeds Resus Limited, www.paedsresus.com`, 54, doc.y, { width: contentW });
  h2(`How we counted${input.brief.asOf ? ` (as of ${new Date(input.brief.asOf).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" })} EAT)` : ""}`);
  input.brief.definitions.forEach(d => { ensure(18); doc.font("Helvetica").fontSize(8).fillColor(C.muted).text(`•  ${d}`, 58, doc.y, { width: contentW - 8 }); doc.moveDown(0.15); });
  ensure(40);
  doc.moveDown(1);
  doc.moveTo(54, doc.y).lineTo(54 + contentW, doc.y).lineWidth(0.5).strokeColor(C.line).stroke();
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(`${input.brand ? `Prepared for ${input.brand.name}. ` : ""}${REPORT_ATTRIBUTION}`, 54, doc.y + 6, { width: contentW });
  doc.end();
  return stream;
}
