import { sql } from "drizzle-orm";
import { grandfatherCreditKes, type FinishedCourses } from "@shared/code-ready-grandfather";
import { creditPayment, ensureEnrollment } from "./code-ready-teams";

/**
 * Learners who already finished BLS or ACLS with Paeds Resus (a current final certificate) are counted as paid for it,
 * so they continue from the next step. Reads certificates and writes only Code Ready tables. Safe to repeat:
 * each credit has a fixed reference, and only the part not already on the ledger is added.
 */
type Db = any;

const BLS_CERTS = ["bls", "paeds_resus_bls_phase3", "paeds_resus_bls_provider"];
const ACLS_CERTS = ["acls", "paeds_resus_acls_phase3", "paeds_resus_acls_provider"];

export type GrandfatherRow = { userId: number; name: string; done: FinishedCourses; paidKes: number; creditKes: number; alreadyMoved: boolean };

export async function previewGrandfather(db: Db): Promise<GrandfatherRow[]> {
  const certs = await db.execute(sql`SELECT c.userId AS userId, c.programType AS programType FROM certificates c
    WHERE c.programType IN (${sql.join([...BLS_CERTS, ...ACLS_CERTS].map((p) => sql`${p}`), sql`,`)}) AND (c.expiryDate IS NULL OR c.expiryDate > NOW())`);
  const done = new Map<number, FinishedCourses>();
  for (const r of (certs as any)[0] as any[]) {
    const cur = done.get(Number(r.userId)) ?? { bls: false, acls: false };
    if (BLS_CERTS.includes(r.programType)) cur.bls = true;
    if (ACLS_CERTS.includes(r.programType)) cur.acls = true;
    done.set(Number(r.userId), cur);
  }
  if (!done.size) return [];
  const ids = [...done.keys()];
  const people = await db.execute(sql`SELECT u.id AS id, u.name AS name, e.movedAt AS movedAt, COALESCE(e.paidKes, 0) AS paidKes
    FROM users u LEFT JOIN codeReadyEnrollments e ON e.userId = u.id WHERE u.id IN (${sql.join(ids.map((i) => sql`${i}`), sql`,`)})`);
  return ((people as any)[0] as any[])
    .map((p) => {
      const d = done.get(Number(p.id))!;
      const paidKes = Number(p.paidKes);
      return { userId: Number(p.id), name: String(p.name ?? "").trim() || `User ${p.id}`, done: d, paidKes, creditKes: grandfatherCreditKes(d, paidKes), alreadyMoved: !!p.movedAt };
    })
    .sort((a, b) => b.creditKes - a.creditKes || a.name.localeCompare(b.name));
}

/** Credits everyone whose finished courses are worth more than their Code Ready ledger. Learners moved from NERP/IERP are left to that move. */
export async function applyGrandfather(db: Db, adminUserId: number) {
  const rows = (await previewGrandfather(db)).filter((r) => r.creditKes > 0 && !r.alreadyMoved);
  let credited = 0;
  let totalKes = 0;
  for (const r of rows) {
    await ensureEnrollment(db, r.userId, "admin");
    const label = r.done.acls ? "acls" : "bls";
    const res = await creditPayment(db, {
      userId: r.userId,
      amountKes: r.creditKes,
      kind: "admin_credit",
      reference: `grandfather:${r.userId}:${label}:${r.paidKes}`,
      note: `Finished ${label.toUpperCase()} with Paeds Resus before Code Ready`,
      recordedByUserId: adminUserId,
    });
    if (res.credited) {
      credited += 1;
      totalKes += r.creditKes;
    }
  }
  return { credited, totalKes };
}
