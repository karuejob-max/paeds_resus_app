/**
 * Plain-language readiness briefs: one for the individual nurse, one for an institution (or a department of it).
 * Pure and deterministic: it only turns facts the platform already holds into "where you stand, what is going
 * well, what to do next". Where a fact is missing it says so instead of guessing.
 */
export type BriefStatus = "good" | "attention" | "urgent" | "unknown";

export interface BriefArea { key: string; title: string; status: BriefStatus; headline: string; detail?: string }
export interface BriefAction {
  id: string;
  /** 1 = do first. */
  priority: 1 | 2 | 3;
  title: string;
  why: string;
  /** Who has to act, in words the reader understands. */
  owner: string;
  href: string;
  count?: number;
}
export type BriefFocus = "all" | "emergency" | "learning";

/** What each kind of role sees. Heads and administrators see everything in their scope. */
const FOCUS_AREAS: Record<BriefFocus, string[] | null> = {
  all: null,
  emergency: ["licences", "rotas", "utl", "cart", "skills", "training", "outcomes", "data"],
  learning: ["licences", "training", "cpd", "data"],
};
const FOCUS_ACTIONS_OUT: Record<BriefFocus, RegExp | null> = {
  all: null,
  emergency: /^cpd$/,
  learning: /^(rotas|rotas-partial|utl-|cart-|skills-|unmatched|debrief)/,
};
const FOCUS_CORE: Record<BriefFocus, string[]> = { all: ["licences", "rotas"], emergency: ["licences", "rotas"], learning: ["licences"] };

export interface Brief {
  overall: BriefStatus;
  headline: string;
  areas: BriefArea[];
  good: string[];
  actions: BriefAction[];
  /** How each number was counted, so nobody has to guess what a figure means. */
  definitions: string[];
  /** Change since an earlier snapshot, in words (institution briefs). */
  changes?: string[];
  /** When the facts were read. */
  asOf?: string;
  /** Which view this is: everything, emergency readiness (ERCos), or learning (CPD coordinators). */
  focus?: BriefFocus;
}

/** "Ready" is only claimed when the core areas are actually known; missing data never reads as good news. */
const overallOf = (areas: BriefArea[], core: string[]): BriefStatus => {
  const w = worst(areas);
  if (w === "good" && core.some(k => (areas.find(a => a.key === k)?.status ?? "unknown") === "unknown")) return "unknown";
  return w;
};
const worst = (areas: BriefArea[]): BriefStatus => {
  const known = areas.filter(a => a.status !== "unknown");
  if (known.some(a => a.status === "urgent")) return "urgent";
  if (known.some(a => a.status === "attention")) return "attention";
  return known.length ? "good" : "unknown";
};
const sortActions = (a: BriefAction[]) => [...a].sort((x, y) => x.priority - y.priority || (y.count ?? 0) - (x.count ?? 0) || x.title.localeCompare(y.title));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

// ---------------------------------------------------------------- individual

export type LicenceState = "verified" | "pending" | "rejected" | "expired" | "none";

export interface MyBriefFacts {
  isNurse: boolean;
  licence: LicenceState;
  /** AHA eCard or Paeds Resus Provider certificate on file (any kind). */
  lifeSupportProof: boolean;
  /** Shifts on the published rota in the next 14 days. */
  upcomingShifts: number;
  /** Dated UTL/ERT roles waiting for you to accept or decline. */
  rolesToAccept: number;
  /** Learning: life support courses held and CPD sessions attended in the last 12 months. */
  courses: string[];
  cpdSessions12m: number;
  /** Skills you declined a role for and agreed to practise. */
  skillFollowups: Array<{ roleLabel: string; dueOn: string; overdue: boolean }>;
  rolesPerformed: number;
  rolesTotal: number;
}

export function buildMyBrief(f: MyBriefFacts): Brief {
  const areas: BriefArea[] = [];
  const actions: BriefAction[] = [];
  const good: string[] = [];

  // Licence first: it is what lets a nurse take part, and legally life support is within every RN's scope.
  if (f.isNurse) {
    if (f.licence === "verified") { areas.push({ key: "licence", title: "Nursing licence", status: "good", headline: "Verified" }); good.push("Your nursing licence is verified, so you can take your turn as Unit Team Leader and join the emergency team."); }
    else if (f.licence === "pending") { areas.push({ key: "licence", title: "Nursing licence", status: "attention", headline: "Being checked", detail: "We will tell you when it is verified." }); }
    else {
      const rejected = f.licence === "rejected" || f.licence === "expired";
      areas.push({ key: "licence", title: "Nursing licence", status: "urgent", headline: f.licence === "none" ? "Not added yet" : f.licence === "expired" ? "Expired" : "Not accepted" });
      actions.push({ id: "licence", priority: 1, title: rejected ? "Update your nursing licence" : "Add your nursing licence", why: "Every licensed nurse can lead and respond in an emergency. Your licence is the first thing we need before you can take a turn.", owner: "You", href: "/provider-profile" });
    }
  }

  // Life support proof is for measurement only: it never blocks a turn.
  if (f.lifeSupportProof) { areas.push({ key: "proof", title: "BLS/ACLS proof", status: "good", headline: "On file" }); good.push("Your BLS/ACLS proof is on file, which keeps your institution's training numbers accurate."); }
  else {
    areas.push({ key: "proof", title: "BLS/ACLS proof", status: "unknown", headline: "Not added", detail: "Optional. It does not change your turn." });
    if (f.isNurse && f.licence === "verified") actions.push({ id: "proof", priority: 3, title: "Add your BLS or ACLS proof (optional)", why: "An AHA eCard or a Paeds Resus Provider certificate helps us see how training changes outcomes. It does not affect your turns.", owner: "You", href: "/provider-profile" });
  }

  // Learning
  areas.push({ key: "learning", title: "Learning and CPD", status: f.courses.length || f.cpdSessions12m ? "good" : "unknown", headline: [f.courses.length ? `Certificates: ${f.courses.join(", ")}` : "No life support certificate yet", `${plural(f.cpdSessions12m, "CPD session")} attended in the last 12 months`].join(" · ") });
  actions.push({ id: "portfolio", priority: 3, title: "Download your professional report", why: "A signed, verifiable record of your learning, certificates and CPD that you can share with your employer or regulator.", owner: "You", href: "/my-progress?section=progress" });

  // Duty and roles
  if (f.rolesToAccept > 0) {
    areas.push({ key: "duty", title: "Your emergency team duties", status: "attention", headline: `${plural(f.rolesToAccept, "role")} waiting for your answer` });
    actions.push({ id: "accept-roles", priority: 1, title: `Accept or decline ${plural(f.rolesToAccept, "role")}`, why: "Your team plans around your answer. If you decline, choose a reason so we can support you.", owner: "You", href: "/my-shift?tab=team", count: f.rolesToAccept });
  } else {
    areas.push({ key: "duty", title: "Your emergency team duties", status: f.upcomingShifts > 0 ? "good" : "unknown", headline: f.upcomingShifts > 0 ? `${plural(f.upcomingShifts, "shift")} in the next 14 days` : "No shifts on a published rota in the next 14 days" });
  }

  // Skills
  const overdue = f.skillFollowups.filter(s => s.overdue);
  if (f.skillFollowups.length) {
    areas.push({ key: "skills", title: "Skills to practise", status: overdue.length ? "urgent" : "attention", headline: f.skillFollowups.map(s => s.roleLabel).join(", ") });
    for (const s of f.skillFollowups) actions.push({ id: `skill-${s.roleLabel}`, priority: s.overdue ? 1 : 2, title: `Practise: ${s.roleLabel}`, why: s.overdue ? `This was due on ${s.dueOn}. Practise it, then you will be offered the role again.` : `Aim to practise this by ${s.dueOn}. You will be offered the role again.`, owner: "You", href: "/learn" });
  } else if (f.rolesTotal > 0) {
    areas.push({ key: "skills", title: "Emergency roles", status: f.rolesPerformed > 0 ? "good" : "unknown", headline: f.rolesPerformed > 0 ? `${f.rolesPerformed} of ${f.rolesTotal} roles performed` : "No role performed in a code yet" });
    if (f.rolesPerformed > 0) good.push(`You have performed ${f.rolesPerformed} of ${f.rolesTotal} emergency team roles. Each new role builds your skills.`);
  }

  const overall = overallOf(areas, ["licence"]);
  const first = sortActions(actions)[0];
  const headline = overall === "good" ? "You are on track. Nothing needs your attention right now."
    : first ? `Next step: ${first.title.charAt(0).toLowerCase()}${first.title.slice(1)}.` : "Your readiness picture will fill in as you use the platform.";
  return { overall, headline, areas, good, actions: sortActions(actions), definitions: MY_DEFINITIONS };
}

const MY_DEFINITIONS = [
  "Nursing licence: a licence a reviewer has verified on the platform and that has not expired.",
  "BLS/ACLS proof: a current Paeds Resus Provider certificate or a verified AHA eCard. It is for measurement and never decides your turn.",
  "Shifts: days in the next 14 where you are on a published duty rota.",
  "CPD sessions: sessions in the last 12 months where your attendance was verified.",
];
const INSTITUTION_DEFINITIONS = [
  "Nurses: active staff recorded as registered nurses and linked to the department. Other cadres are not counted here.",
  "Licence verified: a nursing licence a reviewer has verified on the platform that has not expired.",
  "BLS/ACLS held: a current Paeds Resus Provider certificate or a verified AHA eCard. Training is for measurement; it never decides who takes a turn.",
  "Rota cover: days in the next 14 on which at least one nurse is on a published rota for the department.",
  "Unit Team Leaders: duties in the next 7 days. Confirmed means the nurse accepted.",
  "Crash-cart gaps: critical items found missing in checks of the last 30 days that nobody has yet confirmed as received.",
  "CPD: sessions in the last 90 days, and nurses with verified attendance.",
  "A figure shown as unknown means we have no record, not that the answer is no.",
];

// --------------------------------------------------------------- institution

export interface DepartmentFacts {
  id: number;
  name: string;
  staff: number;
  nurses: number;
  nursesLicenceVerified: number;
  /** Licence uploaded and waiting for a reviewer. */
  nursesLicencePending?: number;
  nursesWithLifeSupportProof: number;
  /** Days of the next 14 that have at least one worked shift on a published rota. */
  rotaDaysCovered: number;
  /** UTL duties in the next 7 days by state. */
  utlPending: number;
  utlConfirmed: number;
  utlDeclined: number;
  openSkillFollowups: number;
  overdueSkillFollowups: number;
  /** Nurses holding a current BLS / ACLS (Paeds Resus Provider certificate or verified AHA eCard). */
  nursesBls?: number;
  nursesAcls?: number;
}
export interface InstitutionBriefFacts {
  scopeLabel: string;
  departments: DepartmentFacts[];
  /** Critical crash-cart items still open (not yet received) on current teams. */
  openCriticalGaps: number;
  readinessChecks30d: number;
  notReadyChecks30d: number;
  roleDeclines: Array<{ label: string; count: number }>;
  /** Names on published rotas (next 14 days) we could not match to a staff account: those people are missing from every count. */
  unmatchedRotaNames?: number;
  /** Active staff not linked to any department (whole-institution view only). */
  staffWithoutDepartment?: number;
  /** Which role view to build. Defaults to everything. */
  focus?: BriefFocus;
  /** CPD sessions held in the last 90 days, and distinct nurses with verified attendance in them. */
  cpd?: { sessions90d: number; nursesAttended: number };
  /** Resuscitation attempts that staff finished on the CPR Clock in the last 90 days. Counts only; never a score. */
  resus?: ResusOutcomes;
}
export interface ResusOutcomes { attempts: number; circulationReturned: number; notSuccessful: number; other: number }

/** Plain wording for resuscitation outcomes. Deliberately not rated good/urgent: a death after a well-run code is not a failure of the team. */
export function describeResusOutcomes(r: ResusOutcomes): { headline: string; detail: string } {
  const tail = "Only attempts finished on the CPR Clock are counted, so this may be lower than the real number. It is for learning together after each event, not for judging a team.";
  if (r.attempts === 0) return { headline: "No resuscitation attempt finished on the CPR Clock", detail: tail };
  const parts = [`${r.circulationReturned} with return of circulation`, `${r.notSuccessful} not successful`];
  if (r.other) parts.push(`${r.other} transferred or outcome not recorded`);
  return { headline: `${plural(r.attempts, "resuscitation attempt")}: ${parts.join(", ")}`, detail: tail };
}

export function departmentStatus(d: DepartmentFacts): BriefStatus {
  if (d.nurses === 0) return "unknown";
  const licence = pct(d.nursesLicenceVerified, d.nurses);
  if (d.rotaDaysCovered === 0 || licence < 50 || d.utlDeclined > 0 || d.overdueSkillFollowups > 0) return "urgent";
  if (d.rotaDaysCovered < 14 || licence < 90 || d.utlPending > 0) return "attention";
  return "good";
}

export function buildInstitutionBrief(f: InstitutionBriefFacts): Brief {
  const deps = f.departments;
  const nurses = deps.reduce((s, d) => s + d.nurses, 0);
  const licensed = deps.reduce((s, d) => s + d.nursesLicenceVerified, 0);
  const proof = deps.reduce((s, d) => s + d.nursesWithLifeSupportProof, 0);
  const noRota = deps.filter(d => d.nurses > 0 && d.rotaDaysCovered === 0);
  const partialRota = deps.filter(d => d.nurses > 0 && d.rotaDaysCovered > 0 && d.rotaDaysCovered < 14);
  const utlPending = deps.reduce((s, d) => s + d.utlPending, 0);
  const utlDeclined = deps.filter(d => d.utlDeclined > 0);
  const overdue = deps.reduce((s, d) => s + d.overdueSkillFollowups, 0);
  const openFollowups = deps.reduce((s, d) => s + d.openSkillFollowups, 0);

  const areas: BriefArea[] = [];
  const actions: BriefAction[] = [];
  const good: string[] = [];

  // 1. Licences
  if (nurses === 0) areas.push({ key: "licences", title: "Nursing licences", status: "unknown", headline: "No nurses found in this scope yet" });
  else {
    const p = pct(licensed, nurses);
    const waiting = deps.reduce((s2, d) => s2 + Math.min(d.nursesLicencePending ?? 0, d.nurses - d.nursesLicenceVerified), 0);
    const missing = nurses - licensed - waiting;
    areas.push({ key: "licences", title: "Nursing licences", status: p >= 90 ? "good" : p >= 50 ? "attention" : "urgent", headline: `${licensed} of ${nurses} nurses verified (${p}%)${waiting ? `, ${waiting} waiting for review` : ""}`, detail: "Licence first: a verified licence is what lets a nurse take a turn." });
    if (missing > 0) actions.push({ id: "licences", priority: 1, title: `Ask ${plural(missing, "nurse")} to add a nursing licence`, why: "Nurses without a verified licence cannot yet take a turn as Unit Team Leader or join the emergency team.", owner: "Department heads and ERCos: use Remind nurses", href: "/institution?section=iers&iersTab=workforce", count: missing });
    if (waiting > 0) actions.push({ id: "licences-review", priority: 1, title: `Review ${plural(waiting, "nursing licence")} waiting for verification`, why: "These nurses have done their part. Verifying their licence lets them take their turn.", owner: "Licence reviewer or institution administrator", href: "/institution?section=accountability", count: waiting });
    if (missing <= 0 && waiting <= 0) good.push(`All ${nurses} nurses have a verified nursing licence.`);
  }

  // 2. Rotas
  const withNurses = deps.filter(d => d.nurses > 0);
  if (withNurses.length) {
    const covered = withNurses.length - noRota.length;
    areas.push({ key: "rotas", title: "Duty rotas (next 14 days)", status: noRota.length ? "urgent" : partialRota.length ? "attention" : "good", headline: `${covered} of ${withNurses.length} departments have a published rota`, detail: partialRota.length ? `${plural(partialRota.length, "department")} cover only part of the next 14 days.` : undefined });
    if (noRota.length) actions.push({ id: "rotas", priority: 1, title: `Upload the rota for ${noRota.length <= 3 ? noRota.map(d => d.name).join(", ") : plural(noRota.length, "department")}`, why: "Without a rota we cannot propose fair Unit Team Leaders or show who is on duty.", owner: "Each department head", href: "/institution?section=iers&iersTab=workforce", count: noRota.length });
    else if (partialRota.length) actions.push({ id: "rotas-partial", priority: 2, title: `Complete the rota for ${plural(partialRota.length, "department")}`, why: "Some days in the next two weeks have nobody on a published rota.", owner: "Department heads", href: "/institution?section=iers&iersTab=workforce", count: partialRota.length });
    else good.push("Every department has a published rota for the next 14 days.");
  }

  // 3. Unit Team Leaders
  areas.push({ key: "utl", title: "Unit Team Leaders (next 7 days)", status: utlDeclined.length ? "urgent" : utlPending ? "attention" : deps.some(d => d.utlConfirmed) ? "good" : "unknown", headline: deps.some(d => d.utlConfirmed || d.utlPending || d.utlDeclined) ? `${deps.reduce((s, d) => s + d.utlConfirmed, 0)} confirmed, ${utlPending} waiting, ${deps.reduce((s, d) => s + d.utlDeclined, 0)} declined` : "None assigned yet" });
  if (utlDeclined.length) actions.push({ id: "utl-declined", priority: 1, title: `Find a replacement Unit Team Leader in ${utlDeclined.map(d => d.name).slice(0, 3).join(", ")}`, why: "A declined duty leaves the shift without a leader checking the crash cart.", owner: "Department ERCo", href: "/institution?section=iers&iersTab=workforce&workforceTab=roster", count: utlDeclined.reduce((s, d) => s + d.utlDeclined, 0) });
  if (utlPending) actions.push({ id: "utl-pending", priority: 2, title: `${plural(utlPending, "Unit Team Leader")} still to accept`, why: "Nurses have been asked but have not yet answered.", owner: "The nurses, then the department ERCo", href: "/institution?section=iers&iersTab=workforce&workforceTab=roster", count: utlPending });

  // 4. Crash cart
  if (f.readinessChecks30d === 0) areas.push({ key: "cart", title: "Crash-cart checks", status: "unknown", headline: "No checks recorded in the last 30 days" });
  else {
    areas.push({ key: "cart", title: "Crash-cart checks (30 days)", status: f.openCriticalGaps ? "urgent" : f.notReadyChecks30d ? "attention" : "good", headline: `${f.readinessChecks30d} checks, ${f.notReadyChecks30d} found a critical gap`, detail: f.openCriticalGaps ? `${plural(f.openCriticalGaps, "critical item")} still open.` : undefined });
    if (f.openCriticalGaps) actions.push({ id: "cart-gaps", priority: 1, title: `Restock ${plural(f.openCriticalGaps, "critical crash-cart item")}`, why: "These items were found missing and nobody has confirmed they arrived.", owner: "Unit Team Leaders, with help from the emergency team", href: "/home", count: f.openCriticalGaps });
    else good.push("Crash-cart checks are being done and no critical item is open.");
  }

  // 5. Skills and declines
  if (openFollowups || f.roleDeclines.length) {
    areas.push({ key: "skills", title: "Skills to build", status: overdue ? "urgent" : openFollowups ? "attention" : "good", headline: openFollowups ? `${plural(openFollowups, "nurse")} working on a skill${overdue ? ` (${overdue} overdue)` : ""}` : "No open skill follow-ups", detail: f.roleDeclines.length ? `Most declined: ${f.roleDeclines.slice(0, 3).map(r => `${r.label} (${r.count})`).join(", ")}` : undefined });
    if (overdue) actions.push({ id: "skills-overdue", priority: 2, title: `Support ${plural(overdue, "nurse")} who are behind on a skill`, why: "They agreed to practise a skill after declining a role. A short bedside practice usually closes it.", owner: "Department ERCo", href: "/institution?section=iers&iersTab=workforce", count: overdue });
  }

  // 6. Learning: life support training and CPD
  if (nurses > 0) {
    const bls = deps.reduce((s2, d) => s2 + (d.nursesBls ?? 0), 0);
    const acls = deps.reduce((s2, d) => s2 + (d.nursesAcls ?? 0), 0);
    areas.push({ key: "training", title: "Life support training", status: "unknown", headline: `BLS: ${bls} of ${nurses} nurses · ACLS: ${acls} of ${nurses} nurses`, detail: "Current Paeds Resus Provider certificate or verified AHA eCard. Training builds confidence; it never decides who takes a turn." });
    if (bls < nurses) actions.push({ id: "training", priority: 3, title: `Enrol ${plural(nurses - bls, "nurse")} in BLS`, why: "Training lifts confidence. Start with departments on the emergency team.", owner: "Institution administrator or CPD coordinator", href: "/institution?section=learning", count: nurses - bls });
  }
  if (f.cpd) {
    const c = f.cpd;
    areas.push({ key: "cpd", title: "CPD (last 90 days)", status: c.sessions90d === 0 ? "attention" : "good", headline: c.sessions90d === 0 ? "No CPD session recorded" : `${plural(c.sessions90d, "session")}, ${c.nursesAttended} of ${nurses || "?"} nurses attended` });
    if (c.sessions90d === 0) actions.push({ id: "cpd", priority: 2, title: "Hold and record a CPD session", why: "A short ward teaching session on a code scenario counts, and builds the habit of learning together.", owner: "CPD coordinator or department head", href: "/institution?section=learning" });
    else good.push(`${plural(c.sessions90d, "CPD session")} held in the last 90 days.`);
  }

  if (f.resus) {
    const o = describeResusOutcomes(f.resus);
    areas.push({ key: "outcomes", title: "Resuscitation attempts (90 days)", status: "unknown", headline: o.headline, detail: o.detail });
    if (f.resus.notSuccessful > 0) actions.push({ id: "debrief", priority: 3, title: `Hold a short, kind debrief after ${plural(f.resus.notSuccessful, "unsuccessful attempt")}`, why: "A team that talks through what went well and what to change gets stronger. It is not about blame.", owner: "Department ERCo with the team involved", href: "/institution?section=iers" });
  }

  // Data quality: anything that makes the numbers above too low
  const unmatched = f.unmatchedRotaNames ?? 0, noDept = f.staffWithoutDepartment ?? 0;
  if (unmatched > 0 || noDept > 0) {
    areas.push({ key: "data", title: "Records we could not use", status: "attention", headline: [unmatched ? `${plural(unmatched, "name")} on a rota not matched to a staff account` : null, noDept ? `${plural(noDept, "staff member")} not linked to a department` : null].filter(Boolean).join(" · "), detail: "These people are left out of the figures above, so some numbers may be lower than the truth." });
    if (unmatched > 0) actions.push({ id: "unmatched", priority: 2, title: `Match ${plural(unmatched, "name")} on the rota to staff accounts`, why: "Until matched, these nurses do not count towards rota cover, turns or licence follow-up.", owner: "Department head", href: "/institution?section=iers&iersTab=workforce", count: unmatched });
    if (noDept > 0) actions.push({ id: "no-department", priority: 2, title: `Link ${plural(noDept, "staff member")} to a department`, why: "Staff without a department are not counted in any department's figures.", owner: "Institution administrator", href: "/institution?section=administration", count: noDept });
  }

  // 7. Life support proof (measurement)
  if (nurses > 0) {
    if (proof < nurses && licensed > 0) actions.push({ id: "proof", priority: 3, title: "Encourage nurses to add BLS/ACLS proof (optional)", why: "More proof on file means the training numbers in this brief are accurate.", owner: "Nurses, prompted by department heads", href: "/institution?section=iers&iersTab=workforce", count: nurses - proof });
  }

  const focus: BriefFocus = f.focus ?? "all";
  const keepAreas = FOCUS_AREAS[focus], dropActions = FOCUS_ACTIONS_OUT[focus];
  if (keepAreas) for (let i = areas.length - 1; i >= 0; i--) if (!keepAreas.includes(areas[i].key)) areas.splice(i, 1);
  if (dropActions) for (let i = actions.length - 1; i >= 0; i--) if (dropActions.test(actions[i].id)) actions.splice(i, 1);
  const overall = overallOf(areas, FOCUS_CORE[focus]);
  const first = sortActions(actions)[0];
  const headline = overall === "good" ? `${f.scopeLabel} is on track. Nothing needs attention right now.`
    : overall === "unknown" ? `${f.scopeLabel}: not enough information yet. Start with the steps below.`
    : first ? `${f.scopeLabel}: ${plural(sortActions(actions).filter(a => a.priority === 1).length || actions.length, "thing")} need${(sortActions(actions).filter(a => a.priority === 1).length || actions.length) === 1 ? "s" : ""} attention. First: ${first.title.charAt(0).toLowerCase()}${first.title.slice(1)}.` : `${f.scopeLabel}: needs attention.`;
  return { overall, headline, areas, good, actions: sortActions(actions), definitions: INSTITUTION_DEFINITIONS, focus };
}


// ------------------------------------------------------------------- trends

export interface BriefMetrics {
  nurses: number; licensed: number; bls: number; acls: number; departmentsWithRota: number; departments: number;
  cpdSessions90d: number; cpdNursesAttended: number; openCriticalGaps: number;
}

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** What changed since an earlier snapshot, in words. Says plainly when there is nothing to compare yet. */
export function describeChanges(previous: { date: string; metrics: BriefMetrics } | null, now: BriefMetrics): string[] {
  if (!previous) return ["First snapshot taken today. From next week this section shows what has changed."];
  const p = previous.metrics, since = `since ${dayLabel(previous.date)}`;
  const rows: Array<[string, number, number, boolean]> = [
    ["Nurses with a verified licence", p.licensed, now.licensed, true],
    ["Nurses with a current BLS", p.bls, now.bls, true],
    ["Nurses with a current ACLS", p.acls, now.acls, true],
    ["Departments with a published rota", p.departmentsWithRota, now.departmentsWithRota, true],
    ["Nurses attending CPD (90 days)", p.cpdNursesAttended, now.cpdNursesAttended, true],
    ["Open critical crash-cart items", p.openCriticalGaps, now.openCriticalGaps, false],
  ];
  const out = rows.filter(([, a, b]) => a !== b).map(([label, a, b, higherIsBetter]) => `${label}: ${b > a ? "+" : "-"}${Math.abs(b - a)} ${since} (${a} to ${b})${(b > a) === higherIsBetter ? "" : " - worth a look"}`);
  return out.length ? out : [`No change in the headline numbers ${since}.`];
}
