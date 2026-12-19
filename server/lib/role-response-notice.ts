import { and, eq } from "drizzle-orm";
import { facilityDepartments, inAppNotifications, institutionalAccounts, users } from "../../drizzle/schema";
import type { AppDb } from "./institution-access";

/** "Male Surgical at Mathari Hospital", or the plainest wording the records allow. Never a raw department id. */
export async function departmentAtHospital(db: AppDb, institutionId: number, departmentId: number): Promise<string> {
  try {
    const [row] = await db
      .select({ department: facilityDepartments.departmentName, hospital: institutionalAccounts.companyName })
      .from(facilityDepartments)
      .leftJoin(institutionalAccounts, eq(institutionalAccounts.id, facilityDepartments.institutionId))
      .where(and(eq(facilityDepartments.id, departmentId), eq(facilityDepartments.institutionId, institutionId)))
      .limit(1);
    return formatDepartmentAtHospital(row?.department, row?.hospital);
  } catch (error) {
    console.error("[role-notice] could not read the department and hospital names", error);
    return "your department";
  }
}

export function formatDepartmentAtHospital(department?: string | null, hospital?: string | null): string {
  const dept = department?.trim() || "your department";
  const site = hospital?.trim();
  return site ? `${dept} at ${site}` : dept;
}

export function roleResponseNoticeText(input: {
  responderName: string;
  roleLabel: string;
  place: string;
  response: "accept" | "decline";
  declineReason?: string | null;
}): { title: string; body: string } {
  if (input.response === "accept") {
    return {
      title: `${input.roleLabel} role accepted`,
      body: `${input.responderName} accepted the ${input.roleLabel} role for ${input.place}.`,
    };
  }
  const reason = input.declineReason?.trim();
  return {
    title: `${input.roleLabel} role declined`,
    body: `${input.responderName} declined the ${input.roleLabel} role for ${input.place}.${reason ? ` Their reason: ${reason}` : ""} You can appoint someone else.`.slice(0, 1000),
  };
}

/**
 * Tells the person who made an appointment that it was accepted or declined, so a declined role is not left
 * empty without anyone knowing. Best effort: a failure here never undoes the response itself.
 */
export async function notifyAppointerOfRoleResponse(db: AppDb, input: {
  appointerUserId: number | null | undefined;
  responderUserId: number;
  institutionId: number;
  departmentId: number;
  assignmentId: number;
  roleKey: string;
  roleLabel: string;
  response: "accept" | "decline";
  declineReason?: string | null;
  actionUrl: string;
}): Promise<void> {
  if (!input.appointerUserId || input.appointerUserId === input.responderUserId) return;
  try {
    const [responder] = await db.select({ name: users.name }).from(users).where(eq(users.id, input.responderUserId)).limit(1);
    const place = await departmentAtHospital(db, input.institutionId, input.departmentId);
    const { title, body } = roleResponseNoticeText({
      responderName: responder?.name?.trim() || "The person you appointed",
      roleLabel: input.roleLabel,
      place,
      response: input.response,
      declineReason: input.declineReason,
    });
    await db.insert(inAppNotifications).values({
      userId: input.appointerUserId,
      type: "institution_role_response",
      domain: "role",
      severity: input.response === "decline" ? "action_required" : "info",
      requiresAction: input.response === "decline",
      institutionId: input.institutionId,
      departmentId: input.departmentId,
      title,
      body,
      actionUrl: input.actionUrl,
      relatedId: input.assignmentId,
      dataJson: JSON.stringify({ institutionId: input.institutionId, departmentId: input.departmentId, roleKey: input.roleKey, assignmentId: input.assignmentId, response: input.response }),
      dedupeKey: `institution-role-response:${input.roleKey}:${input.assignmentId}:${input.responderUserId}:${Date.now()}`,
      read: false,
    });
  } catch (error) {
    console.error("[role-notice] could not tell the appointer about the response", error);
  }
}
