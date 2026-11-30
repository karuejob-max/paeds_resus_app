import PDFDocument from "pdfkit";
import { PassThrough } from "stream";

/**
 * CPD certificate generator — A5 landscape, fully programmatic (no external image
 * assets, so it survives esbuild bundling in production). Kept intentionally separate
 * from the main app's pdf-lib certificate system (server/certificate-pdf.ts).
 */

export type CpdCadre = string;

export interface CpdCertificateData {
  fullName: string;
  cadre: CpdCadre;
  cadreOther?: string | null;
  eventName: string;
  eventDate: string;
  /** Defaults to "CPD Coordinator" if the institution has not set a name. */
  coordinatorName?: string | null;
  /**
   * Optional base64 PNG data URL of the coordinator's drawn signature
   * (e.g. "data:image/png;base64,iVBORw0KG..."). When present and valid, it is
   * embedded just above the certificate signature line. Falls back gracefully to
   * the existing name-only signature line when absent or malformed.
   */
  coordinatorSignature?: string | null;
  institutionName: string;
  /** The institution's own logo (plain PNG, verified institutions only). Drawn in the header when present. */
  logoPng?: Buffer | null;
  approvingCouncil?: string | null;
  cpdPoints?: string | number | null;
}

/**
 * Decode a base64 PNG data URL into a Buffer suitable for pdfkit's doc.image().
 * Returns null when the input is empty, not a PNG data URL, or fails to decode —
 * so certificate generation never breaks on a bad/absent signature.
 */
export function decodeSignaturePng(dataUrl?: string | null): Buffer | null {
  const value = (dataUrl ?? "").trim();
  if (!value) return null;
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!match) return null;
  try {
    const buffer = Buffer.from(match[1].replace(/\s+/g, ""), "base64");
    return buffer.length > 0 ? buffer : null;
  } catch {
    return null;
  }
}

// Brand palette (navy / cyan / pink) used across the certificate.
const COLORS = {
  navy: "#0B2447",
  navySoft: "#19376D",
  cyan: "#1FB6C1",
  pink: "#E84A8A",
  ink: "#1A2233",
  muted: "#5B6577",
  paper: "#FFFFFF",
  watermark: "#EEF3F8",
};

/** Human-readable cadre label, expanding "Other" to the free-text value when present. */
export function formatCadreLabel(cadre: CpdCadre, cadreOther?: string | null): string {
  const cOther = (cadreOther ?? "").trim();
  if (cadre === "Other") {
    return cOther.length ? cOther : "Other";
  }
  if (["MSN", "HND", "Consultant Physician", "MSN Student", "HND Student", "Consultant Physician Student", "RCO HND"].includes(cadre)) {
    const displayCadre = cadre === "RCO HND" ? "HND" : cadre;
    return cOther.length ? `${displayCadre} (${cOther})` : displayCadre;
  }
  return cadre;
}

/** Safe download filename, e.g. "CPD-Certificate-Jane-Doe-Sepsis-Update.pdf". */
export function cpdCertificateFilename(fullName: string, eventName: string): string {
  const slug = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 60) || "attendee";
  return `CPD-Certificate-${slug(fullName)}-${slug(eventName)}.pdf`;
}

/**
 * Generate the CPD certificate and return a readable PassThrough stream of the PDF bytes.
 * Caller is responsible for piping the stream to an HTTP response or buffering it.
 */
export function generateCpdCertificatePdf(data: CpdCertificateData): PassThrough {
  const doc = new PDFDocument({
    size: "A5",
    layout: "landscape",
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  });

  const stream = new PassThrough();
  doc.pipe(stream);

  const W = doc.page.width; // ~595.28 (A5 landscape width)
  const H = doc.page.height; // ~419.53

  const coordinator = (data.coordinatorName ?? "").trim() || "CPD Coordinator";
  const institution = (data.institutionName ?? "").trim() || "Healthcare Institution";
  const cadreLabel = formatCadreLabel(data.cadre, data.cadreOther);
  const signatureImage = decodeSignaturePng(data.coordinatorSignature);

  // --- Background -------------------------------------------------------------
  doc.rect(0, 0, W, H).fill(COLORS.paper);

  // --- Watermark (large faint institution text, centered, rotated) ------------
  doc.save();
  doc.rotate(-28, { origin: [W / 2, H / 2] });
  doc
    .fillColor(COLORS.watermark)
    .font("Helvetica-Bold")
    .fontSize(46)
    .text(institution.toUpperCase(), 0, H / 2 - 30, {
      width: W,
      align: "center",
    });
  doc.restore();

  // --- Double border ----------------------------------------------------------
  doc
    .lineWidth(3)
    .strokeColor(COLORS.navy)
    .rect(16, 16, W - 32, H - 32)
    .stroke();
  doc
    .lineWidth(1)
    .strokeColor(COLORS.cyan)
    .rect(24, 24, W - 48, H - 48)
    .stroke();

  // --- Header band ------------------------------------------------------------
  const headerY = 40;
  // With a logo, it sits at the left of the header and the name uses the space beside it.
  let logoDrawn = false;
  if (data.logoPng) {
    try { doc.image(data.logoPng, 40, headerY - 6, { fit: [120, 48], valign: "center" }); logoDrawn = true; } catch { /* a bad logo never stops a certificate */ }
  }
  const headX = logoDrawn ? 170 : 40;
  const headW = logoDrawn ? W - 210 : W - 80;
  doc
    .fillColor(COLORS.navy)
    .font("Helvetica-Bold")
    .fontSize(logoDrawn && institution.length > 28 ? 14 : 17)
    .text(institution.toUpperCase(), headX, headerY, {
      width: headW,
      align: "center",
    });
  doc
    .fillColor(COLORS.cyan)
    .font("Helvetica")
    .fontSize(9)
    .text("CONTINUOUS PROFESSIONAL DEVELOPMENT", headX, headerY + 22, {
      width: headW,
      align: "center",
      characterSpacing: 2,
    });

  // Accent divider under header
  const dividerY = headerY + 40;
  const dividerX = headX + headW / 2;
  doc
    .moveTo(dividerX - 70, dividerY)
    .lineTo(dividerX + 70, dividerY)
    .lineWidth(1.5)
    .strokeColor(COLORS.pink)
    .stroke();

  // --- Title ------------------------------------------------------------------
  const titleY = dividerY + 14;
  doc
    .fillColor(COLORS.ink)
    .font("Helvetica")
    .fontSize(13)
    .text("CERTIFICATE", 40, titleY, { width: W - 80, align: "center", characterSpacing: 4 });
  doc
    .fillColor(COLORS.navySoft)
    .font("Helvetica-Bold")
    .fontSize(15)
    .text("of Attendance", 40, titleY + 18, { width: W - 80, align: "center" });

  // --- Recipient --------------------------------------------------------------
  const presentedY = titleY + 46;
  doc
    .fillColor(COLORS.muted)
    .font("Helvetica")
    .fontSize(9)
    .text("This certifies that", 40, presentedY, { width: W - 80, align: "center" });

  doc
    .fillColor(COLORS.navy)
    .font("Helvetica-Bold")
    .fontSize(26)
    .text(data.fullName, 40, presentedY + 14, { width: W - 80, align: "center" });

  // Underline beneath the name
  const nameUnderlineY = presentedY + 48;
  doc
    .moveTo(W / 2 - 130, nameUnderlineY)
    .lineTo(W / 2 + 130, nameUnderlineY)
    .lineWidth(0.75)
    .strokeColor(COLORS.muted)
    .stroke();

  // --- Cadre pill -------------------------------------------------------------
  const pillText = cadreLabel.toUpperCase();
  doc.font("Helvetica-Bold").fontSize(8);
  const pillTextWidth = doc.widthOfString(pillText, { characterSpacing: 1 });
  const pillPadX = 12;
  const pillW = pillTextWidth + pillPadX * 2;
  const pillH = 16;
  const pillX = (W - pillW) / 2;
  const pillY = nameUnderlineY + 8;
  doc.roundedRect(pillX, pillY, pillW, pillH, 8).fill(COLORS.cyan);
  doc
    .fillColor(COLORS.paper)
    .text(pillText, pillX, pillY + 4, {
      width: pillW,
      align: "center",
      characterSpacing: 1,
    });

  // --- Event details ----------------------------------------------------------
  const eventY = pillY + pillH + 10;
  doc
    .fillColor(COLORS.muted)
    .font("Helvetica")
    .fontSize(9)
    .text("has attended the Continuous Professional Development session", 40, eventY, {
      width: W - 80,
      align: "center",
    });
  doc
    .fillColor(COLORS.ink)
    .font("Helvetica-Bold")
    .fontSize(13)
    .text(data.eventName, 40, eventY + 13, { width: W - 80, align: "center" });
  doc
    .fillColor(COLORS.navySoft)
    .font("Helvetica")
    .fontSize(10)
    .text(`Held on ${data.eventDate}`, 40, eventY + 31, { width: W - 80, align: "center" });

  if (data.approvingCouncil && data.cpdPoints) {
    doc
      .fillColor(COLORS.navySoft)
      .font("Helvetica-Bold")
      .fontSize(9)
      .text(`${data.approvingCouncil} Approved: ${data.cpdPoints} CPD Points`, 40, eventY + 46, { width: W - 80, align: "center" });
  } else if (data.cpdPoints) {
    doc
      .fillColor(COLORS.navySoft)
      .font("Helvetica-Bold")
      .fontSize(9)
      .text(`CPD Points: ${data.cpdPoints}`, 40, eventY + 46, { width: W - 80, align: "center" });
  }

  // --- Footer: seal (left) + signature (right) --------------------------------
  const footerBaseY = H - 70;

  // Official seal — concentric circles with institution initials.
  const sealCx = 90;
  const sealCy = footerBaseY - 4;
  const sealR = 30;
  doc.lineWidth(2).strokeColor(COLORS.navy).circle(sealCx, sealCy, sealR).stroke();
  doc.lineWidth(0.75).strokeColor(COLORS.cyan).circle(sealCx, sealCy, sealR - 5).stroke();
  const initials =
    institution
      .split(/\s+/)
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 3)
      .join("")
      .toUpperCase() || "CPD";
  doc
    .fillColor(COLORS.navy)
    .font("Helvetica-Bold")
    .fontSize(13)
    .text(initials, sealCx - sealR, sealCy - 12, { width: sealR * 2, align: "center" });
  doc
    .fillColor(COLORS.muted)
    .font("Helvetica")
    .fontSize(5)
    .text("OFFICIAL SEAL", sealCx - sealR, sealCy + 6, {
      width: sealR * 2,
      align: "center",
      characterSpacing: 1,
    });

  // Signature line — coordinator name flows from institution settings.
  const sigRight = W - 50;
  const sigWidth = 170;
  const sigX = sigRight - sigWidth;
  const sigLineY = footerBaseY + 2;

  // Embedded coordinator signature image (drawn in the admin panel), sitting just
  // above the signature line. Wrapped in save/restore so a bad image can never
  // corrupt subsequent drawing state. Absent/invalid signatures fall through to
  // the existing name-only signature line below.
  if (signatureImage) {
    const sigImgH = 26;
    const sigImgW = sigWidth - 20;
    const sigImgX = sigX + 10;
    const sigImgY = sigLineY - sigImgH - 2;
    try {
      doc.save();
      doc.image(signatureImage, sigImgX, sigImgY, {
        fit: [sigImgW, sigImgH],
        align: "center",
        valign: "bottom",
      });
      doc.restore();
    } catch (err) {
      // Never fail certificate generation because of a signature image.
      doc.restore();
      console.error("[CPD] failed to embed coordinator signature image:", err);
    }
  }

  doc.moveTo(sigX, sigLineY).lineTo(sigRight, sigLineY).lineWidth(0.75).strokeColor(COLORS.ink).stroke();
  doc
    .fillColor(COLORS.navy)
    .font("Helvetica-Bold")
    .fontSize(10)
    .text(coordinator, sigX, sigLineY + 4, { width: sigWidth, align: "center" });
  doc
    .fillColor(COLORS.muted)
    .font("Helvetica")
    .fontSize(7)
    .text("CPD Coordinator", sigX, sigLineY + 17, { width: sigWidth, align: "center" });

  doc.end();
  return stream;
}
