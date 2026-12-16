import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { certificates, codeReadyEnrollments, resusPasses, users } from "../../drizzle/schema";
import { isPhaseRecord, resusPassCourses, resusPassStamps } from "@shared/resuspass";

type Db = any;

async function certificateRows(db: Db, userId: number) {
  return db.select({ programType: certificates.programType, issueDate: certificates.issueDate, expiryDate: certificates.expiryDate, recipientName: certificates.recipientName })
    .from(certificates).where(eq(certificates.userId, userId));
}

/** The holder's own view. The check code is made the first time there is a course to show, and never changes. */
export async function myResusPass(db: Db, userId: number) {
  const rows = await certificateRows(db, userId);
  const courses = resusPassCourses(rows);
  let code: string | null = null;
  if (courses.length) {
    const read = async () => (await db.select({ code: resusPasses.code }).from(resusPasses).where(eq(resusPasses.userId, userId)).limit(1))[0]?.code ?? null;
    code = await read();
    if (!code) {
      try {
        await db.insert(resusPasses).values({ userId, code: randomBytes(16).toString("hex") });
      } catch {
        // Two requests at once: the other one made it.
      }
      code = await read();
    }
  }
  return { courses, stamps: resusPassStamps(rows), code };
}

/** What anyone with the link or QR code sees: the name and the courses. No email, phone, payments or progress. */
export async function checkResusPass(db: Db, code: string) {
  const [pass] = await db.select({ userId: resusPasses.userId }).from(resusPasses).where(eq(resusPasses.code, code)).limit(1);
  if (!pass) return { found: false as const };
  const rows = await certificateRows(db, pass.userId);
  const [user] = await db.select({ name: users.name }).from(users).where(eq(users.id, pass.userId)).limit(1);
  const name = rows.find((r: any) => r.recipientName?.trim())?.recipientName ?? user?.name ?? "";
  return { found: true as const, name: String(name), courses: resusPassCourses(rows), checkedAt: new Date() };
}

/**
 * For a learner who joined through Code Ready, phase records issued since then are gate passes: stamps, with no
 * certificate to list or download. Anything they already held, and everyone else's records, are unchanged.
 */
export async function gatePassFilter(db: Db, userId: number): Promise<(cert: { programType: string; issueDate: Date | string }) => boolean> {
  try {
    const [row] = await db.select({ movedAt: codeReadyEnrollments.movedAt, createdAt: codeReadyEnrollments.createdAt })
      .from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
    if (!row?.createdAt || row.movedAt) return () => false;
    const since = new Date(row.createdAt).getTime();
    return (cert) => isPhaseRecord(cert.programType) && new Date(cert.issueDate).getTime() >= since;
  } catch {
    return () => false;
  }
}
