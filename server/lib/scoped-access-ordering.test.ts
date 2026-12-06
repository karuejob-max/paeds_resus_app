import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regression guard for the "You do not have access to this institution" bug.
 * assertInstitutionAccess admits institution administrators only. When an endpoint
 * calls it BEFORE a role-aware check (department head, ERCo, CPD coordinator, product
 * role), every non-administrator role holder is rejected before their role is ever read.
 * Such endpoints must use assertInstitutionScopedAccess as the first gate instead.
 */
const ROLE_AWARE = /assertCanManageArea|assertCanManageDepartmentHead|assertCanManageProductRoles|assertInstitutionProductRole|assertIersInstitutionReadAccess|assertIersPoleRotaReadAccess/;

function procedures(source: string) {
  return source
    .split(/\n(?=  [A-Za-z0-9_]+: (?:protectedProcedure|publicProcedure|adminProcedure|[A-Za-z]+Procedure))/)
    .slice(1)
    .map(body => ({ name: body.split(":")[0].trim(), body }));
}

describe("institution access gate ordering", () => {
  const dir = join(__dirname, "..", "routers");
  const files = readdirSync(dir).filter(name => name.endsWith(".ts") && !name.endsWith(".test.ts"));

  it("never puts the administrator-only gate in front of a role-aware check", () => {
    const offenders: string[] = [];
    for (const file of files) {
      for (const procedure of procedures(readFileSync(join(dir, file), "utf8"))) {
        if (procedure.body.includes("await assertInstitutionAccess(") && ROLE_AWARE.test(procedure.body)) {
          offenders.push(`${file}:${procedure.name}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("lets accepted Departmental Heads and Deputies use the CPD presenter search", () => {
    const source = readFileSync(join(dir, "cpd.ts"), "utf8");
    const start = source.indexOf("async function assertCpdInstitutionAccess");
    const body = source.slice(start, source.indexOf("async function syncUserProfileDepartment"));
    expect(body).toContain("institutionDepartmentHeads");
    expect(body).toContain("deputyAssignmentStatus");
  });
});
