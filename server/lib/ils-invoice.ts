import PDFDocument from "pdfkit";
import { PassThrough } from "node:stream";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Paeds Resus Limited receiving account for institutional bank transfers. These are the same details printed on every
 * invoice. Override per environment with the PAEDS_RESUS_* variables if the account ever changes.
 * Paeds Resus Limited is registered for Income Tax only (no VAT obligation on the KRA PIN certificate), so invoices
 * carry no VAT line.
 */
export const PAEDS_RESUS_BILLING = {
  legalName: "Paeds Resus Limited",
  bankName: process.env.PAEDS_RESUS_BANK_NAME?.trim() || "Equity Bank",
  bankBranch: process.env.PAEDS_RESUS_BANK_BRANCH?.trim() || "Nyeri Kimathi Way",
  accountName: process.env.PAEDS_RESUS_BANK_ACCOUNT_NAME?.trim() || "Paeds Resus Limited",
  accountNumber: process.env.PAEDS_RESUS_BANK_ACCOUNT_NUMBER?.trim() || "1150286006733",
  kraPin: process.env.PAEDS_RESUS_KRA_PIN?.trim() || "P052386363N",
  phones: "0706 781 260 | 0710 606 854",
  emails: "paedsresus254@gmail.com | karuejob@gmail.com",
} as const;

export const ILS_INVOICE_VALID_DAYS = 14;

export type IlsInvoiceOrder = {
  id: number;
  createdAt: Date | string;
  providerCount: number;
  amountPerProviderKes: number;
  totalAmountKes: number;
  paymentStatus: string;
};

export type IlsInvoiceData = {
  invoiceNumber: string;
  paymentReference: string;
  issuedAt: Date;
  dueAt: Date;
  institutionName: string;
  contactName: string | null;
  contactEmail: string | null;
  providerCount: number;
  amountPerProviderKes: number;
  totalAmountKes: number;
  listTotalKes: number;
  discountKes: number;
  paid: boolean;
};

export const ILS_LIST_PRICE_KES = 10000;

export function ilsInvoiceNumber(orderId: number, createdAt: Date | string): string {
  const year = new Date(createdAt).getUTCFullYear();
  return `PR-ILSP-${year}-${String(orderId).padStart(5, "0")}`;
}

export function buildIlsInvoice(
  order: IlsInvoiceOrder,
  institution: { companyName: string; contactName?: string | null; contactEmail?: string | null },
): IlsInvoiceData {
  const issuedAt = new Date(order.createdAt);
  const dueAt = new Date(issuedAt.getTime() + ILS_INVOICE_VALID_DAYS * 24 * 60 * 60 * 1000);
  const number = ilsInvoiceNumber(order.id, order.createdAt);
  const listTotalKes = order.providerCount * ILS_LIST_PRICE_KES;
  return {
    invoiceNumber: number,
    paymentReference: number,
    issuedAt,
    dueAt,
    institutionName: institution.companyName,
    contactName: institution.contactName ?? null,
    contactEmail: institution.contactEmail ?? null,
    providerCount: order.providerCount,
    amountPerProviderKes: order.amountPerProviderKes,
    totalAmountKes: order.totalAmountKes,
    listTotalKes,
    discountKes: Math.max(0, listTotalKes - order.totalAmountKes),
    paid: order.paymentStatus === "completed",
  };
}

const C = { navy: "#0B2447", teal: "#0F766E", ink: "#172033", muted: "#5B6577", line: "#D8E1EA", pale: "#F3F7FA", green: "#047857" };
const kes = (n: number) => `KES ${Math.round(n).toLocaleString("en-KE")}`;
const day = (d: Date) => d.toLocaleDateString("en-KE", { year: "numeric", month: "long", day: "numeric", timeZone: "Africa/Nairobi" });

export function ilsInvoiceFilename(invoice: Pick<IlsInvoiceData, "invoiceNumber">): string {
  return `${invoice.invoiceNumber}.pdf`;
}

/** Plain-language lines shown on the invoice. No registered/postal address, by the company's instruction. */
export function generateIlsInvoicePdf(inv: IlsInvoiceData): PassThrough {
  const doc = new PDFDocument({ size: "A4", margins: { top: 48, bottom: 48, left: 48, right: 48 }, info: { Title: `Invoice ${inv.invoiceNumber}`, Author: "Paeds Resus Limited" } });
  const stream = new PassThrough();
  doc.pipe(stream);
  const W = doc.page.width - 96;
  const logo = resolve(process.cwd(), "client/public/paeds-resus-logo-brand.png");
  if (existsSync(logo)) { try { doc.image(logo, 48, 40, { fit: [150, 42] }); } catch { /* text branding below */ } }
  doc.font("Helvetica-Bold").fontSize(22).fillColor(C.navy).text("INVOICE", 48, 44, { width: W, align: "right" });
  doc.font("Helvetica").fontSize(9).fillColor(C.muted).text(inv.paid ? "PAID" : "UNPAID", 48, 72, { width: W, align: "right" });
  doc.rect(48, 96, W, 3).fill(C.teal);

  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.muted).text("FROM", 48, 116);
  doc.font("Helvetica-Bold").fontSize(10).fillColor(C.ink).text(PAEDS_RESUS_BILLING.legalName, 48, 130);
  doc.font("Helvetica").fontSize(9).fillColor(C.muted).text(`KRA PIN: ${PAEDS_RESUS_BILLING.kraPin}`, 48, 145).text(PAEDS_RESUS_BILLING.phones, 48, 158).text(PAEDS_RESUS_BILLING.emails, 48, 171);

  doc.font("Helvetica-Bold").fontSize(9).fillColor(C.muted).text("BILLED TO", 320, 116);
  doc.font("Helvetica-Bold").fontSize(10).fillColor(C.ink).text(inv.institutionName, 320, 130, { width: 227 });
  const afterName = doc.y;
  doc.font("Helvetica").fontSize(9).fillColor(C.muted);
  if (inv.contactName) doc.text(`Attn: ${inv.contactName}`, 320, afterName);
  if (inv.contactEmail) doc.text(inv.contactEmail, 320, doc.y);

  doc.roundedRect(48, 205, W, 52, 4).fillAndStroke(C.pale, C.line);
  const meta: Array<[string, string]> = [["Invoice number", inv.invoiceNumber], ["Issue date", day(inv.issuedAt)], ["Pay by", day(inv.dueAt)], ["Payment reference", inv.paymentReference]];
  meta.forEach(([label, value], i) => {
    const x = 60 + i * (W / 4);
    doc.font("Helvetica").fontSize(8).fillColor(C.muted).text(label, x, 214, { width: W / 4 - 8 });
    doc.font("Helvetica-Bold").fontSize(9).fillColor(C.ink).text(value, x, 230, { width: W / 4 - 8 });
  });

  let y = 280;
  doc.rect(48, y, W, 22).fill(C.navy);
  doc.font("Helvetica-Bold").fontSize(9).fillColor("#FFFFFF").text("Description", 58, y + 7, { width: 290 }).text("Providers", 350, y + 7, { width: 50, align: "right" }).text("Unit price", 405, y + 7, { width: 65, align: "right" }).text("Amount", 475, y + 7, { width: 65, align: "right" });
  y += 22;
  doc.rect(48, y, W, 58).stroke(C.line);
  doc.font("Helvetica-Bold").fontSize(9.5).fillColor(C.ink).text("Institutional Life Support Programme (ILSP)", 58, y + 8, { width: 285 });
  doc.font("Helvetica").fontSize(8).fillColor(C.muted).text("Online coursework with hands-on sessions scheduled in cohorts after payment. PALS and NRP included. Paeds Resus certificate. Includes a 6-month free trial of IERS and ICPD from payment confirmation.", 58, y + 22, { width: 285 });
  doc.font("Helvetica").fontSize(9).fillColor(C.ink).text(String(inv.providerCount), 350, y + 8, { width: 50, align: "right" }).text(kes(inv.listTotalKes / Math.max(1, inv.providerCount)), 405, y + 8, { width: 65, align: "right" }).text(kes(inv.listTotalKes), 475, y + 8, { width: 65, align: "right" });
  y += 70;

  const line = (label: string, value: string, bold = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 11 : 9).fillColor(C.ink).text(label, 330, y, { width: 120 }).text(value, 450, y, { width: 90, align: "right" });
    y += bold ? 22 : 16;
  };
  if (inv.discountKes > 0) line("Institutional discount", `- ${kes(inv.discountKes)}`);
  line("VAT", "Not applicable");
  doc.moveTo(330, y).lineTo(540, y).stroke(C.line); y += 6;
  line("Total due", kes(inv.totalAmountKes), true);

  y += 14;
  doc.roundedRect(48, y, W, 112, 4).fillAndStroke("#F0FDFA", C.teal);
  doc.font("Helvetica-Bold").fontSize(10).fillColor(C.teal).text("Pay by bank transfer", 60, y + 10);
  const rows: Array<[string, string]> = [["Bank", PAEDS_RESUS_BILLING.bankName], ["Branch", PAEDS_RESUS_BILLING.bankBranch], ["Account name", PAEDS_RESUS_BILLING.accountName], ["Account number", PAEDS_RESUS_BILLING.accountNumber], ["Payment reference", inv.paymentReference]];
  rows.forEach(([label, value], i) => {
    doc.font("Helvetica").fontSize(9).fillColor(C.muted).text(label, 60, y + 28 + i * 15, { width: 120 });
    doc.font("Helvetica-Bold").fontSize(9).fillColor(C.ink).text(value, 185, y + 28 + i * 15, { width: 340 });
  });
  y += 128;
  doc.font("Helvetica").fontSize(8.5).fillColor(C.muted).text(
    `Please quote the payment reference exactly so we can match your transfer. Your providers are activated as soon as we confirm the payment, usually within one working day. After paying, open this order in your institution portal and tell us the bank reference, or send it to ${PAEDS_RESUS_BILLING.emails}. Hands-on sessions do not need a date to pay: we schedule them in cohorts as your staff finish the online coursework.`,
    48, y, { width: W, lineGap: 2 },
  );
  doc.font("Helvetica").fontSize(7.5).fillColor(C.muted).text(`${PAEDS_RESUS_BILLING.legalName} · KRA PIN ${PAEDS_RESUS_BILLING.kraPin} · Computer-generated invoice, no signature required.`, 48, doc.page.height - 60, { width: W, align: "center", lineBreak: false });
  doc.end();
  return stream;
}
