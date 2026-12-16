import { and, asc, eq } from "drizzle-orm";
import { careFacilities, facilityDepartments } from "../../drizzle/schema";
import { KENYA_COUNTIES } from "@shared/kenya-counties";
import { countyKey, DEFAULT_WARDS, teamNameOptions } from "@shared/code-ready-team-form";
import { CodeReadyError } from "./code-ready-teams";

type Db = any;

async function getFacility(db: Db, facilityId: number) {
  const [f] = await db
    .select({ id: careFacilities.id, name: careFacilities.name, county: careFacilities.county, institutionalAccountId: careFacilities.institutionalAccountId, mergedIntoId: careFacilities.mergedIntoId })
    .from(careFacilities).where(eq(careFacilities.id, facilityId)).limit(1);
  if (!f || f.mergedIntoId) throw new CodeReadyError("bad_request", "Choose your facility from the list.");
  return f;
}

/** The institution's own departments when the facility has onboarded, otherwise the standard list. */
export async function wardsForFacility(db: Db, facilityId?: number | null): Promise<string[]> {
  if (!facilityId) return DEFAULT_WARDS;
  const f = await getFacility(db, facilityId);
  if (!f.institutionalAccountId) return DEFAULT_WARDS;
  const rows = await db.select({ name: facilityDepartments.departmentName }).from(facilityDepartments)
    .where(and(eq(facilityDepartments.institutionId, f.institutionalAccountId), eq(facilityDepartments.isActive, true)))
    .orderBy(asc(facilityDepartments.departmentName));
  return rows.length ? [...rows.map((r: { name: string }) => r.name), "Other ward or unit"] : DEFAULT_WARDS;
}

/** Checks the form's choices and returns what is stored. Facility name and county come from the registry. */
export async function resolveTeamPlace(db: Db, input: { name: string; facilityId?: number; wardName?: string; county?: string }) {
  const facility = input.facilityId ? await getFacility(db, input.facilityId) : null;
  const county = KENYA_COUNTIES.find((c) => countyKey(c) === countyKey(facility?.county || input.county || "")) ?? null;
  if (input.wardName && !(await wardsForFacility(db, input.facilityId)).includes(input.wardName)) throw new CodeReadyError("bad_request", "Choose your ward from the list.");
  if (!teamNameOptions(input.wardName ?? "").includes(input.name)) throw new CodeReadyError("bad_request", "Choose a team name from the list.");
  return { name: input.name, facilityId: facility?.id ?? null, facilityName: facility?.name ?? null, wardName: input.wardName ?? null, county };
}
