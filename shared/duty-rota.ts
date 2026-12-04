/**
 * Duty rota import: turn the grid a unit in-charge already keeps (names down the side, dates
 * across the top, a shift code in each cell) into dated, per-person duty entries.
 *
 * Everything here is deterministic and pure so it can run in the browser for an instant preview
 * and on the server for the authoritative import, and so it can be unit tested without a database.
 * A rota says who was SCHEDULED, not who was present; callers must not present it as attendance.
 */
import Papa from "papaparse";

export type ShiftKind = "work" | "off" | "leave";
export type ShiftPeriod = "morning" | "evening" | "night";

export interface ShiftCodeDef {
  /** Upper-case code exactly as it appears in the rota cell, e.g. "M", "N", "AL". */
  code: string;
  label: string;
  kind: ShiftKind;
  /** HH:MM, facility-local. Required for work shifts. */
  startTime?: string;
  endTime?: string;
  /** 1 when the shift ends the next calendar day (night duty). */
  endDayOffset?: 0 | 1;
}

/** Starting legend. Every unit can change it; the platform saves their version. */
export const DEFAULT_SHIFT_CODES: ShiftCodeDef[] = [
  { code: "M", label: "Morning", kind: "work", startTime: "07:30", endTime: "16:30" },
  { code: "M*", label: "Morning (unit team leader)", kind: "work", startTime: "07:30", endTime: "16:30" },
  { code: "HCO", label: "Hospital cover 07:30-17:00 (off the ward)", kind: "off" },
  { code: "A", label: "Day (with break)", kind: "work", startTime: "07:30", endTime: "18:30" },
  { code: "A2", label: "Late day", kind: "work", startTime: "09:30", endTime: "18:30" },
  { code: "E", label: "Evening", kind: "work", startTime: "14:00", endTime: "21:00" },
  { code: "N", label: "Night", kind: "work", startTime: "17:30", endTime: "07:30", endDayOffset: 1 },
  { code: "D", label: "Day (long)", kind: "work", startTime: "07:00", endTime: "19:00" },
  { code: "O", label: "Off", kind: "off" },
  { code: "OFF", label: "Off", kind: "off" },
  { code: "DO", label: "Day off", kind: "off" },
  { code: "NO", label: "Night off", kind: "off" },
  { code: "PH", label: "Public holiday", kind: "off" },
  { code: "DOCF", label: "Day off carried forward", kind: "off" },
  { code: "NOCF", label: "Night off carried forward", kind: "off" },
  { code: "AL", label: "Annual leave", kind: "leave" },
  { code: "SL", label: "Sick leave", kind: "leave" },
  { code: "ML", label: "Maternity leave", kind: "leave" },
  { code: "L", label: "Long day", kind: "work", startTime: "07:30", endTime: "17:30" },
  { code: "CL", label: "Compassionate leave", kind: "leave" },
  { code: "ST", label: "Study leave", kind: "leave" },
];

export interface RotaIssue {
  severity: "error" | "warning";
  code:
    | "no_header"
    | "no_names"
    | "unknown_shift_code"
    | "duplicate_name"
    | "unmatched_name"
    | "people_left_off"
    | "ambiguous_name"
    | "column_outside_month"
    | "month_mismatch"
    | "spillover_dates"
    | "locum_row"
    | "assumed_reading"
    | "work_shift_overlap";
  message: string;
  rowNumber?: number;
  /** For unknown_shift_code: the code, so the UI can offer to add it to the legend. */
  shiftCode?: string;
}

export interface ParsedRotaRow {
  /** 1-based row number in the uploaded file. */
  rowNumber: number;
  rawName: string;
  cells: Array<{ date: string; codes: string[] }>;
}

export interface ParsedRota {
  /** YYYY-MM */
  month: string;
  dates: string[];
  rows: ParsedRotaRow[];
  issues: RotaIssue[];
  /** Dates on which a row labelled "Locum" shows cover (not tied to a named person). */
  locumDates?: string[];
}

/* ------------------------------ CSV / grid ------------------------------ */

export function parseCsvGrid(text: string): string[][] {
  const result = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: false });
  return result.data.map(row => row.map(cell => (cell ?? "").toString().trim()));
}

/* ------------------------------- dates ---------------------------------- */

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function iso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Read one header cell as a day of the target month. Accepts "1", "01", "Mon 1", "1 Mon", "1/12",
 * "01/12/2026", "2026-12-01", "1-Dec", "Dec 1". Returns an ISO date inside `month`, or
 * "outside" when it names a real date in another month, or null when it is not a date at all.
 */
export function parseDayHeader(cell: string, month: string): string | "outside" | null {
  const [year, mon] = month.split("-").map(Number);
  const text = cell.trim().toLowerCase();
  if (!text) return null;

  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    return y === year && m === mon && d >= 1 && d <= daysInMonth(month) ? iso(y, m, d) : "outside";
  }
  match = text.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (match) {
    const d = Number(match[1]);
    const m = Number(match[2]);
    const y = match[3] ? (match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3])) : year;
    return y === year && m === mon && d >= 1 && d <= daysInMonth(month) ? iso(y, m, d) : "outside";
  }
  const monthWord = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  const numbers = text.match(/\d{1,2}/g);
  if (monthWord && numbers) {
    const m = MONTH_NAMES.indexOf(monthWord[1]) + 1;
    const d = Number(numbers[0]);
    return m === mon && d >= 1 && d <= daysInMonth(month) ? iso(year, m, d) : "outside";
  }
  // A weekday plus a day number: "Mon 1", "1 Mon", "Mon\n1".
  const stripped = text.replace(/\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\b/g, " ").trim();
  match = stripped.match(/^(\d{1,2})$/);
  if (match) {
    const d = Number(match[1]);
    return d >= 1 && d <= 31 ? (d <= daysInMonth(month) ? iso(year, mon, d) : "outside") : null;
  }
  return null;
}

/* ------------------------------- parsing -------------------------------- */

const HEADER_NAME_WORDS = new Set(["name", "names", "staff", "staff name", "nurse", "nurses", "employee", "s/n", "sn", "no", "no.", "#"]);
const MAX_HEADER_SCAN_ROWS = 12;

/** Split a cell into shift codes: "M", "M/E", "N, O", "D+N". Upper-cased and trimmed. */
export function splitShiftCell(cell: string): string[] {
  return cell
    .toUpperCase()
    .replace(/\bA\s+L\b/g, "AL")
    .split(/[\s/,+&]+/)
    .map(part => part.trim())
    .filter(Boolean);
}

const LEAVE_PHRASES: Array<[RegExp, string]> = [
  [/\bmaternity\s+leave\b/i, "ML"],
  [/\bannual\s+leave\b/i, "AL"],
  [/\bsick\s+leave\b/i, "SL"],
  [/\bstudy\s+leave\b/i, "ST"],
  [/\bcompassionate\s+leave\b/i, "CL"],
];

/**
 * Hospitals often write a leave in words across a merged block ("MATERNITY LEAVE"), so only the first cell holds text.
 * Turn the words into the leave code and carry it over the empty cells that follow, until the next shift.
 */
export function expandLeaveBlocks(texts: string[]): string[] {
  const out = [...texts];
  let carry: string | null = null;
  for (let i = 0; i < out.length; i++) {
    const text = (out[i] ?? "").trim();
    const phrase = LEAVE_PHRASES.find(([re]) => re.test(text));
    if (phrase) { carry = phrase[1]; out[i] = phrase[1]; }
    else if (!text && carry) out[i] = carry;
    else if (text) carry = null;
  }
  return out;
}

const WEEKDAY_NAMES = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function weekdayIndex(cell: string): number {
  const match = cell.trim().toLowerCase().match(/^(mon|tue|wed|thu|fri|sat|sun)/);
  return match ? WEEKDAY_NAMES.indexOf(match[1]) : -1;
}

/** Monday = 0 … Sunday = 6. */
function weekdayOfDate(year: number, month: number, day: number): number {
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * Real rotas often run Monday to Sunday across a month boundary ("30, 1, 2 … 27"). When the header is bare
 * day numbers, use the weekday row underneath (MON, TUE …) to work out which month each column belongs to,
 * and fall back to "the number dropped, so the month changed". Returns null when the header is not bare numbers.
 */
function resolveBareDayHeader(grid: string[][], headerIndex: number, month: string): Map<number, string> | null {
  const header = grid[headerIndex];
  const bare = header
    .map((cell, col) => ({ col, text: cell.trim() }))
    .filter(entry => /^\d{1,2}$/.test(entry.text) && Number(entry.text) >= 1 && Number(entry.text) <= 31);
  if (bare.length < 5) return null;

  const [year, mon] = month.split("-").map(Number);
  const weekdayRow = grid[headerIndex + 1] ?? [];
  const weekdaysPresent = bare.filter(entry => weekdayIndex(weekdayRow[entry.col] ?? "") >= 0).length >= Math.min(5, bare.length);
  const candidates = [shiftMonth(year, mon, -1), { year, month: mon }, shiftMonth(year, mon, 1)];

  // Rollover fallback: the first place the day number goes down starts the next month.
  let dropAt = -1;
  for (let i = 1; i < bare.length; i++) {
    if (Number(bare[i].text) < Number(bare[i - 1].text)) { dropAt = i; break; }
  }

  const result = new Map<number, string>();
  bare.forEach((entry, i) => {
    const day = Number(entry.text);
    let chosen: { year: number; month: number } | null = null;
    if (weekdaysPresent) {
      const wanted = weekdayIndex(weekdayRow[entry.col] ?? "");
      const fits = candidates.filter(c => day <= daysInMonth(`${c.year}-${String(c.month).padStart(2, "0")}`) && weekdayOfDate(c.year, c.month, day) === wanted);
      if (fits.length === 1) chosen = fits[0];
      else if (fits.length > 1) chosen = fits.find(c => c.year === year && c.month === mon) ?? fits[0];
    }
    if (!chosen) chosen = dropAt >= 0 && i < dropAt ? candidates[0] : candidates[1];
    if (day <= daysInMonth(`${chosen.year}-${String(chosen.month).padStart(2, "0")}`)) result.set(entry.col, iso(chosen.year, chosen.month, day));
  });
  return result;
}

const NON_STAFF_ROW = /^(day|date)\b[\s\->]*$|^(ratio|totals?|grand total|key|prepared by|approved by|sign|signature|notes?)\b/i;

function isNonStaffRow(rawName: string, cells: string[]): boolean {
  const name = rawName.trim();
  if (NON_STAFF_ROW.test(name)) return true;
  // Footnotes and shift keys ("N -5:30PM-7:30AM", "M; 7:30 am-4:30pm", "Lc.: Locum  PH: Public Holiday …") are not people.
  if (/[:;]/.test(name) || /\d\s*(am|pm)\b/i.test(name) || name.length > 60) return true;
  const filled = cells.map(cell => cell.trim()).filter(Boolean);
  if (filled.length === 0) return false;
  if (filled.every(cell => weekdayIndex(cell) >= 0)) return true;
  // Headcount rows such as "M 2 2 3 …" / "N 2 2 2 …": a very short label and only numbers.
  if (name.length <= 2 && filled.every(cell => /^\d+$/.test(cell))) return true;
  return false;
}

export function parseRotaGrid(grid: string[][], month: string): ParsedRota {
  const issues: RotaIssue[] = [];
  if (!isValidMonth(month)) throw new Error("Month must look like 2026-12.");

  // 1. The header row is the row (in the first few) with the most cells that read as days.
  let headerIndex = -1;
  let bestCount = 0;
  for (let r = 0; r < Math.min(grid.length, MAX_HEADER_SCAN_ROWS); r++) {
    const count = grid[r].filter(cell => parseDayHeader(cell, month) !== null).length;
    if (count > bestCount) {
      bestCount = count;
      headerIndex = r;
    }
  }
  if (headerIndex < 0 || bestCount < 5) {
    issues.push({ severity: "error", code: "no_header", message: "Could not find a row of dates. Put the days of the month (1, 2, 3 … or full dates) in one row above the names." });
    return { month, dates: [], rows: [], issues };
  }

  const header = grid[headerIndex];
  const dayColumns: Array<{ col: number; date: string }> = [];
  const bareResolved = resolveBareDayHeader(grid, headerIndex, month);
  header.forEach((cell, col) => {
    if (bareResolved && bareResolved.has(col)) {
      const date = bareResolved.get(col)!;
      if (!dayColumns.some(c => c.date === date)) dayColumns.push({ col, date });
      return;
    }
    const parsed = parseDayHeader(cell, month);
    if (parsed === "outside") {
      issues.push({ severity: "warning", code: "column_outside_month", message: `Column "${cell}" is not a day in ${month}, so it was skipped.` });
    } else if (parsed) {
      if (!dayColumns.some(c => c.date === parsed)) dayColumns.push({ col, date: parsed });
    }
  });
  if (bareResolved && dayColumns.length > 0) {
    const perMonth = new Map<string, number>();
    for (const { date } of dayColumns) perMonth.set(date.slice(0, 7), (perMonth.get(date.slice(0, 7)) ?? 0) + 1);
    const [mainMonth] = [...perMonth.entries()].sort((a, b) => b[1] - a[1])[0];
    const sortedDates = dayColumns.map(c => c.date).sort();
    if (mainMonth !== month) {
      issues.push({ severity: "error", code: "month_mismatch", message: `This rota looks like ${monthLabel(mainMonth)} (${sortedDates[0]} to ${sortedDates[sortedDates.length - 1]}), but you chose ${monthLabel(month)}. Change the month and upload again.` });
    } else {
      const spill = sortedDates.filter(date => date.slice(0, 7) !== month);
      if (spill.length) issues.push({ severity: "warning", code: "spillover_dates", message: `The sheet also covers ${spill.length} day${spill.length === 1 ? "" : "s"} outside ${monthLabel(month)} (${spill[0]}${spill.length > 1 ? " to " + spill[spill.length - 1] : ""}). They are saved with this rota so the whole week shows correctly.` });
    }
  }
  const firstDayCol = Math.min(...dayColumns.map(c => c.col));

  // 2. The name column is the leftmost column before the days that is mostly non-numeric text.
  const body = grid.slice(headerIndex + 1);
  let nameCol = -1;
  let bestText = 0;
  for (let col = 0; col < firstDayCol; col++) {
    const textCells = body.filter(row => {
      const value = (row[col] ?? "").trim();
      return value && !/^[\d.\s]+$/.test(value) && !HEADER_NAME_WORDS.has(value.toLowerCase());
    }).length;
    if (textCells > bestText) {
      bestText = textCells;
      nameCol = col;
    }
  }
  if (nameCol < 0) {
    issues.push({ severity: "error", code: "no_names", message: "Could not find a column of staff names to the left of the dates." });
    return { month, dates: dayColumns.map(c => c.date), rows: [], issues };
  }

  const rows: ParsedRotaRow[] = [];
  const locumDates: string[] = [];
  body.forEach((row, offset) => {
    const rawName = (row[nameCol] ?? "").trim();
    if (!rawName || /^[\d.\s]+$/.test(rawName) || HEADER_NAME_WORDS.has(rawName.toLowerCase())) return;
    const dayCells = expandLeaveBlocks(dayColumns.map(({ col }) => row[col] ?? ""));
    if (/^locum\b/i.test(rawName)) {
      dayColumns.forEach(({ col, date }) => { if ((row[col] ?? "").trim()) locumDates.push(date); });
      return;
    }
    if (isNonStaffRow(rawName, dayCells)) return;
    const cells = dayColumns.map(({ date }, index) => ({ date, codes: splitShiftCell(dayCells[index] ?? "") }));
    // A line with a name but no shift anywhere is usually a sub-heading ("PAEDIATRIC WARD") or a footer.
    if (cells.every(cell => cell.codes.length === 0)) return;
    rows.push({ rowNumber: headerIndex + 2 + offset, rawName, cells });
  });
  if (rows.length === 0) {
    issues.push({ severity: "error", code: "no_names", message: "No staff rows with shifts were found under the date row." });
  }

  const seen = new Map<string, number>();
  for (const row of rows) {
    const key = normalizeName(row.rawName);
    if (seen.has(key)) {
      issues.push({ severity: "error", code: "duplicate_name", rowNumber: row.rowNumber, message: `"${row.rawName}" appears on rows ${seen.get(key)} and ${row.rowNumber}. Keep one row per person.` });
    } else {
      seen.set(key, row.rowNumber);
    }
  }

  if (locumDates.length) {
    issues.push({ severity: "warning", code: "locum_row", message: `A "Locum" row marks cover on ${locumDates.length} day${locumDates.length === 1 ? "" : "s"}. Locums are not named on the sheet, so they are not added as people. Record who covered under On duty today > Reassign > Locum.` });
  }
  return { month, dates: dayColumns.map(c => c.date).sort(), rows, issues, locumDates: [...new Set(locumDates)].sort() };
}

/* --------------------------- shift legend checks ------------------------ */

export function indexLegend(legend: ShiftCodeDef[]): Map<string, ShiftCodeDef> {
  return new Map(legend.map(def => [def.code.toUpperCase(), def]));
}

export function validateLegend(legend: ShiftCodeDef[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const def of legend) {
    const code = def.code.trim().toUpperCase();
    if (!code) problems.push("Every shift needs a code.");
    if (seen.has(code)) problems.push(`The code "${code}" is listed twice.`);
    seen.add(code);
    if (def.kind === "work") {
      if (!def.startTime || !def.endTime || !/^\d{2}:\d{2}$/.test(def.startTime) || !/^\d{2}:\d{2}$/.test(def.endTime)) {
        problems.push(`"${code}" is a working shift, so it needs start and end times.`);
      }
    }
  }
  return problems;
}

/** Morning 05:00–11:59, evening 12:00–18:59, anything else night. Used to group the on-duty board. */
export function shiftPeriodOf(startTime: string | undefined, endDayOffset = 0): ShiftPeriod {
  if (endDayOffset === 1) return "night";
  const hour = Number((startTime ?? "07:00").slice(0, 2));
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 19) return "evening";
  return "night";
}

function minutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** True when two work shifts on the same day overlap (a cell like "D/N"). */
export function shiftsOverlap(a: ShiftCodeDef, b: ShiftCodeDef): boolean {
  if (a.kind !== "work" || b.kind !== "work" || !a.startTime || !a.endTime || !b.startTime || !b.endTime) return false;
  const aStart = minutes(a.startTime);
  const aEnd = minutes(a.endTime) + (a.endDayOffset ? 1440 : 0);
  const bStart = minutes(b.startTime);
  const bEnd = minutes(b.endTime) + (b.endDayOffset ? 1440 : 0);
  return aStart < bEnd && bStart < aEnd;
}

/* ------------------------------ name matching --------------------------- */

const TITLE_TOKENS = new Set(["sn", "snr", "sr", "rn", "rm", "rcn", "kn", "nurse", "nr", "mr", "mrs", "ms", "miss", "dr", "co", "mw", "sister", "bro", "brother", "mama"]);

export function normalizeName(raw: string): string {
  return nameTokens(raw).join(" ");
}

export function nameTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ") // "(intern)", "(student)", "(locum)"
    .replace(/[^a-z\s'-]/g, " ")
    .replace(/[-']/g, "")
    .split(/\s+/)
    .filter(token => token && !TITLE_TOKENS.has(token))
    .sort();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = temp;
    }
  }
  return prev[b.length];
}

function tokenMatches(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length === 1 || b.length === 1) return a[0] === b[0]; // initial: "J" ~ "Jane"
  const shortest = Math.min(a.length, b.length);
  // One typo on a longer token; two on long ones (Caroline / Carolyn). Still only "likely", never auto-applied.
  return (shortest >= 5 && levenshtein(a, b) <= 1) || (shortest >= 7 && levenshtein(a, b) <= 2);
}

export interface DirectoryPerson {
  /** institutionalStaffMembers.id */
  staffMemberId: number;
  userId: number | null;
  name: string;
  /** facility_departments.id the person is linked to, when known. */
  departmentId?: number | null;
}

export type NameMatchStatus = "exact" | "alias" | "likely" | "ambiguous" | "none";

export interface NameMatch {
  status: NameMatchStatus;
  /** Best candidates, strongest first. For exact/alias this is the single person. */
  candidates: DirectoryPerson[];
}

/** `aliases` maps normalizeName(rawName) → staffMemberId, remembered from earlier confirmations. */
export function matchStaffName(rawName: string, directory: DirectoryPerson[], aliases: Map<string, number> = new Map()): NameMatch {
  const raw = nameTokens(rawName);
  if (raw.length === 0) return { status: "none", candidates: [] };

  const aliasId = aliases.get(raw.join(" "));
  if (aliasId != null) {
    const person = directory.find(p => p.staffMemberId === aliasId);
    if (person) return { status: "alias", candidates: [person] };
  }

  const exact = directory.filter(person => {
    const tokens = nameTokens(person.name);
    return tokens.length === raw.length && tokens.every((token, i) => token === raw[i]);
  });
  if (exact.length === 1) return { status: "exact", candidates: exact };
  if (exact.length > 1) return { status: "ambiguous", candidates: exact };

  const scored = directory
    .map(person => {
      const tokens = nameTokens(person.name);
      const available = [...tokens];
      let hits = 0;
      for (const token of raw) {
        const index = available.findIndex(candidate => tokenMatches(token, candidate));
        if (index >= 0) {
          hits++;
          available.splice(index, 1);
        }
      }
      return { person, hits, complete: hits === raw.length };
    })
    // A single shared first name is not a match; at least two tokens, or the whole of a one-word entry.
    .filter(entry => entry.complete && (entry.hits >= 2 || raw.length === 1))
    .sort((a, b) => b.hits - a.hits);
  if (scored.length === 0) return { status: "none", candidates: [] };
  const top = scored.filter(entry => entry.hits === scored[0].hits).map(entry => entry.person);
  return { status: top.length === 1 && scored.length === 1 ? "likely" : "ambiguous", candidates: scored.slice(0, 5).map(entry => entry.person) };
}

/* ------------------------------- resolution ----------------------------- */

export interface RotaRowResolution {
  rowNumber: number;
  rawName: string;
  match: NameMatch;
}

export interface ResolvedRotaEntry {
  rowNumber: number;
  rawName: string;
  staffMemberId: number | null;
  userId: number | null;
  date: string;
  code: string;
  kind: ShiftKind;
  label: string;
  startTime: string | null;
  endTime: string | null;
  endDayOffset: 0 | 1;
  period: ShiftPeriod | null;
}

export interface ResolvedRota {
  month: string;
  dates: string[];
  rows: RotaRowResolution[];
  /** Entries for rows whose name is matched (exact or alias) or confirmed through `confirmations`. */
  entries: ResolvedRotaEntry[];
  issues: RotaIssue[];
  /** True when nothing blocks publishing: no errors, no unmatched names, no unknown codes. */
  readyToPublish: boolean;
  counts: { people: number; matched: number; needsConfirmation: number; leftOff?: number; workShifts: number };
}

/**
 * Combine a parsed grid with the shift legend and the staff directory.
 * `confirmations` maps rowNumber → staffMemberId chosen by the person importing.
 * Names that only match "likely" or "ambiguous" are NOT used until confirmed.
 */
export function resolveRota(
  parsed: ParsedRota,
  legend: ShiftCodeDef[],
  directory: DirectoryPerson[],
  options: { aliases?: Map<string, number>; confirmations?: Map<number, number>; departmentId?: number; skippedRows?: Set<number> } = {},
): ResolvedRota {
  const legendIndex = indexLegend(legend);
  const issues: RotaIssue[] = [...parsed.issues];
  const rows: RotaRowResolution[] = [];
  const entries: ResolvedRotaEntry[] = [];
  const unknownCodes = new Map<string, { count: number; row: number }>();
  const assumed = new Map<string, number>();
  let matched = 0;
  let needsConfirmation = 0;
  const leftOff: string[] = [];

  for (const row of parsed.rows) {
    let match = matchStaffName(row.rawName, directory, options.aliases);
    // Two people share a name: the one linked to this rota's department is almost certainly the one meant.
    if (match.status === "ambiguous" && options.departmentId != null) {
      const inDepartment = match.candidates.filter(c => c.departmentId === options.departmentId);
      if (inDepartment.length === 1) match = { status: "likely", candidates: inDepartment };
    }
    rows.push({ rowNumber: row.rowNumber, rawName: row.rawName, match });

    let person: DirectoryPerson | null = null;
    const confirmedId = options.confirmations?.get(row.rowNumber);
    if (confirmedId != null) person = directory.find(p => p.staffMemberId === confirmedId) ?? null;
    if (!person && (match.status === "exact" || match.status === "alias")) person = match.candidates[0];

    if (!person && options.skippedRows?.has(row.rowNumber)) {
      // The administrator chose to leave this person off for now: not an error, but never silent.
      leftOff.push(row.rawName);
    } else if (person) {
      matched++;
    } else {
      needsConfirmation++;
      issues.push({
        severity: "error",
        code: match.status === "ambiguous" ? "ambiguous_name" : "unmatched_name",
        rowNumber: row.rowNumber,
        message:
          match.status === "none"
            ? `"${row.rawName}" is not on your staff list. Add them to the institution first, or pick who this is.`
            : `Confirm who "${row.rawName}" is.`,
      });
    }

    for (const cell of row.cells) {
      const defs: ShiftCodeDef[] = [];
      for (const rawCode of cell.codes) {
        let code = rawCode;
        if (/^\d{1,3}$/.test(rawCode) && legendIndex.has("AL")) {
          code = "AL";
          assumed.set("numbers", (assumed.get("numbers") ?? 0) + 1);
        } else if (rawCode.endsWith("*") && !legendIndex.has(rawCode) && legendIndex.has(rawCode.slice(0, -1))) {
          code = rawCode.slice(0, -1);
          assumed.set(rawCode, (assumed.get(rawCode) ?? 0) + 1);
        }
        const def = legendIndex.get(code);
        if (!def) {
          const current = unknownCodes.get(code);
          unknownCodes.set(code, { count: (current?.count ?? 0) + 1, row: current?.row ?? row.rowNumber });
          continue;
        }
        defs.push(def);
        if (person) {
          entries.push({
            rowNumber: row.rowNumber,
            rawName: row.rawName,
            staffMemberId: person.staffMemberId,
            userId: person.userId,
            date: cell.date,
            code: def.code.toUpperCase(),
            kind: def.kind,
            label: def.label,
            startTime: def.kind === "work" ? def.startTime ?? null : null,
            endTime: def.kind === "work" ? def.endTime ?? null : null,
            endDayOffset: def.kind === "work" ? def.endDayOffset ?? 0 : 0,
            period: def.kind === "work" ? shiftPeriodOf(def.startTime, def.endDayOffset ?? 0) : null,
          });
        }
      }
      for (let i = 0; i < defs.length; i++) {
        for (let j = i + 1; j < defs.length; j++) {
          if (shiftsOverlap(defs[i], defs[j])) {
            issues.push({ severity: "warning", code: "work_shift_overlap", rowNumber: row.rowNumber, message: `${row.rawName} has overlapping shifts (${defs[i].code} and ${defs[j].code}) on ${cell.date}.` });
          }
        }
      }
    }
  }

  for (const [what, count] of assumed) {
    issues.push({
      severity: "warning",
      code: "assumed_reading",
      message: what === "numbers"
        ? `${count} cell${count === 1 ? "" : "s"} contain only a number (1, 2, 3 …). They were read as annual-leave days. If that is not what they mean, change the cells or the shift list.`
        : `"${what}" was read as "${what.slice(0, -1)}" (the * is ignored, ${count} time${count === 1 ? "" : "s"}). If the * means something that changes the shift, add "${what}" to your shift list.`,
    });
  }
  for (const [code, info] of unknownCodes) {
    issues.push({ severity: "error", code: "unknown_shift_code", shiftCode: code, rowNumber: info.row, message: `"${code}" is not in your shift list (used ${info.count} time${info.count === 1 ? "" : "s"}). Add what it means.` });
  }

  if (leftOff.length) {
    issues.push({ severity: "warning", code: "people_left_off", message: `${leftOff.length} ${leftOff.length === 1 ? "person was" : "people were"} left off this rota: ${leftOff.slice(0, 8).join(", ")}${leftOff.length > 8 ? " …" : ""}. They will not appear on duty or get shift notices until you add them to the institution (or confirm who they are) and upload again.` });
  }
  const blocking = issues.some(issue => issue.severity === "error");
  return {
    month: parsed.month,
    dates: parsed.dates,
    rows,
    entries,
    issues,
    readyToPublish: !blocking && entries.length > 0,
    counts: { people: parsed.rows.length, matched, needsConfirmation, leftOff: leftOff.length, workShifts: entries.filter(e => e.kind === "work").length },
  };
}

/* ------------------------------ on-duty views --------------------------- */

export interface DutyEntryLike {
  staffMemberId: number | null;
  kind: ShiftKind;
  period: ShiftPeriod | null;
}

export interface OnDutyCount {
  morning: number;
  evening: number;
  night: number;
  /** Distinct people on a work shift at any time that day. */
  total: number;
  onLeave: number;
}

export function countOnDuty(entries: DutyEntryLike[]): OnDutyCount {
  const result: OnDutyCount = { morning: 0, evening: 0, night: 0, total: 0, onLeave: 0 };
  const working = new Set<number>();
  const leave = new Set<number>();
  for (const entry of entries) {
    if (entry.staffMemberId == null) continue;
    if (entry.kind === "work" && entry.period) {
      result[entry.period]++;
      working.add(entry.staffMemberId);
    } else if (entry.kind === "leave") {
      leave.add(entry.staffMemberId);
    }
  }
  // A person on leave who is covering a shift as a locum is working, not away.
  for (const id of working) leave.delete(id);
  result.total = working.size;
  result.onLeave = leave.size;
  return result;
}

export function nextDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** Today's date in Africa/Nairobi, the facility-local calendar for every Kenyan institution. */
export function nairobiToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export type LifeSupportRequirement = "acls" | "bls" | "none";

/** Sensible starting requirement from the department name; an administrator can override it per department. */
export function defaultLifeSupportRequirement(departmentName: string): LifeSupportRequirement {
  const name = departmentName.toLowerCase();
  if (/(icu|hdu|picu|nicu|critical|emergency|casualty|a&e|\bed\b|resus|theatre|theater|labour|labor|maternity|delivery|newborn|neonat)/.test(name)) return "acls";
  if (/(admin|clinic|outpatient|\bopd\b|pharmac|laborator|\blab\b|records|finance|reception|store)/.test(name)) return "none";
  return "bls";
}

export function parseLifeSupportRequirement(value: string | null | undefined, departmentName: string): LifeSupportRequirement {
  return value === "acls" || value === "bls" || value === "none" ? value : defaultLifeSupportRequirement(departmentName);
}

export interface ShiftCoverageInput {
  period: ShiftPeriod;
  /** Course codes ("BLS", "ACLS", ...) held by each person scheduled on that shift. */
  people: string[][];
}

/** Plain-language life-support gaps against the department's requirement. A shift with nobody scheduled is a rota gap, not reported here. */
export function lifeSupportGapsFor(shifts: ShiftCoverageInput[], requirement: LifeSupportRequirement = "acls"): string[] {
  if (requirement === "none") return [];
  const gaps: string[] = [];
  for (const shift of shifts) {
    if (shift.people.length === 0) continue;
    const has = (code: string) => shift.people.filter(courses => courses.includes(code)).length;
    if (requirement === "acls" && has("ACLS") === 0) {
      gaps.push(has("BLS") === 0 ? `No BLS- or ACLS-current staff on the ${shift.period} shift` : `No ACLS-current nurse on the ${shift.period} shift`);
    } else if (requirement === "bls" && has("ACLS") + has("BLS") === 0) {
      gaps.push(`No BLS-current staff on the ${shift.period} shift`);
    }
  }
  return gaps;
}

export interface DayEntryLike {
  id: number;
  kind: ShiftKind;
  startTime: string | null;
  endTime: string | null;
  endDayOffset: number;
}

/**
 * May this working entry be handed to someone else? The person taking it must not already be working an
 * overlapping shift. Someone on leave or on a day off can take it as a locum (flagged), and their leave is kept.
 */
export function checkReassignment(source: DayEntryLike, targetThatDay: DayEntryLike[]): { ok: true; dropEntryIds: number[]; locum: boolean } | { ok: false; message: string } {
  if (source.kind !== "work") return { ok: false, message: "Only a working shift can be handed to someone else." };
  const asDef = (e: DayEntryLike): ShiftCodeDef => ({ code: String(e.id), label: "", kind: e.kind, startTime: e.startTime ?? undefined, endTime: e.endTime ?? undefined, endDayOffset: e.endDayOffset ? 1 : 0 });
  if (targetThatDay.some(e => e.kind === "work" && shiftsOverlap(asDef(source), asDef(e)))) return { ok: false, message: "That person is already working an overlapping shift that day." };
  // Someone on leave or on a planned day off may still take the shift as a locum. Their leave stays on record.
  return { ok: true, dropEntryIds: targetThatDay.filter(e => e.kind === "off").map(e => e.id), locum: targetThatDay.some(e => e.kind === "leave" || e.kind === "off") };
}
