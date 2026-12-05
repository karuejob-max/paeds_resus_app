/**
 * Fair rotation of unit team leaders (UTL), the dated ERT leader (ERTL) and the ERT member roles.
 * Pure and deterministic. It only PROPOSES: the ERCo approves and each provider accepts.
 *
 * It follows the IERS model already in the platform:
 *  - A POLE is a group of departments. The ERT of a shift is every department's UTL in that pole.
 *  - Each week one department of the pole is the LEADING department (the platform already rotates this
 *    automatically, department by department). That department's UTL for the day is the ERTL / scene
 *    commander, so a nurse becomes ERTL when her department's week comes round and she is its UTL.
 *  - Licence first: every nurse with a licence on file (verified, awaiting review or expired) gets a turn, whatever BLS/ACLS proof she holds
 *    (that is recorded for measurement only). A nurse with no licence on file waits until she adds one.
 *  - UTL: inside each department the turn goes to the nurse with the fewest turns so far; the in-charge
 *    (department head or deputy, else first on the rota) leads only when nobody else eligible is on that shift. Being ERTL counts as three turns.
 *  - Only departments that run a night shift lead the ERT in turn (the caller decides that in leadingDepartmentOfWeek).
 *  - If the leading department has nobody eligible that day, the ERT member who has led least stands in.
 *  - Everyone else gets an ERT role by rotation: the role they have PERFORMED fewest times (declared after
 *    a code), then held longest ago, until every role has been done, then the cycle restarts.
 */
import { suggestUtlPlan, type UtlCandidate } from "./duty-rota-utl";

export interface ErtRole {
  key: string;
  label: string;
  /** Kept for the role list shape; life support proof never steers who gets a role. */
  prefersAcls: boolean;
}

/** The live shift-team roles the platform already uses (see iers-shift-team), plus the team leader (ERTL). */
export const ERT_ROLES: readonly ErtRole[] = [
  { key: "team_leader", label: "Team leader (ERTL)", prefersAcls: false },
  { key: "airway_lead", label: "Airway", prefersAcls: false },
  { key: "breathing_lead", label: "Breathing and ventilation", prefersAcls: false },
  { key: "circulation_lead", label: "Circulation and compressions", prefersAcls: false },
  { key: "medications_lead", label: "IV/IO access and medicines", prefersAcls: false },
  { key: "documentation_lead", label: "Documentation", prefersAcls: false },
  { key: "resus_recorder", label: "Resus recorder (timer, ResusGPS)", prefersAcls: false },
  { key: "safety_observer", label: "Safety observer", prefersAcls: false },
  { key: "runner", label: "Runner (equipment, supplies)", prefersAcls: false },
];
const MEMBER_ROLES = ERT_ROLES.filter(r => r.key !== "team_leader");

export interface RoleScheduleEntry {
  date: string; // YYYY-MM-DD
  departmentId: number;
  candidate: UtlCandidate;
}

export interface PoleInput {
  id: number;
  name: string;
  departments: Array<{ id: number; name: string }>;
  /** Which department leads (provides the ERTL) in the week starting on this Monday; null if none. */
  leadingDepartmentOfWeek: (weekStart: string) => number | null;
}

export interface RolePlanInput {
  poles: PoleInput[];
  /** Everyone the published rota schedules on the requested shift period, per date and department (registered nurses). Dates before `from` count as history. */
  entries: RoleScheduleEntry[];
  /** UTLs already assigned (accepted or pending) per date and department: kept, never overwritten. */
  assignedUtl?: Array<{ date: string; departmentId: number; userId: number }>;
  /** Roles each nurse has actually PERFORMED in a code (declared afterwards). Counted ahead of the plan's own assignments. */
  performedRoles?: Array<{ userId: number; roleKey: string; count: number }>;
  /** First and last date to show (inclusive). */
  from: string;
  to: string;
}

export interface RoleAssignment {
  person: UtlCandidate;
  roleKey: string;
  roleLabel: string;
  note: string | null;
}

export interface ErtDay {
  date: string;
  leadingDepartmentId: number | null;
  leadingDepartmentName: string | null;
  utls: Array<{ departmentId: number; departmentName: string; person: UtlCandidate; assigned: boolean }>;
  /** Departments with nobody eligible that day (a visible gap). */
  utlGaps: Array<{ departmentId: number; departmentName: string; reason: "nobody_scheduled" | "nobody_credentialed" }>;
  team: RoleAssignment[];
  /** Roles nobody was available to fill because the team is small. */
  unfilledRoles: string[];
  leaderNote: string | null;
}

export interface PersonTally {
  userId: number;
  name: string;
  utlDays: number;
  ertlDays: number;
  roleCounts: Record<string, number>;
  eligible: boolean;
}

export interface PolePlan {
  poleId: number;
  poleName: string;
  weeks: Array<{ weekStart: string; leadingDepartmentId: number | null; leadingDepartmentName: string | null }>;
  days: ErtDay[];
  tallies: PersonTally[];
  /** Nurses who work this shift but whose nursing licence is not verified yet, so they wait for proof first. */
  notEligible: Array<{ userId: number; name: string }>;
  /** Eligible nurses who have had no UTL or ERTL turn in the period planned. */
  noTurnYet: Array<{ userId: number; name: string }>;
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekStartOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return addDays(date, -dow);
}

/** Being ERTL counts as this many UTL turns when picking the next UTL in the leading department. */
const ERTL_WEIGHT = 3;

export function planRoles(input: RolePlanInput): PolePlan[] {
  return input.poles.map(pole => planPole(pole, input));
}

function planPole(pole: PoleInput, input: RolePlanInput): PolePlan {
  const deptIds = new Set(pole.departments.map(d => d.id));
  const deptName = new Map(pole.departments.map(d => [d.id, d.name]));
  const entries = input.entries.filter(e => deptIds.has(e.departmentId) && e.date <= input.to);
  const people = new Map<number, UtlCandidate>();
  for (const e of entries) if (!people.has(e.candidate.userId)) people.set(e.candidate.userId, e.candidate);
  const tallies = new Map<number, PersonTally>();
  const tally = (c: UtlCandidate): PersonTally => {
    let t = tallies.get(c.userId);
    if (!t) { t = { userId: c.userId, name: c.name, utlDays: 0, ertlDays: 0, roleCounts: {}, eligible: c.licenceVerified !== false }; tallies.set(c.userId, t); }
    return t;
  };
  for (const c of people.values()) tally(c);

  const planDays = [...new Set(entries.map(e => e.date))].sort();
  const weekStarts = [...new Set(planDays.map(weekStartOf))].sort();
  const leadOfWeek = new Map(weekStarts.map(ws => [ws, pole.leadingDepartmentOfWeek(ws)] as const));

  // ---- UTL per department, week by week so that being ERTL weighs more in later picks ----
  const utlByDateDept = new Map<string, { person: UtlCandidate; assigned: boolean }>();
  const gapsByDate = new Map<string, ErtDay["utlGaps"]>();
  const ertlDaysBy = new Map<number, number>(); // userId -> ERTL days so far
  for (const dept of pole.departments) {
    const deptEntries = entries.filter(e => e.departmentId === dept.id);
    const assigned = new Map((input.assignedUtl ?? []).filter(a => a.departmentId === dept.id).map(a => [a.date, a.userId]));
    const load = new Map<number, number>();
    for (const ws of weekStarts) {
      const weekDates = planDays.filter(d => weekStartOf(d) === ws);
      const leading = leadOfWeek.get(ws) === dept.id;
      const suggestions = suggestUtlPlan(
        weekDates.map(date => ({ date, scheduled: deptEntries.filter(e => e.date === date).map(e => e.candidate), alreadyAssignedUserId: assigned.get(date) ?? null })),
        load,
      );
      for (const sug of suggestions) {
        let person: UtlCandidate | null = null;
        let wasAssigned = false;
        const assignedId = assigned.get(sug.date);
        if (sug.reason === "already_assigned" && assignedId != null) { person = people.get(assignedId) ?? null; wasAssigned = true; }
        else if (sug.pick) person = sug.pick;
        if (person) {
          utlByDateDept.set(`${sug.date}|${dept.id}`, { person, assigned: wasAssigned });
          tally(person).utlDays += 1;
          load.set(person.userId, (load.get(person.userId) ?? 0) + 1 + (leading ? ERTL_WEIGHT - 1 : 0));
          if (leading) { tally(person).ertlDays += 1; ertlDaysBy.set(person.userId, (ertlDaysBy.get(person.userId) ?? 0) + 1); }
        } else if (sug.reason === "nobody_scheduled" || sug.reason === "nobody_credentialed") {
          const list = gapsByDate.get(sug.date) ?? [];
          list.push({ departmentId: dept.id, departmentName: dept.name, reason: sug.reason });
          gapsByDate.set(sug.date, list);
        }
      }
    }
  }

  // ---- ERT of each day and its roles, rotated ----
  type Hist = { count: number; last: number };
  const hist = new Map<string, Hist>(); // `${userId}|${roleKey}`
  for (const p of input.performedRoles ?? []) hist.set(`${p.userId}|${p.roleKey}`, { count: p.count, last: -1 });
  const get = (u: number, r: string): Hist => hist.get(`${u}|${r}`) ?? { count: 0, last: -1 };
  const days: ErtDay[] = [];
  planDays.forEach((date, dayIndex) => {
    const utls = pole.departments
      .map(d => ({ d, v: utlByDateDept.get(`${date}|${d.id}`) }))
      .filter((x): x is { d: { id: number; name: string }; v: { person: UtlCandidate; assigned: boolean } } => !!x.v)
      .map(x => ({ departmentId: x.d.id, departmentName: x.d.name, person: x.v.person, assigned: x.v.assigned }));
    const leadingId = leadOfWeek.get(weekStartOf(date)) ?? null;
    const members = new Map<number, UtlCandidate>();
    for (const u of utls) members.set(u.person.userId, u.person);

    const team: RoleAssignment[] = [];
    let leaderNote: string | null = null;
    let leader: UtlCandidate | null = leadingId != null ? utlByDateDept.get(`${date}|${leadingId}`)?.person ?? null : null;
    if (!leader && members.size > 0) {
      const pool = [...members.values()];
      leader = [...pool].sort((a, b) => get(a.userId, "team_leader").count - get(b.userId, "team_leader").count || get(a.userId, "team_leader").last - get(b.userId, "team_leader").last || a.name.localeCompare(b.name))[0];
      leaderNote = leadingId != null
        ? `${deptName.get(leadingId)} leads this week but has no eligible UTL today; the ERT member who has led least stands in.`
        : "No leading department this week; the ERT member who has led least leads.";
    }
    const unfilled: string[] = [];
    if (leader) {
      const h = get(leader.userId, "team_leader");
      hist.set(`${leader.userId}|team_leader`, { count: h.count + 1, last: dayIndex });
      tally(leader).roleCounts.team_leader = (tally(leader).roleCounts.team_leader ?? 0) + 1;
      team.push({ person: leader, roleKey: "team_leader", roleLabel: "Team leader (ERTL)", note: null });
      const remaining = [...members.values()].filter(c => c.userId !== leader!.userId);
      const left = [...remaining];
      for (const role of MEMBER_ROLES.slice(0, remaining.length)) {
        if (!left.length) break;
        const pick = [...left].sort((a, b) => get(a.userId, role.key).count - get(b.userId, role.key).count || get(a.userId, role.key).last - get(b.userId, role.key).last || a.name.localeCompare(b.name))[0];
        left.splice(left.findIndex(c => c.userId === pick.userId), 1);
        const hh = get(pick.userId, role.key);
        hist.set(`${pick.userId}|${role.key}`, { count: hh.count + 1, last: dayIndex });
        tally(pick).roleCounts[role.key] = (tally(pick).roleCounts[role.key] ?? 0) + 1;
        team.push({ person: pick, roleKey: role.key, roleLabel: role.label, note: null });
      }
      for (const extra of left) team.push({ person: extra, roleKey: "support", roleLabel: "Support (runner, equipment)", note: null });
      for (const role of MEMBER_ROLES.slice(remaining.length)) unfilled.push(role.label);
    }
    days.push({ date, leadingDepartmentId: leadingId, leadingDepartmentName: leadingId != null ? deptName.get(leadingId) ?? null : null, utls, utlGaps: gapsByDate.get(date) ?? [], team, unfilledRoles: unfilled, leaderNote });
  });

  const weeks = weekStarts
    .filter(ws => addDays(ws, 6) >= input.from && ws <= input.to)
    .map(ws => ({ weekStart: ws, leadingDepartmentId: leadOfWeek.get(ws) ?? null, leadingDepartmentName: leadOfWeek.get(ws) != null ? deptName.get(leadOfWeek.get(ws)!) ?? null : null }));
  return {
    poleId: pole.id,
    poleName: pole.name,
    weeks,
    days: days.filter(d => d.date >= input.from && d.date <= input.to),
    tallies: [...tallies.values()].sort((a, b) => a.name.localeCompare(b.name)),
    notEligible: [...tallies.values()].filter(t => !t.eligible).map(t => ({ userId: t.userId, name: t.name })),
    noTurnYet: [...tallies.values()].filter(t => t.eligible && t.utlDays === 0).map(t => ({ userId: t.userId, name: t.name })),
  };
}


/**
 * Give each member a role by rotation: for each role in turn, the member who has PERFORMED it fewest times,
 * then been ASSIGNED it fewest times, then by name. Members beyond the number of roles get none.
 * Keys of the maps are `${userId}|${roleKey}`.
 */
export function suggestMemberRoles(
  members: Array<{ userId: number; name: string }>,
  roleKeys: string[],
  performed: Map<string, number>,
  assigned: Map<string, number>,
): Array<{ userId: number; roleKey: string }> {
  const left = [...members];
  const out: Array<{ userId: number; roleKey: string }> = [];
  for (const roleKey of roleKeys) {
    if (!left.length) break;
    const pick = [...left].sort((a, b) =>
      (performed.get(`${a.userId}|${roleKey}`) ?? 0) - (performed.get(`${b.userId}|${roleKey}`) ?? 0)
      || (assigned.get(`${a.userId}|${roleKey}`) ?? 0) - (assigned.get(`${b.userId}|${roleKey}`) ?? 0)
      || a.name.localeCompare(b.name))[0];
    left.splice(left.indexOf(pick), 1);
    out.push({ userId: pick.userId, roleKey });
  }
  return out;
}
