import { describe, expect, it } from "vitest";
import { assertMayRecordDeparture, type DepartureTarget } from "./department-departure";

const target = (over: Partial<DepartureTarget> = {}): DepartureTarget => ({
  staffMemberId: 10, userId: 200, facilityDepartmentId: 5, isInstitutionAdmin: false, holdsHeadSeat: false, ...over,
});
const head = (departmentIds: number[]) => ({ kind: "department" as const, head: true, departmentIds });
const caller = { id: 100 };

describe("assertMayRecordDeparture", () => {
  it("lets a Head or Deputy record a departure from their own department", () => {
    expect(() => assertMayRecordDeparture(head([5]), caller, target())).not.toThrow();
  });
  it("lets a Head record a departure for someone with no Paeds Resus account", () => {
    expect(() => assertMayRecordDeparture(head([5]), caller, target({ userId: null }))).not.toThrow();
  });
  it("refuses a Head for a person in another department", () => {
    expect(() => assertMayRecordDeparture(head([5]), caller, target({ facilityDepartmentId: 6 }))).toThrow(/Head or Deputy of this person's department/);
  });
  it("refuses when the person has no department on record", () => {
    expect(() => assertMayRecordDeparture(head([5]), caller, target({ facilityDepartmentId: null }))).toThrow(/Head or Deputy/);
  });
  it("refuses an ERCo or CPD Coordinator who is not a Head", () => {
    expect(() => assertMayRecordDeparture({ kind: "department", head: false, departmentIds: [5] }, caller, target())).toThrow(/Head or Deputy/);
  });
  it("refuses someone with no appointment at all", () => {
    expect(() => assertMayRecordDeparture({ kind: "none", head: false, departmentIds: [] }, caller, target())).toThrow(/Head or Deputy/);
  });
  it("never lets anyone record their own departure, administrators included", () => {
    expect(() => assertMayRecordDeparture({ kind: "admin", head: false, departmentIds: null }, caller, target({ userId: 100 }))).toThrow(/own departure/);
    expect(() => assertMayRecordDeparture(head([5]), caller, target({ userId: 100 }))).toThrow(/own departure/);
  });
  it("stops a Deputy (or another Head) removing the Departmental Head or an institution administrator", () => {
    expect(() => assertMayRecordDeparture(head([5]), caller, target({ holdsHeadSeat: true }))).toThrow(/Only an administrator can record that a Head/);
    expect(() => assertMayRecordDeparture(head([5]), caller, target({ isInstitutionAdmin: true }))).toThrow(/administers the institution/);
  });
  it("lets administrators and Chairs record any departure, including a Head", () => {
    for (const kind of ["admin", "chair"] as const) {
      expect(() => assertMayRecordDeparture({ kind, head: false, departmentIds: null }, caller, target({ facilityDepartmentId: 99, holdsHeadSeat: true }))).not.toThrow();
    }
  });
});
