import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHIFT_CODES,
  expandLeaveBlocks,
  checkReassignment,
  defaultLifeSupportRequirement,
  lifeSupportGapsFor,
  parseLifeSupportRequirement,
  countOnDuty,
  matchStaffName,
  normalizeName,
  parseCsvGrid,
  parseDayHeader,
  parseRotaGrid,
  resolveRota,
  shiftPeriodOf,
  shiftsOverlap,
  validateLegend,
  type DirectoryPerson,
} from "./duty-rota";

const directory: DirectoryPerson[] = [
  { staffMemberId: 1, userId: 11, name: "Jane Wanjiku Kamau" },
  { staffMemberId: 2, userId: 12, name: "Peter Otieno" },
  { staffMemberId: 3, userId: null, name: "Mary Achieng" },
  { staffMemberId: 4, userId: 14, name: "Mary Wanjiru" },
];

function rotaCsv(rows: string[][], days = 7): string {
  const header = ["S/N", "NAME", ...Array.from({ length: days }, (_, i) => String(i + 1))];
  return [header, ...rows].map(r => r.join(",")).join("\n");
}

describe("parseDayHeader", () => {
  it("reads common header styles", () => {
    expect(parseDayHeader("1", "2026-12")).toBe("2026-12-01");
    expect(parseDayHeader("Mon 15", "2026-12")).toBe("2026-12-15");
    expect(parseDayHeader("01/12/2026", "2026-12")).toBe("2026-12-01");
    expect(parseDayHeader("2026-12-31", "2026-12")).toBe("2026-12-31");
    expect(parseDayHeader("5-Dec", "2026-12")).toBe("2026-12-05");
  });
  it("flags dates outside the month and non-dates", () => {
    expect(parseDayHeader("31", "2026-11")).toBe("outside");
    expect(parseDayHeader("01/01/2027", "2026-12")).toBe("outside");
    expect(parseDayHeader("NAME", "2026-12")).toBeNull();
    expect(parseDayHeader("", "2026-12")).toBeNull();
  });
});

describe("parseRotaGrid", () => {
  it("parses names, finds the header row below a title, ignores the S/N column", () => {
    const csv = ["PAEDIATRIC WARD ROTA DECEMBER", "", rotaCsv([["1", "Sr. Jane Kamau", "M", "M", "O", "N", "N", "O", "AL"], ["2", "Peter Otieno", "N", "O", "E", "E", "O", "M", "M"]])].join("\n");
    const parsed = parseRotaGrid(parseCsvGrid(csv), "2026-12");
    expect(parsed.issues).toEqual([]);
    expect(parsed.dates).toHaveLength(7);
    expect(parsed.rows.map(r => r.rawName)).toEqual(["Sr. Jane Kamau", "Peter Otieno"]);
    expect(parsed.rows[0].cells[3].codes).toEqual(["N"]);
  });
  it("skips sub-heading rows that have no shifts", () => {
    const parsed = parseRotaGrid(parseCsvGrid(rotaCsv([["", "REGISTERED NURSES", "", "", "", "", "", "", ""], ["1", "Peter Otieno", "M", "M", "M", "M", "M", "O", "O"]])), "2026-12");
    expect(parsed.rows.map(r => r.rawName)).toEqual(["Peter Otieno"]);
  });
  it("reports duplicate names and a missing date row", () => {
    const dup = parseRotaGrid(parseCsvGrid(rotaCsv([["1", "Peter Otieno", "M", "M", "M", "M", "M", "O", "O"], ["2", "peter otieno", "N", "N", "N", "N", "N", "O", "O"]])), "2026-12");
    expect(dup.issues.some(i => i.code === "duplicate_name")).toBe(true);
    const none = parseRotaGrid([["a", "b"], ["c", "d"]], "2026-12");
    expect(none.issues[0].code).toBe("no_header");
  });
  it("splits multi-code cells", () => {
    const parsed = parseRotaGrid(parseCsvGrid(rotaCsv([["1", "Peter Otieno", "M/E", "N", "O", "O", "O", "O", "O"]])), "2026-12");
    expect(parsed.rows[0].cells[0].codes).toEqual(["M", "E"]);
  });
});

describe("name matching", () => {
  it("normalises titles and order", () => {
    expect(normalizeName("Sr. Kamau, Jane (intern)")).toBe(normalizeName("jane kamau"));
  });
  it("exact match ignores titles and word order", () => {
    expect(matchStaffName("Otieno Peter", directory).status).toBe("exact");
    expect(matchStaffName("SN Peter Otieno", directory).candidates[0].staffMemberId).toBe(2);
  });
  it("a shortened name is only 'likely' and needs confirmation", () => {
    const match = matchStaffName("Jane Kamau", directory);
    expect(match.status).toBe("likely");
    expect(match.candidates[0].staffMemberId).toBe(1);
  });
  it("a shared first name is not a match, and two Marys are ambiguous when only the first name is given", () => {
    expect(matchStaffName("Mary", directory).status).toBe("ambiguous");
    expect(matchStaffName("Jane Mwangi", directory).status).toBe("none");
  });
  it("tolerates one typo on a longer token", () => {
    expect(matchStaffName("Peter Otiano", directory).candidates[0]?.staffMemberId).toBe(2);
  });
  it("uses a remembered alias", () => {
    const aliases = new Map([[normalizeName("Mama Mary"), 3]]);
    expect(matchStaffName("Mama Mary", directory, aliases)).toMatchObject({ status: "alias" });
  });
});

describe("resolveRota", () => {
  const parsed = parseRotaGrid(parseCsvGrid(rotaCsv([
    ["1", "Peter Otieno", "M", "M", "O", "N", "N", "O", "AL"],
    ["2", "Jane Kamau", "E", "E", "E", "O", "O", "M", "M"],
  ])), "2026-12");

  it("blocks publishing until a likely name is confirmed, then publishes", () => {
    const first = resolveRota(parsed, DEFAULT_SHIFT_CODES, directory);
    expect(first.readyToPublish).toBe(false);
    expect(first.issues.some(i => i.code === "unmatched_name")).toBe(true);
    const confirmed = resolveRota(parsed, DEFAULT_SHIFT_CODES, directory, { confirmations: new Map([[parsed.rows[1].rowNumber, 1]]) });
    expect(confirmed.readyToPublish).toBe(true);
    expect(confirmed.counts.people).toBe(2);
    expect(confirmed.entries.find(e => e.staffMemberId === 2 && e.date === "2026-12-04")).toMatchObject({ code: "N", endDayOffset: 1, period: "night" });
  });
  it("blocks on codes missing from the legend and names them", () => {
    const withX = parseRotaGrid(parseCsvGrid(rotaCsv([["1", "Peter Otieno", "X", "M", "M", "M", "M", "O", "O"]])), "2026-12");
    const result = resolveRota(withX, DEFAULT_SHIFT_CODES, directory);
    expect(result.readyToPublish).toBe(false);
    expect(result.issues.find(i => i.code === "unknown_shift_code")?.shiftCode).toBe("X");
    const fixed = resolveRota(withX, [...DEFAULT_SHIFT_CODES, { code: "X", label: "Special", kind: "off" }], directory);
    expect(fixed.readyToPublish).toBe(true);
  });
  it("warns when two shifts in one cell overlap", () => {
    const overlap = parseRotaGrid(parseCsvGrid(rotaCsv([["1", "Peter Otieno", "M/D", "M", "M", "M", "M", "O", "O"]])), "2026-12");
    const result = resolveRota(overlap, DEFAULT_SHIFT_CODES, directory);
    expect(result.issues.some(i => i.code === "work_shift_overlap")).toBe(true);
    expect(result.readyToPublish).toBe(true);
  });
});

describe("helpers", () => {
  it("classifies periods and overlaps", () => {
    expect(shiftPeriodOf("07:00")).toBe("morning");
    expect(shiftPeriodOf("14:00")).toBe("evening");
    expect(shiftPeriodOf("21:00")).toBe("night");
    const [m, n] = ["M", "N"].map(code => DEFAULT_SHIFT_CODES.find(c => c.code === code)!);
    expect(shiftsOverlap(m, n)).toBe(false);
  });
  it("validates a legend", () => {
    expect(validateLegend(DEFAULT_SHIFT_CODES)).toEqual([]);
    expect(validateLegend([{ code: "Z", label: "Z", kind: "work" }])).toHaveLength(1);
    expect(validateLegend([{ code: "O", label: "a", kind: "off" }, { code: "o", label: "b", kind: "off" }])).toHaveLength(1);
  });
  it("counts people on duty by period and leave", () => {
    expect(countOnDuty([
      { staffMemberId: 1, kind: "work", period: "morning" },
      { staffMemberId: 2, kind: "work", period: "night" },
      { staffMemberId: 2, kind: "work", period: "morning" },
      { staffMemberId: 3, kind: "leave", period: null },
    ])).toEqual({ morning: 2, evening: 0, night: 1, total: 2, onLeave: 1 });
  });
});

describe("lifeSupportGapsFor", () => {
  it("flags shifts with nobody ACLS-current, and says when BLS is missing too", () => {
    expect(lifeSupportGapsFor([
      { period: "morning", people: [["BLS", "ACLS"], ["BLS"]] },
      { period: "evening", people: [["BLS"], []] },
      { period: "night", people: [[], []] },
    ])).toEqual(["No ACLS-current nurse on the evening shift", "No BLS- or ACLS-current staff on the night shift"]);
  });
  it("ignores shifts with nobody scheduled", () => {
    expect(lifeSupportGapsFor([{ period: "night", people: [] }])).toEqual([]);
  });
});

describe("life support requirement per department", () => {
  it("defaults by department name and honours an override", () => {
    expect(defaultLifeSupportRequirement("Critical Care: ICU")).toBe("acls");
    expect(defaultLifeSupportRequirement("Emergency Department")).toBe("acls");
    expect(defaultLifeSupportRequirement("Clinics: MCH")).toBe("none");
    expect(defaultLifeSupportRequirement("Administration: Nursing")).toBe("none");
    expect(defaultLifeSupportRequirement("Internal Medicine: Male Medical Ward")).toBe("bls");
    expect(parseLifeSupportRequirement("bls", "Critical Care: ICU")).toBe("bls");
    expect(parseLifeSupportRequirement(null, "Critical Care: ICU")).toBe("acls");
  });
  it("applies the requirement", () => {
    const shifts = [{ period: "night" as const, people: [["BLS"], ["BLS"]] }];
    expect(lifeSupportGapsFor(shifts, "acls")).toEqual(["No ACLS-current nurse on the night shift"]);
    expect(lifeSupportGapsFor(shifts, "bls")).toEqual([]);
    expect(lifeSupportGapsFor(shifts, "none")).toEqual([]);
    expect(lifeSupportGapsFor([{ period: "night", people: [[]] }], "bls")).toEqual(["No BLS-current staff on the night shift"]);
  });
});

describe("checkReassignment", () => {
  const morning = { id: 1, kind: "work" as const, startTime: "07:00", endTime: "14:00", endDayOffset: 0 };
  it("replaces a planned day off", () => {
    expect(checkReassignment(morning, [{ id: 9, kind: "off", startTime: null, endTime: null, endDayOffset: 0 }])).toEqual({ ok: true, dropEntryIds: [9], locum: true });
  });
  it("lets someone on leave take the shift as a locum and keeps their leave", () => {
    expect(checkReassignment(morning, [{ id: 2, kind: "leave", startTime: null, endTime: null, endDayOffset: 0 }])).toEqual({ ok: true, dropEntryIds: [], locum: true });
  });
  it("refuses overlapping shifts but allows back-to-back ones", () => {
    expect(checkReassignment(morning, [{ id: 3, kind: "work", startTime: "07:00", endTime: "19:00", endDayOffset: 0 }])).toMatchObject({ ok: false });
    expect(checkReassignment(morning, [{ id: 4, kind: "work", startTime: "14:00", endTime: "21:00", endDayOffset: 0 }])).toMatchObject({ ok: true });
  });
  it("only hands over working shifts", () => {
    expect(checkReassignment({ ...morning, kind: "off" }, [])).toMatchObject({ ok: false });
  });
});

describe("real-world rota layouts (synthetic names)", () => {
  // Monday-to-Sunday sheet that runs 30 Nov to 27 Dec, with a weekday row, ratio/total rows and a locum row.
  const days = [30, ...Array.from({ length: 27 }, (_, i) => i + 1)];
  const weekdays = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
  const grid: string[][] = [
    ["CONSOLATA PAEDIATRIC WARD ROTA", ...Array(29).fill("")],
    ["S/N", "NAME", ...days.map(String), "TOTAL"],
    ["", "", ...days.map((_, i) => weekdays[i % 7]), ""],
    ["1", "AAA B", "M*", "N", "NO", "3", ...Array(24).fill("O"), ""],
    ["2", "CCC D", "A L", "M", "M", "PH", ...Array(24).fill("DO"), ""],
    ["", "LOCUM", "LC", ...Array(27).fill(""), ""],
    ["", "RATIO", ...Array(28).fill("1:4"), ""],
    ["", "TOTAL", ...Array(28).fill("2"), ""],
    ["", "M", ...Array(28).fill("2"), ""],
  ];

  it("reads a two-month week-aligned sheet and puts 30 Nov in November", () => {
    const parsed = parseRotaGrid(grid, "2026-12");
    expect(parsed.dates[0]).toBe("2026-11-30");
    expect(parsed.dates.at(-1)).toBe("2026-12-27");
    expect(parsed.issues.some(i => i.code === "spillover_dates")).toBe(true);
    expect(parsed.issues.some(i => i.code === "month_mismatch")).toBe(false);
  });

  it("keeps only real staff rows and notes the locum row", () => {
    const parsed = parseRotaGrid(grid, "2026-12");
    expect(parsed.rows.map(r => r.rawName)).toEqual(["AAA B", "CCC D"]);
    expect(parsed.locumDates).toEqual(["2026-11-30"]);
  });

  it("warns instead of importing the wrong month", () => {
    const parsed = parseRotaGrid(grid, "2026-11");
    expect(parsed.issues.some(i => i.code === "month_mismatch" && i.severity === "error")).toBe(true);
  });

  it("understands clinic codes, A L, M* and bare numbers without blocking", () => {
    const parsed = parseRotaGrid(grid, "2026-12");
    const resolved = resolveRota(parsed, DEFAULT_SHIFT_CODES, []);
    expect(resolved.issues.filter(i => i.code === "unknown_shift_code")).toEqual([]);
    expect(resolved.issues.filter(i => i.code === "assumed_reading").length).toBe(1);
  });
});

describe("Paeds ward defaults", () => {
  it("counts a 17:30 to 07:30 night as night, not evening", () => {
    expect(shiftPeriodOf("17:30", 1)).toBe("night");
  });
  it("does not count hospital cover as ward duty", () => {
    const parsed = parseRotaGrid([["NAME", "1", "2", "3", "4", "5"], ["AAA B", "HCO", "M", "N", "O", "O"]], "2026-12");
    const resolved = resolveRota(parsed, DEFAULT_SHIFT_CODES, [{ staffMemberId: 1, userId: 1, name: "AAA B" } as never]);
    const day1 = countOnDuty(resolved.entries.filter(e => e.date === "2026-12-01"));
    expect(day1.total).toBe(0);
    expect(resolved.entries.find(e => e.date === "2026-12-01")?.label).toMatch(/Hospital cover/);
    expect(countOnDuty(resolved.entries.filter(e => e.date === "2026-12-03")).night).toBe(1);
  });
});

describe("spelling variants", () => {
  it("treats Carolyn N as a likely match for Caroline Njeri, needing confirmation", () => {
    const m = matchStaffName("CAROLYN N", [{ staffMemberId: 1, userId: null, name: "Caroline Njeri Doe" }]);
    expect(m.status).toBe("likely");
  });
});

describe("same name in two departments", () => {
  it("prefers the person linked to the rota's department", () => {
    const dir = [
      { staffMemberId: 1, userId: null, name: "Esther Mwangi", departmentId: 7 },
      { staffMemberId: 2, userId: null, name: "Esther Wairimu Mwangi", departmentId: 3 },
    ];
    const parsed = parseRotaGrid([["NAME", "1", "2", "3", "4", "5"], ["MWANGI E", "M", "M", "O", "O", "O"]], "2026-12");
    const resolved = resolveRota(parsed, DEFAULT_SHIFT_CODES, dir, { departmentId: 7 });
    expect(resolved.rows[0].match).toMatchObject({ status: "likely" });
    expect(resolved.rows[0].match.candidates[0].staffMemberId).toBe(1);
    const noHint = resolveRota(parsed, DEFAULT_SHIFT_CODES, dir);
    expect(noHint.rows[0].match.status).toBe("ambiguous");
  });
});

describe("footnotes and leaving people off", () => {
  const header = ["", "DATE--->", "1", "2", "3", "4", "5", "6", "7"];
  const grid = [
    header,
    ["1", "JANE WANJIRU", "M", "M", "DO", "N", "N", "NO", "DO"],
    ["2", "UNKNOWN PERSON", "M", "M", "DO", "N", "N", "NO", "DO"],
    ["", "KEY:", "", "", "", "", "", "", ""],
    ["", "N -5:30PM-7:30AM", "M", "7:30AM-5:30 AM", "", "", "", "", ""],
    ["", "M; 7:30 am-4:30pm", "M", "M", "", "", "", "", ""],
    ["", "Lc.: Locum    PH: Public Holiday    Docf: Day Off Carried Forward", "M", "", "", "", "", "", ""],
  ];
  const legend = DEFAULT_SHIFT_CODES;
  const directory = [{ staffMemberId: 1, userId: 11, name: "Jane Wanjiru", departmentId: 5 }];

  it("does not treat legend and footnote lines as people", () => {
    const parsed = parseRotaGrid(grid, "2026-12");
    expect(parsed.rows.map(r => r.rawName)).toEqual(["JANE WANJIRU", "UNKNOWN PERSON"]);
  });

  it("blocks publishing for an unmatched person until they are left off, then says who was left off", () => {
    const parsed = parseRotaGrid(grid, "2026-12");
    const blocked = resolveRota(parsed, legend, directory, { departmentId: 5 });
    expect(blocked.readyToPublish).toBe(false);
    const skipped = parsed.rows.find(r => r.rawName === "UNKNOWN PERSON")!.rowNumber;
    const ok = resolveRota(parsed, legend, directory, { departmentId: 5, skippedRows: new Set([skipped]) });
    expect(ok.readyToPublish).toBe(true);
    expect(ok.counts.leftOff).toBe(1);
    expect(ok.issues.find(i => i.code === "people_left_off")?.message).toMatch(/UNKNOWN PERSON/);
    expect(ok.entries.every(e => e.rawName === "JANE WANJIRU")).toBe(true);
  });
});

describe("OPD rota (Consolata, December 2026)", () => {
  it("turns a merged 'MATERNITY LEAVE' block into the ML code across the empty days", () => {
    expect(expandLeaveBlocks(["", "", "MATERNITY LEAVE", "", "", "M", "A"])).toEqual(["", "", "ML", "ML", "ML", "M", "A"]);
    expect(expandLeaveBlocks(["M", "", "A"])).toEqual(["M", "", "A"]);
  });
  it("knows the A and A2 day shifts", () => {
    const codes = DEFAULT_SHIFT_CODES.map(c => c.code);
    expect(codes).toContain("A");
    expect(codes).toContain("A2");
  });
});
