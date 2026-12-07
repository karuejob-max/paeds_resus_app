import crypto from "node:crypto";
import PDFDocument from "pdfkit";
import { and, eq } from "drizzle-orm";
import { enrollments, ierpPayments, ierpProgramEnrollments, nerpOfferEnrollments, payments, users } from "../../drizzle/schema";

export type ReceiptSource = "payments" | "ierp";

export type ReceiptData = {
  source: ReceiptSource;
  paymentId: number;
  userId: number;
  receiptNumber: string;
  paidAt: Date;
  amountKes: number;
  mpesaReceipt: string | null;
  phone: string | null;
  program: "nerp" | "ierp" | "aha_direct";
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
  const body = `${source === "payments" ? "p" : "i"}.${paymentId}`;
  const mac = crypto.createHmac("sha256", secret()).update(`receipt:${body}`).digest("hex").slice(0, 24);
  return `${body}.${mac}`;
}

export function verifyReceiptToken(token: string): { source: ReceiptSource; paymentId: number } | null {
  const [kind, id, mac] = String(token ?? "").split(".");
  if ((kind !== "p" && kind !== "i") || !/^\d{1,10}$/.test(id ?? "") || !mac) return null;
  const expected = crypto.createHmac("sha256", secret()).update(`receipt:${kind}.${id}`).digest("hex").slice(0, 24);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { source: kind === "p" ? "payments" : "ierp", paymentId: Number(id) };
}

const money = (n: number) => `KES ${Math.round(n).toLocaleString("en-KE")}`;
export { money as formatKes };

function receiptNumber(source: ReceiptSource, id: number, at: Date) {
  const ym = `${at.getUTCFullYear()}${String(at.getUTCMonth() + 1).padStart(2, "0")}`;
  return `PR-${ym}-${source === "payments" ? "P" : "I"}${String(id).padStart(6, "0")}`;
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

export function renderReceiptPdf(r: ReceiptData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: `Receipt ${r.receiptNumber}`, Author: "Paeds Resus Limited" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const ink = "#0f2a43";
    const grey = "#5b6b7b";
    doc.rect(0, 0, doc.page.width, 92).fill(ink);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(22).text("Paeds Resus", 56, 30);
    doc.font("Helvetica").fontSize(10).text("Hospital Preparedness. Payment receipt.", 56, 58);
    doc.fillColor(ink).font("Helvetica-Bold").fontSize(18).text("Thank you for your payment", 56, 124);
    doc.fillColor(grey).font("Helvetica").fontSize(10).text(`Receipt ${r.receiptNumber}`, 56, 150);
    const when = r.paidAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "long", timeStyle: "short" });
    const rows: [string, string][] = [
      ["Received from", r.learnerName || "Learner"],
      ["For", r.title],
      ...(r.detail ? ([["Details", r.detail]] as [string, string][]) : []),
      ["Amount received", money(r.amountKes)],
      ["Paid on", `${when} (EAT)`],
      ["Payment method", r.mpesaReceipt ? `M-Pesa, reference ${r.mpesaReceipt}` : "M-Pesa"],
      ...(r.paidToDateKes != null && r.totalKes != null
        ? ([["Paid to date", `${money(r.paidToDateKes)} of ${money(r.totalKes)}`], ["Balance remaining", money(r.balanceKes ?? 0)]] as [string, string][])
        : []),
    ];
    let y = 190;
    for (const [label, value] of rows) {
      doc.fillColor(grey).font("Helvetica").fontSize(10).text(label, 56, y, { width: 150 });
      doc.fillColor(ink).font(label === "Amount received" ? "Helvetica-Bold" : "Helvetica").fontSize(label === "Amount received" ? 14 : 11).text(value, 210, y - (label === "Amount received" ? 2 : 0), { width: 330 });
      y += label === "Amount received" ? 32 : 26;
      doc.moveTo(56, y - 8).lineTo(540, y - 8).strokeColor("#e3e8ee").lineWidth(0.5).stroke();
    }
    doc.fillColor(grey).font("Helvetica").fontSize(9).text("Paeds Resus Limited. This receipt confirms the payment above. Keep it for your records.", 56, y + 24, { width: 484 });
    doc.text("Questions: paedsresus254@gmail.com | 0706 781 260 | 0710 606 854", 56, y + 52, { width: 484 });
    doc.end();
  });
}
