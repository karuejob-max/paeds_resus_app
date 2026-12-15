import { and, eq, inArray } from "drizzle-orm";
import {
  facilityDepartments, inAppNotifications, institutionDepartmentHeads, institutionDutyEntries, institutionDutyRotas, institutionProductRoles, institutionalProducts,
  institutionalStaffMembers, users,
} from "../../drizzle/schema";
import { getDb } from "../db";
import { activeStaffCondition } from "./institution-active-member";
import { isRegisteredRnProfile } from "./iers-provider-eligibility";
import { isLiveHeadStatus } from "./department-head-deputy";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type DiscrepancyKind = "head_not_on_rota" | "deputy_not_on_rota" | "on_list_not_on_rota";
export interface RotaDiscrepancy { kind: DiscrepancyKind; name: string; userId: number | null; staffMemberId: number | null }
export interface DepartmentDiscrepancies { departmentId: number; departmentName: string; rotaMonth: string; items: RotaDiscrepancy[] }

/**
 * Where a ward's published rota and its department list disagree. The rota is what the ward actually works, so every
 * mismatch is a question for review: moved to another ward, on long leave, resigned, left off the rota by mistake, or
 * (for the head or deputy) the in-charge has changed. Only departments that have a published rota are compared.
 */
export async function findRotaDiscrepancies(db: Db, institutionId: number, departmentIds: number[] | null): Promise<DepartmentDiscrepancies[]> {
  const rotas = await db.select({ id: institutionDutyRotas.id, departmentId: institutionDutyRotas.departmentId, month: institutionDutyRotas.month })
    .from(institutionDutyRotas)
    .where(and(eq(institutionDutyRotas.institutionId, institutionId), eq(institutionDutyRotas.status, "published"), ...(departmentIds ? [inArray(institutionDutyRotas.departmentId, departmentIds)] : [])));
  if (!rotas.length) return [];
  const deptIds = [...new Set(rotas.map(r => r.departmentId))];
  const [entries, staff, heads, depts] = await Promise.all([
    db.selectDistinct({ departmentId: institutionDutyEntries.departmentId, staffMemberId: institutionDutyEntries.staffMemberId, userId: institutionDutyEntries.userId })
      .from(institutionDutyEntries).where(inArray(institutionDutyEntries.rotaId, rotas.map(r => r.id))),
    db.select({ id: institutionalStaffMembers.id, userId: institutionalStaffMembers.userId, name: institutionalStaffMembers.staffName, departmentId: institutionalStaffMembers.facilityDepartmentId, staffRole: institutionalStaffMembers.staffRole, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
      .from(institutionalStaffMembers).leftJoin(users, eq(users.id, institutionalStaffMembers.userId))
      .where(and(eq(institutionalStaffMembers.institutionalAccountId, institutionId), activeStaffCondition(), inArray(institutionalStaffMembers.facilityDepartmentId, deptIds))),
    db.select({ departmentId: institutionDepartmentHeads.departmentId, userId: institutionDepartmentHeads.userId, status: institutionDepartmentHeads.assignmentStatus, deputyUserId: institutionDepartmentHeads.deputyUserId, deputyStatus: institutionDepartmentHeads.deputyAssignmentStatus })
      .from(institutionDepartmentHeads).where(and(eq(institutionDepartmentHeads.institutionalAccountId, institutionId), inArray(institutionDepartmentHeads.departmentId, deptIds))),
    db.select({ id: facilityDepartments.id, name: facilityDepartments.departmentName }).from(facilityDepartments).where(inArray(facilityDepartments.id, deptIds)),
  ]);
  const deptName = new Map(depts.map(d => [d.id, d.name]));
  const lead = [...new Set([...heads.flatMap(h => [h.userId, h.deputyUserId])].filter((x): x is number => x != null))];
  const leadNames = lead.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, lead)) : [];
  const nameOf = new Map(leadNames.map(n => [n.id, n.name ?? `User ${n.id}`]));

  return deptIds.map(departmentId => {
    const here = entries.filter(e => e.departmentId === departmentId);
    const staffOnRota = new Set(here.map(e => e.staffMemberId));
    const usersOnRota = new Set(here.map(e => e.userId).filter((x): x is number => x != null));
    const items: RotaDiscrepancy[] = [];
    const seenUsers = new Set<number>();
    for (const h of heads.filter(x => x.departmentId === departmentId)) {
      if (h.status === "active" && !usersOnRota.has(h.userId)) { items.push({ kind: "head_not_on_rota", name: nameOf.get(h.userId) ?? `User ${h.userId}`, userId: h.userId, staffMemberId: null }); seenUsers.add(h.userId); }
      if (h.deputyStatus === "active" && isLiveHeadStatus(h.status) && h.deputyUserId != null && !usersOnRota.has(h.deputyUserId)) { items.push({ kind: "deputy_not_on_rota", name: nameOf.get(h.deputyUserId) ?? `User ${h.deputyUserId}`, userId: h.deputyUserId, staffMemberId: null }); seenUsers.add(h.deputyUserId); }
    }
    for (const s of staff.filter(x => x.departmentId === departmentId)) {
      if (staffOnRota.has(s.id) || (s.userId != null && (usersOnRota.has(s.userId) || seenUsers.has(s.userId)))) continue;
      if (!isRegisteredRnProfile(s)) continue; // the rota is a nursing rota
      items.push({ kind: "on_list_not_on_rota", name: s.name, userId: s.userId, staffMemberId: s.id });
    }
    return { departmentId, departmentName: deptName.get(departmentId) ?? `Department ${departmentId}`, rotaMonth: rotas.filter(r => r.departmentId === departmentId).map(r => r.month).sort().join(", "), items };
  }).filter(d => d.items.length > 0).sort((a, b) => a.departmentName.localeCompare(b.departmentName));
}

/** Raised for review when a ward publishes: the institution ERCo is told once per published rota. */
export async function raiseRotaDiscrepancies(db: Db, institutionId: number, departmentId: number, rotaId: number): Promise<number> {
  const [found] = await findRotaDiscrepancies(db, institutionId, [departmentId]);
  if (!found) return 0;
  const recipients = await db.select({ userId: institutionProductRoles.userId }).from(institutionProductRoles)
    .innerJoin(institutionalProducts, eq(institutionalProducts.id, institutionProductRoles.productId))
    .where(and(eq(institutionProductRoles.institutionalAccountId, institutionId), eq(institutionalProducts.productKey, "iers"), eq(institutionProductRoles.roleStatus, "active"), inArray(institutionProductRoles.roleKey, ["iers_coordinator", "iers_chair", "iers_governance"])));
  const ids = [...new Set(recipients.map(r => r.userId).filter((x): x is number => x != null))];
  if (!ids.length) return found.items.length;
  const head = found.items.some(i => i.kind !== "on_list_not_on_rota");
  await db.insert(inAppNotifications).values(ids.map(userId => ({
    userId, type: "rota_discrepancy", title: `${found.departmentName}: rota and ward list differ`,
    body: `${found.items.length} ${found.items.length === 1 ? "person is" : "people are"} on the ward list but not on the published rota${head ? ", including the ward head or deputy (the in-charge may have changed)" : ""}. Please review: moved, on leave, resigned, or left off by mistake.`,
    actionUrl: "/institution?section=iers&iersTab=workforce", relatedId: rotaId, institutionId, departmentId, read: false,
  })));
  return found.items.length;
}
