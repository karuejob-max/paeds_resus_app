import PDFDocument from "pdfkit";
import { PassThrough } from "node:stream";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { PAEDS_RESUS_BILLING } from "./ils-invoice";

export const ILS_CONTRACT_TERMS_VERSION = "ILSP-2026-12-v1";
export const ILS_CONTRACT_PRICE_KES = 7000;

export function ilsContractNumber(contractId: number, createdAt: Date | string): string {
  return `PR-CON-${new Date(createdAt).getUTCFullYear()}-${String(contractId).padStart(5, "0")}`;
}

/**
 * The wording of the Institutional Life Support Programme agreement. To change the contract, edit this list: each entry
 * is a numbered clause. The PDF, the version stamp and the signature page all follow from it.
 */
export const ILS_CONTRACT_CLAUSES: Array<{ title: string; body: string[] }> = [
  { title: "The programme", body: [
    "Paeds Resus Limited (\"Paeds Resus\") will provide the Institutional Life Support Programme (\"ILSP\") to the healthcare providers the Institution enrols. ILSP combines online coursework with hands-on sessions and includes Paediatric Advanced Life Support (PALS) and Neonatal Resuscitation (NRP) content.",
    "Certificates issued are Paeds Resus certificates. They are not American Heart Association certificates.",
  ] },
  { title: "Enrolment and price", body: [
    `The price is KES ${ILS_CONTRACT_PRICE_KES.toLocaleString("en-KE")} per enrolled provider. The Institution decides how many providers to enrol and places each order in its Paeds Resus institution portal, where the invoice is generated.`,
    "More providers can be added later by placing further orders at the same price while this agreement is in force.",
  ] },
  { title: "Payment", body: [
    "Each order is paid in full before access is activated, by M-Pesa or by bank transfer to the account on the invoice. Invoices are payable within 14 days of issue.",
    "Prices do not include VAT. Paeds Resus Limited is not currently VAT-registered; if that changes, VAT will be shown separately on invoices.",
  ] },
  { title: "Access and hands-on sessions", body: [
    "Online coursework is available to each enrolled provider as soon as Paeds Resus confirms payment. A hands-on session date is not required to pay.",
    "Paeds Resus schedules hands-on sessions in cohorts, in agreement with the Institution, as groups of providers complete the online coursework. The Institution releases its providers for these sessions.",
  ] },
  { title: "Free trial of IERS and ICPD", body: [
    "From payment confirmation the Institution receives a 6-month free trial of the Institutional Emergency Response System (IERS) and the individual continuing professional development service (ICPD). After the trial these services are charged at the rates published in the institution portal, and the Institution may decline them.",
  ] },
  { title: "Staff accounts and data", body: [
    "Each provider uses a personal Paeds Resus account. The Institution confirms it is authorised to share its staff details with Paeds Resus and has told its staff how their training records are used.",
    "Paeds Resus handles personal data in line with the Kenya Data Protection Act, 2019 and uses learner records only to deliver the programme, issue certificates and report progress to the Institution.",
  ] },
  { title: "Clinical responsibility", body: [
    "The programme supports training and readiness. It does not replace the Institution's clinical governance, protocols or the professional judgement of its staff, and the Institution remains responsible for patient care.",
  ] },
  { title: "Term and ending the agreement", body: [
    "This agreement starts when Paeds Resus approves the signed copy and continues for 12 months. Either party may end it with 30 days' written notice. Orders already paid remain valid and are delivered. Paid fees are not refundable once a provider has started the coursework.",
  ] },
  { title: "Confidentiality and liability", body: [
    "Each party keeps the other's non-public information confidential. Paeds Resus's total liability under this agreement is limited to the fees paid for the order giving rise to the claim.",
  ] },
  { title: "General", body: [
    "This agreement is governed by the laws of Kenya. It is the whole agreement between the parties on this subject and can be changed only in writing signed by both. The Institution's signatory confirms they are authorised to bind the Institution.",
  ] },
];

export type IlsContractPdfData = {
  contractNumber: string;
  issuedAt: Date;
  institutionName: string;
  contactName: string | null;
  signedByPaedsResus?: boolean;
};

const C = { navy: "#0B2447", teal: "#0F766E", ink: "#172033", muted: "#5B6577", line: "#D8E1EA" };
const day = (d: Date) => d.toLocaleDateString("en-KE", { year: "numeric", month: "long", day: "numeric", timeZone: "Africa/Nairobi" });

export function generateIlsContractPdf(d: IlsContractPdfData): PassThrough {
  const doc = new PDFDocument({ size: "A4", margins: { top: 54, bottom: 60, left: 54, right: 54 }, bufferPages: true, info: { Title: `Agreement ${d.contractNumber}`, Author: "Paeds Resus Limited" } });
  const stream = new PassThrough();
  doc.pipe(stream);
  const W = doc.page.width - 108;
  const logo = resolve(process.cwd(), "client/public/paeds-resus-logo-brand.png");
  if (existsSync(logo)) { try { doc.image(logo, 54, 44, { fit: [140, 40] }); } catch { /* text below */ } }
  doc.font("Helvetica-Bold").fontSize(16).fillColor(C.navy).text("Institutional Life Support Programme", 54, 96, { width: W });
  doc.font("Helvetica-Bold").fontSize(12).fillColor(C.teal).text("Service Agreement", 54, doc.y + 2);
  doc.rect(54, doc.y + 8, W, 2.5).fill(C.teal);
  doc.y += 22;
  doc.font("Helvetica").fontSize(9.5).fillColor(C.ink);
  doc.text(`Agreement number: ${d.contractNumber}`, 54, doc.y).text(`Date: ${day(d.issuedAt)}`).text(`Terms version: ${ILS_CONTRACT_TERMS_VERSION}`);
  doc.moveDown(0.8);
  doc.font("Helvetica-Bold").text("Between", { continued: false });
  doc.font("Helvetica").text(`${PAEDS_RESUS_BILLING.legalName} (KRA PIN ${PAEDS_RESUS_BILLING.kraPin}) ("Paeds Resus")`);
  doc.font("Helvetica-Bold").text("and");
  doc.font("Helvetica").text(`${d.institutionName}${d.contactName ? `, represented by ${d.contactName}` : ""} ("the Institution")`);
  doc.moveDown(0.8);
  ILS_CONTRACT_CLAUSES.forEach((clause, i) => {
    if (doc.y > doc.page.height - 130) doc.addPage();
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(C.navy).text(`${i + 1}. ${clause.title}`, 54, doc.y + 4, { width: W });
    clause.body.forEach((para, j) => {
      doc.font("Helvetica").fontSize(9.5).fillColor(C.ink).text(`${i + 1}.${j + 1}  ${para}`, 54, doc.y + 2, { width: W, lineGap: 2 });
    });
  });
  if (doc.y > doc.page.height - 260) doc.addPage();
  doc.moveDown(1.2);
  const y0 = doc.y;
  doc.font("Helvetica-Bold").fontSize(10.5).fillColor(C.navy).text("Signatures", 54, y0);
  const col = (x: number, title: string, lines: string[]) => {
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor(C.ink).text(title, x, y0 + 22, { width: W / 2 - 12 });
    lines.forEach((label, i) => {
      const ly = y0 + 62 + i * 34;
      doc.moveTo(x, ly).lineTo(x + W / 2 - 24, ly).stroke(C.muted);
      doc.font("Helvetica").fontSize(8).fillColor(C.muted).text(label, x, ly + 3, { width: W / 2 - 24 });
    });
  };
  col(54, "For the Institution", ["Signature", "Full name", "Title / position", "Date", "Institution stamp (if any)"]);
  col(54 + W / 2, "For Paeds Resus Limited", ["Signature", "Name: Job Karue", "Title: Chief Executive Officer", "Date"]);
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(`${d.contractNumber} · ${PAEDS_RESUS_BILLING.legalName} · Page ${i + 1} of ${range.count}`, 54, doc.page.height - 36, { width: W, align: "center", lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.end();
  return stream;
}
