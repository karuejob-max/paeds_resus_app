import { and, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { facilityDepartments, institutionDepartmentHeads, institutionDutyRotas, institutionProductRoles, institutionalProducts, shiftUtlRosters } from "../../drizzle/schema";
import { nairobiToday } from "../../shared/duty-rota";
import { getDb } from "../db";
import { findRotaDiscrepancies } from "./rota-discrepancies";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type StepState = "done" | "attention" | "todo";
export interface StepStatus { state: StepState; hint: string }
export interface TeamSetupStatus { departments: StepStatus; erco: StepStatus; rota: StepStatus; roster: StepStatus }

/** Where team and shift setup stands, one line per step, so the page can open on the first step that needs work. */
export async function loadTeamSetupStatus(db: Db, institutionId: number): Promise<TeamSetupStatus> {
  const depts = await db.select({ id: facilityDepartments.id, poleId: facilityDepartments.poleId, confirmedAt: facilityDepartments.confirmedAt, requiresPole: facilityDepartments.requiresPole })
    .from(facilityDepartments).where(and(eq(facilityDepartments.institutionId, institutionId), eq(facilityDepartments.isActive, true)));
  const inPoles = depts.filter(d => d.requiresPole);
  const unplaced = inPoles.filter(d => d.poleId == null || !d.confirmedAt);
  const departments: StepStatus = inPoles.length === 0
    ? { state: "todo", hint: "No departments grouped into poles yet" }
    : unplaced.length ? { state: "attention", hint: `${unplaced.length} department${unplaced.length === 1 ? "" : "s"} not yet in a confirmed pole` } : { state: "done", hint: `${inPoles.length} departments in poles` };

  const ids = inPoles.map(d => d.id);
  const roles = await db.select({ roleKey: institutionProductRoles.roleKey }).from(institutionProductRoles)
    .innerJoin(institutionalProducts, eq(institutionalProducts.id, institutionProductRoles.productId))
    .where(and(eq(institutionProductRoles.institutionalAccountId, institutionId), eq(institutionalProducts.productKey, "iers"), eq(institutionProductRoles.roleStatus, "active"), inArray(institutionProductRoles.roleKey, ["iers_chair", "iers_coordinator"])));
  const heads = ids.length ? await db.select({ departmentId: institutionDepartmentHeads.departmentId }).from(institutionDepartmentHeads)
    .where(and(eq(institutionDepartmentHeads.institutionalAccountId, institutionId), eq(institutionDepartmentHeads.assignmentStatus, "active"), inArray(institutionDepartmentHeads.departmentId, ids))) : [];
  const withHead = new Set(heads.map(h => h.departmentId));
  const noHead = ids.filter(id => !withHead.has(id));
  const erco: StepStatus = roles.length === 0
    ? { state: "todo", hint: "No ERCo chair or coordinator yet" }
    : noHead.length ? { state: "attention", hint: `${noHead.length} ward${noHead.length === 1 ? "" : "s"} without a head` } : { state: "done", hint: "ERCo and ward heads in place" };

  const month = nairobiToday().slice(0, 7);
  const rotas = ids.length ? await db.select({ departmentId: institutionDutyRotas.departmentId }).from(institutionDutyRotas)
    .where(and(eq(institutionDutyRotas.institutionId, institutionId), eq(institutionDutyRotas.status, "published"), eq(institutionDutyRotas.month, month), inArray(institutionDutyRotas.departmentId, ids))) : [];
  const withRota = new Set(rotas.map(r => r.departmentId));
  const noRota = ids.filter(id => !withRota.has(id));
  const mismatches = (await findRotaDiscrepancies(db, institutionId, null)).reduce((n, d) => n + d.items.length, 0);
  const rota: StepStatus = ids.length === 0
    ? { state: "todo", hint: "Set up departments first" }
    : noRota.length ? { state: "attention", hint: `${noRota.length} of ${ids.length} wards have no ${month} rota` }
      : mismatches ? { state: "attention", hint: `${mismatches} ${mismatches === 1 ? "person" : "people"} on ward lists but not on rotas` } : { state: "done", hint: `All ${ids.length} wards published` };

  const today = new Date(`${nairobiToday()}T00:00:00Z`);
  const upcoming = await db.select({ id: shiftUtlRosters.id }).from(shiftUtlRosters)
    .where(and(eq(shiftUtlRosters.institutionId, institutionId), gte(shiftUtlRosters.shiftDate, today), isNotNull(shiftUtlRosters.utlUserId))).limit(1);
  const roster: StepStatus = upcoming.length ? { state: "done", hint: "UTL duties are assigned" } : { state: "attention", hint: "No UTL duties yet: use Update now on Team leaders & ERT" };
  return { departments, erco, rota, roster };
}
