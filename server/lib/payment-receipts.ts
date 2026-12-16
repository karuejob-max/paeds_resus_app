import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { and, eq } from "drizzle-orm";
import { CODE_READY_TOTAL_KES } from "@shared/code-ready-pricing";
import { codeReadyEnrollments, codeReadyMpesaPayments, enrollments, ierpPayments, ierpProgramEnrollments, nerpOfferEnrollments, payments, users } from "../../drizzle/schema";

export type ReceiptSource = "payments" | "ierp" | "codeready";

export type ReceiptData = {
  source: ReceiptSource;
  paymentId: number;
  userId: number;
  receiptNumber: string;
  paidAt: Date;
  amountKes: number;
  mpesaReceipt: string | null;
  phone: string | null;
  program: "nerp" | "ierp" | "aha_direct" | "code_ready";
  /** Plain-words description of what the payment was for. */
  title: string;
  detail: string | null;
  /** Instalment programmes only. */
  paidToDateKes: number | null;
  totalKes: number | null;
  balanceKes: number | null;
  learnerName: string;
  email: string | null;
};

const PROGRAM_NAMES: Record<string, string> = {
  bls: "BLS Provider course",
  acls: "ACLS Provider course",
  pals: "PALS Provider course",
  nrp: "NRP Provider course",
  heartsaver: "Heartsaver course",
  instructor: "Instructor course",
};

function secret() {
  return process.env.JWT_SECRET?.trim() || "paeds-resus-receipt-dev";
}

export function signReceiptToken(source: ReceiptSource, paymentId: number): string {
  const body = `${source === "payments" ? "p" : source === "ierp" ? "i" : "c"}.${paymentId}`;
  const mac = crypto.createHmac("sha256", secret()).update(`receipt:${body}`).digest("hex").slice(0, 24);
  return `${body}.${mac}`;
}

export function verifyReceiptToken(token: string): { source: ReceiptSource; paymentId: number } | null {
  const [kind, id, mac] = String(token ?? "").split(".");
  if ((kind !== "p" && kind !== "i" && kind !== "c") || !/^\d{1,10}$/.test(id ?? "") || !mac) return null;
  const expected = crypto.createHmac("sha256", secret()).update(`receipt:${kind}.${id}`).digest("hex").slice(0, 24);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { source: kind === "p" ? "payments" : kind === "i" ? "ierp" : "codeready", paymentId: Number(id) };
}

const money = (n: number) => `KES ${Math.round(n).toLocaleString("en-KE")}`;
export { money as formatKes };

function receiptNumber(source: ReceiptSource, id: number, at: Date) {
  const ym = `${at.getUTCFullYear()}${String(at.getUTCMonth() + 1).padStart(2, "0")}`;
  return `PR-${ym}-${source === "payments" ? "P" : source === "ierp" ? "I" : "C"}${String(id).padStart(6, "0")}`;
}

/** Loads everything a receipt or thank-you needs. Returns null for payments we do not email (institutional, free, not completed). */
export async function loadReceiptData(db: any, source: ReceiptSource, paymentId: number): Promise<ReceiptData | null> {
  if (source === "ierp") {
    const [row] = await db.select().from(ierpPayments).where(eq(ierpPayments.id, paymentId)).limit(1);
    if (!row || row.status !== "completed" || Number(row.amountKsh) <= 0) return null;
    const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, row.userId)).limit(1);
    const [program] = await db.select().from(ierpProgramEnrollments).where(eq(ierpProgramEnrollments.id, row.programEnrollmentId)).limit(1);
    const total = Number(program?.effectiveFeeKes ?? 15000);
    const paid = Number(program?.totalPaidAmount ?? 0);
    const paidAt: Date = row.updatedAt ?? row.createdAt;
    return {
      source, paymentId, userId: row.userId, receiptNumber: receiptNumber(source, paymentId, paidAt), paidAt,
      amountKes: Number(row.amountKsh), mpesaReceipt: row.mpesaReceiptNumber ?? null, phone: row.phoneNumber ?? null,
      program: "ierp", title: "Interns Emergency Readiness Program (IERP)", detail: "Instalment towards your programme fee",
      paidToDateKes: paid, totalKes: total, balanceKes: Math.max(0, total - paid),
      learnerName: user?.name ?? "", email: user?.email ?? null,
    };
  }
  if (source === "codeready") {
    const [row] = await db.select().from(codeReadyMpesaPayments).where(eq(codeReadyMpesaPayments.id, paymentId)).limit(1);
    if (!row || row.status !== "completed" || Number(row.amountKes) <= 0) return null;
    const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, row.userId)).limit(1);
    const [enrolment] = await db.select({ paidKes: codeReadyEnrollments.paidKes }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, row.userId)).limit(1);
    const paid = Number(enrolment?.paidKes ?? row.amountKes);
    const paidAt: Date = row.updatedAt ?? row.createdAt;
    return {
      source, paymentId, userId: row.userId, receiptNumber: receiptNumber(source, paymentId, paidAt), paidAt,
      amountKes: Number(row.amountKes), mpesaReceipt: row.mpesaReceiptNumber ?? null, phone: row.phoneNumber ?? null,
      program: "code_ready", title: "Code Ready", detail: "Payment towards BLS and ACLS",
      paidToDateKes: paid, totalKes: CODE_READY_TOTAL_KES, balanceKes: Math.max(0, CODE_READY_TOTAL_KES - paid),
      learnerName: user?.name ?? "", email: user?.email ?? null,
    };
  }
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!row || row.status !== "completed" || row.paymentMethod === "entitlement" || Number(row.amount) <= 0) return null;
  if (row.ilsCredentialRequestId || row.institutionalTrainingOrderId) return null;
  const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, row.userId)).limit(1);
  const paidAt: Date = row.updatedAt ?? row.createdAt;
  const base = { source, paymentId, userId: row.userId, receiptNumber: receiptNumber(source, paymentId, paidAt), paidAt, amountKes: Number(row.amount), mpesaReceipt: row.mpesaReceiptNumber ?? null, phone: row.phoneNumber ?? null, learnerName: user?.name ?? "", email: user?.email ?? null };
  if (row.nerpOfferEnrollmentId) {
    const [offer] = await db.select().from(nerpOfferEnrollments).where(eq(nerpOfferEnrollments.id, row.nerpOfferEnrollmentId)).limit(1);
    const total = Number(offer?.totalAmountKes ?? 15000);
    const paid = Number(offer?.amountPaidKes ?? 0);
    return { ...base, program: "nerp", title: "Nurses Emergency Readiness Program (NERP)", detail: row.installmentNumber ? `Instalment ${row.installmentNumber}` : "Instalment towards your programme fee", paidToDateKes: paid, totalKes: total, balanceKes: Math.max(0, total - paid) };
  }
  const [enrollment] = await db.select({ programType: enrollments.programType }).from(enrollments).where(and(eq(enrollments.id, row.enrollmentId))).limit(1);
  const name = row.bundleCode === "bls_acls" ? "BLS and ACLS Provider courses" : PROGRAM_NAMES[String(enrollment?.programType ?? "")] ?? "Paeds Resus course";
  return { ...base, program: "aha_direct", title: name, detail: "AHA Direct (self-paid)", paidToDateKes: null, totalKes: null, balanceKes: null };
}

const TEAL = "#0a5a63";
const ORANGE = "#f47b20";

function receiptLogo(): Buffer | null {
  for (const p of [path.join(process.cwd(), "server", "assets", "receipt-logo.png"), path.join(process.cwd(), "client", "public", "paeds-resus-logo-brand.png")]) {
    try {
      if (fs.existsSync(p)) return fs.readFileSync(p);
    } catch { /* try next */ }
  }
  return null;
}

export function renderReceiptPdf(r: ReceiptData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 0, info: { Title: `Receipt ${r.receiptNumber}`, Author: "Paeds Resus Limited" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const W = doc.page.width;
    const L = 52;
    const R = W - 52;
    const ink = "#0b3a40";
    const grey = "#5f6f77";
    const line = "#dfe7e9";

    // Header: logo left, receipt title right, brand rule underneath.
    const logo = receiptLogo();
    if (logo) { try { doc.image(logo, L, 34, { width: 130 }); } catch { /* text fallback below */ } }
    if (!logo) doc.fillColor(TEAL).font("Helvetica-Bold").fontSize(22).text("Paeds Resus", L, 44);
    doc.fillColor(TEAL).font("Helvetica-Bold").fontSize(24).text("RECEIPT", L, 40, { width: R - L, align: "right" });
    doc.fillColor(grey).font("Helvetica").fontSize(10).text(r.receiptNumber, L, 70, { width: R - L, align: "right" });
    doc.rect(0, 112, W, 4).fill(TEAL);
    doc.rect(0, 116, 120, 4).fill(ORANGE);

    // Paid pill + who/when.
    const when = r.paidAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "long", timeStyle: "short" });
    doc.roundedRect(L, 144, 64, 22, 11).fill(TEAL);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(11).text("PAID", L, 150, { width: 64, align: "center" });
    doc.fillColor(grey).font("Helvetica").fontSize(9).text("RECEIVED FROM", L, 186);
    doc.fillColor(ink).font("Helvetica-Bold").fontSize(13).text(r.learnerName || "Learner", L, 200);
    if (r.email) doc.fillColor(grey).font("Helvetica").fontSize(10).text(r.email, L, 218);
    doc.fillColor(grey).font("Helvetica").fontSize(9).text("PAID ON", 330, 186);
    doc.fillColor(ink).font("Helvetica-Bold").fontSize(11).text(`${when} EAT`, 330, 200, { width: R - 330 });
    doc.fillColor(grey).font("Helvetica").fontSize(10).text(r.mpesaReceipt ? `M-Pesa reference ${r.mpesaReceipt}` : "Paid by M-Pesa", 330, 218, { width: R - 330 });

    // Itemised line.
    let y = 262;
    doc.rect(L, y, R - L, 26).fill(TEAL);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(10).text("DESCRIPTION", L + 12, y + 8).text("AMOUNT", L, y + 8, { width: R - L - 12, align: "right" });
    y += 26;
    doc.fillColor(ink).font("Helvetica-Bold").fontSize(12).text(r.title, L + 12, y + 14, { width: 330 });
    if (r.detail) doc.fillColor(grey).font("Helvetica").fontSize(10).text(r.detail, L + 12, y + 32, { width: 330 });
    doc.fillColor(ink).font("Helvetica").fontSize(12).text(money(r.amountKes), L, y + 14, { width: R - L - 12, align: "right" });
    y += 64;
    doc.moveTo(L, y).lineTo(R, y).strokeColor(line).lineWidth(1).stroke();

    // Totals.
    const totalRow = (label: string, value: string, strong = false) => {
      doc.fillColor(strong ? ink : grey).font(strong ? "Helvetica-Bold" : "Helvetica").fontSize(strong ? 13 : 10.5).text(label, 330, y, { width: 110 });
      doc.fillColor(ink).font(strong ? "Helvetica-Bold" : "Helvetica").fontSize(strong ? 13 : 10.5).text(value, 330, y, { width: R - 330 - 12, align: "right" });
      y += strong ? 26 : 20;
    };
    y += 14;
    totalRow("Subtotal", money(r.amountKes));
    totalRow("Total paid", money(r.amountKes), true);

    // Programme summary only where there is a fee being paid in instalments.
    if (r.paidToDateKes != null && r.totalKes != null) {
      y += 14;
      doc.roundedRect(L, y, R - L, 78, 8).fill("#eef6f6");
      doc.fillColor(TEAL).font("Helvetica-Bold").fontSize(9).text("YOUR PROGRAMME FEE", L + 16, y + 12);
      const cols: [string, string][] = [["Programme fee", money(r.totalKes)], ["Paid to date", money(r.paidToDateKes)], ["Balance remaining", money(r.balanceKes ?? 0)]];
      cols.forEach(([k, v], i) => {
        const x = L + 16 + i * 156;
        doc.fillColor(grey).font("Helvetica").fontSize(9).text(k, x, y + 32);
        doc.fillColor(ink).font("Helvetica-Bold").fontSize(13).text(v, x, y + 46);
      });
      y += 78;
    }

    y += 28;
    doc.fillColor(grey).font("Helvetica").fontSize(9.5).text("Thank you for learning with Paeds Resus. This receipt confirms the payment above. Please keep it for your records.", L, y, { width: R - L });

    // Footer band.
    const fy = doc.page.height - 70;
    doc.rect(0, fy, W, 70).fill(TEAL);
    doc.rect(0, fy, 120, 4).fill(ORANGE);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(10).text("Paeds Resus Limited", L, fy + 18);
    doc.font("Helvetica").fontSize(9).text("paedsresus254@gmail.com  |  0706 781 260  |  0710 606 854  |  paedsresus.com", L, fy + 36, { width: R - L });
    doc.end();
  });
}
