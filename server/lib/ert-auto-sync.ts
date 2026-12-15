import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { inAppNotifications, institutionDutyEntries, institutionDutyRotas, shiftUtlRosters, users } from "../../drizzle/schema";
import { nairobiToday, nextDay } from "../../shared/duty-rota";
import { getDb } from "../db";
import { saveShiftUtlRosterRow } from "../routers/institution";
import { computeRolePlan } from "./ert-role-plan";
import { memberWorkspacePath } from "../../shared/member-workspace-link";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const PERIODS = ["morning", "evening", "night"] as const;
export interface ErtSyncResult { created: number; revoked: number; failed: number }

/**
 * Keeps the dated UTL assignments (and so the ERT of each day) in step with the PUBLISHED duty rotas.
 * - Anyone the fair rotation names as a ward's UTL for a coming day who is not assigned yet gets the duty (pending acceptance, as always).
 * - A UTL who has not accepted yet and is no longer on the rota that day (rota re-published, or they were moved) is released.
 * Duties already accepted are never touched here: a change of rota for them goes through the normal reassign path.
 */
export async function syncErtFromRotas(db: Db, institutionId: number, actorUserId: number, days = 14): Promise<ErtSyncResult> {
  const result: ErtSyncResult = { created: 0, revoked: 0, failed: 0 };
  const [actor] = await db.select({ id: users.id, role: users.role, email: users.email }).from(users).where(eq(users.id, actorUserId)).limit(1);
  if (!actor) return result;
  const startDate = nairobiToday();
  let endDate = startDate;
  for (let i = 1; i < days; i++) endDate = nextDay(endDate);

  for (const period of PERIODS) {
    const plan = await computeRolePlan(db, { institutionId, startDate, days, period, departmentIds: null });
    if (plan.setupNeeded) return result;
    for (const pole of plan.poles) {
      for (const day of pole.days) {
        for (const utl of day.utls) {
          if (utl.assigned) continue;
          try {
            const saved = await saveShiftUtlRosterRow(db, actor, {
              institutionId, poleId: pole.poleId, departmentId: utl.departmentId, shiftDate: day.date, shiftType: period, utlUserId: utl.person.userId,
            }, { automatic: true });
            if (saved.changed) {
              result.created++;
              await db.insert(inAppNotifications).values({
                userId: utl.person.userId, type: "utl_duty_from_rota", title: "You are the unit team leader (UTL)",
                body: `From the published duty rota you are ${utl.departmentName}'s UTL on ${day.date} (${period}). Please accept it, or decline with a reason; the page also explains what is expected of you.`,
                actionUrl: memberWorkspacePath(institutionId), relatedId: saved.id, institutionId, departmentId: utl.departmentId, read: false,
              });
            }
          } catch (error) {
            result.failed++;
            console.warn(`[ERT sync] could not assign ${utl.person.name} in ${utl.departmentName} on ${day.date}:`, error instanceof Error ? error.message : error);
          }
        }
      }
    }
  }

  // Release not-yet-accepted UTL duties of people the published rota no longer has working that day.
  const pending = await db.select().from(shiftUtlRosters).where(and(
    eq(shiftUtlRosters.institutionId, institutionId), eq(shiftUtlRosters.assignmentStatus, "pending_acceptance"),
    gte(shiftUtlRosters.shiftDate, new Date(`${startDate}T00:00:00Z`)), lte(shiftUtlRosters.shiftDate, new Date(`${endDate}T00:00:00Z`)),
  ));
  if (pending.length) {
    const entries = await db.select({ date: institutionDutyEntries.dutyDate, departmentId: institutionDutyEntries.departmentId, userId: institutionDutyEntries.userId, period: institutionDutyEntries.period, kind: institutionDutyEntries.kind })
      .from(institutionDutyEntries)
      .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
      .where(and(eq(institutionDutyEntries.institutionId, institutionId), inArray(institutionDutyEntries.departmentId, [...new Set(pending.map(p => p.departmentId))]), gte(institutionDutyEntries.dutyDate, startDate), lte(institutionDutyEntries.dutyDate, endDate)));
    const covered = new Set(entries.map(e => `${e.departmentId}|${e.date}`));
    const working = new Set(entries.filter(e => e.kind === "work" && e.userId != null).map(e => `${e.departmentId}|${e.date}|${e.period}|${e.userId}`));
    for (const row of pending) {
      const date = row.shiftDate.toISOString().slice(0, 10);
      if (!covered.has(`${row.departmentId}|${date}`) || working.has(`${row.departmentId}|${date}|${row.shiftType}|${row.utlUserId}`)) continue;
      await db.update(shiftUtlRosters).set({ assignmentStatus: "unassigned" }).where(eq(shiftUtlRosters.id, row.id));
      await db.insert(inAppNotifications).values({
        userId: row.utlUserId, type: "utl_duty_released", title: "UTL duty released",
        body: `The updated duty rota no longer has you working on ${date} (${row.shiftType}), so the UTL duty for that shift was released.`,
        actionUrl: "/my-duties", relatedId: row.id, institutionId, departmentId: row.departmentId, read: false,
      });
      result.revoked++;
    }
  }
  return result;
}

/** Nightly: every institution that has a published rota. The actor recorded is whoever last published one. */
export async function syncAllErtFromRotas(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const rows = await db.select({ institutionId: institutionDutyRotas.institutionId, by: institutionDutyRotas.publishedByUserId, id: institutionDutyRotas.id })
    .from(institutionDutyRotas).where(eq(institutionDutyRotas.status, "published"));
  const latest = new Map<number, { by: number; id: number }>();
  for (const r of rows) if (!latest.has(r.institutionId) || latest.get(r.institutionId)!.id < r.id) latest.set(r.institutionId, { by: r.by, id: r.id });
  for (const [institutionId, { by }] of latest) {
    try {
      const r = await syncErtFromRotas(db, institutionId, by);
      console.log(`[ERT sync] institution ${institutionId}: created=${r.created} released=${r.revoked} failed=${r.failed}`);
    } catch (error) {
      console.error(`[ERT sync] institution ${institutionId} failed:`, error);
    }
  }
}
