/**
 * ResusPass (Code Ready stage 4): one credential per person listing the courses they hold, each with its expiry.
 * Built only from the Paeds Resus provider certificates already issued, so it can never claim more than they do.
 * Phases 1 to 3 are "gate passes": progress stamps, not certificates. Pure rules, no I/O.
 */
export type ResusPassCourseKey = "bls" | "acls" | "pals" | "nrp" | "ils";

export type CertificateRow = { programType: string; issueDate: Date | string; expiryDate: Date | string | null };

const PROVIDER_TYPES: Record<string, ResusPassCourseKey> = {
  paeds_resus_bls_provider: "bls",
  paeds_resus_acls_provider: "acls",
  paeds_resus_pals_provider: "pals",
  paeds_resus_nrp_provider: "nrp",
  paeds_resus_ils: "ils",
};

export const RESUSPASS_COURSE_LABELS: Record<ResusPassCourseKey, string> = {
  bls: "Basic Life Support (BLS)",
  acls: "Advanced Cardiovascular Life Support (ACLS)",
  pals: "Paediatric Advanced Life Support (PALS)",
  nrp: "Neonatal Resuscitation (NRP)",
  ils: "Institutional Life Support",
};

const ORDER: ResusPassCourseKey[] = ["bls", "acls", "pals", "nrp", "ils"];

export type ResusPassCourse = { course: ResusPassCourseKey; label: string; issuedAt: Date; expiresAt: Date; current: boolean };

/** Provider certificates are valid for two years; a missing expiry is worked out from the issue date. */
function expiryOf(row: CertificateRow): Date {
  if (row.expiryDate) return new Date(row.expiryDate);
  const d = new Date(row.issueDate);
  d.setUTCFullYear(d.getUTCFullYear() + 2);
  return d;
}

/** One line per course held, taking the certificate that lasts longest. */
export function resusPassCourses(rows: CertificateRow[], now: Date = new Date()): ResusPassCourse[] {
  const best = new Map<ResusPassCourseKey, ResusPassCourse>();
  for (const row of rows) {
    const course = PROVIDER_TYPES[row.programType];
    if (!course) continue;
    const expiresAt = expiryOf(row);
    const held = best.get(course);
    if (held && held.expiresAt >= expiresAt) continue;
    best.set(course, { course, label: RESUSPASS_COURSE_LABELS[course], issuedAt: new Date(row.issueDate), expiresAt, current: expiresAt.getTime() >= now.getTime() });
  }
  return ORDER.filter((c) => best.has(c)).map((c) => best.get(c)!);
}

const PHASE_TYPES: Record<string, { course: Exclude<ResusPassCourseKey, "ils">; phase: 1 | 2 | 3 }> = {
  paeds_resus_phase2: { course: "bls", phase: 2 },
  ...Object.fromEntries(
    (["bls", "acls", "pals", "nrp"] as const).flatMap((course) => [
      [`${course}_cognitive`, { course, phase: 1 as const }],
      [`paeds_resus_${course}_phase2`, { course, phase: 2 as const }],
      [`paeds_resus_${course}_phase3`, { course, phase: 3 as const }],
    ]),
  ),
};

export function isPhaseRecord(programType: string): boolean {
  return programType in PHASE_TYPES || /_(cognitive|phase2|phase3)$/.test(programType);
}

export type ResusPassStamps = { course: Exclude<ResusPassCourseKey, "ils">; phases: [boolean, boolean, boolean] };

/** Which of the three gates a learner has passed for each course they have started. */
export function resusPassStamps(rows: CertificateRow[]): ResusPassStamps[] {
  const found = new Map<ResusPassStamps["course"], [boolean, boolean, boolean]>();
  for (const row of rows) {
    const hit = PHASE_TYPES[row.programType];
    if (!hit) continue;
    const phases = found.get(hit.course) ?? [false, false, false];
    phases[hit.phase - 1] = true;
    found.set(hit.course, phases);
  }
  return (["bls", "acls", "pals", "nrp"] as const).filter((c) => found.has(c)).map((course) => ({ course, phases: found.get(course)! }));
}
