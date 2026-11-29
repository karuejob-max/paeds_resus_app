/**
 * Life-support courses a provider can upload a certificate for. One list drives the upload form,
 * the labels on reviewer screens, and later the readiness coverage view. Adding a course is one line.
 *
 * `validityMonths` is only filled where the issuing body publishes a standard validity. Where it is
 * null the provider copies the date printed on their certificate; we never guess one.
 */
export interface LifeSupportCourse {
  code: string;
  label: string;
  issuer: string;
  validityMonths: number | null;
  /** The credentialType stored for this course (existing enum values, so no database enum change). */
  credentialType: "external_aha_bls" | "external_aha_acls" | "external_aha_pals" | "external_aha_nrp" | "external_aha_other";
  /** Counts toward "who on this shift holds current life support" views. */
  readinessFamily: "bls" | "acls" | "pals" | "nrp" | "trauma" | "obstetric" | "paediatric_triage" | null;
}

export const LIFE_SUPPORT_COURSES: LifeSupportCourse[] = [
  { code: "BLS", label: "BLS (Basic Life Support)", issuer: "American Heart Association", validityMonths: 24, credentialType: "external_aha_bls", readinessFamily: "bls" },
  { code: "ACLS", label: "ACLS (Advanced Cardiovascular Life Support)", issuer: "American Heart Association", validityMonths: 24, credentialType: "external_aha_acls", readinessFamily: "acls" },
  { code: "PALS", label: "PALS (Paediatric Advanced Life Support)", issuer: "American Heart Association", validityMonths: 24, credentialType: "external_aha_pals", readinessFamily: "pals" },
  { code: "NRP", label: "NRP (Neonatal Resuscitation Program)", issuer: "American Academy of Paediatrics / AHA", validityMonths: 24, credentialType: "external_aha_nrp", readinessFamily: "nrp" },
  { code: "ATLS", label: "ATLS (Advanced Trauma Life Support)", issuer: "American College of Surgeons", validityMonths: 48, credentialType: "external_aha_other", readinessFamily: "trauma" },
  { code: "ETAT", label: "ETAT (Emergency Triage, Assessment and Treatment)", issuer: "", validityMonths: null, credentialType: "external_aha_other", readinessFamily: "paediatric_triage" },
  { code: "EMONC", label: "EmONC (Emergency Obstetric and Newborn Care)", issuer: "", validityMonths: null, credentialType: "external_aha_other", readinessFamily: "obstetric" },
  { code: "HBB", label: "HBB (Helping Babies Breathe)", issuer: "", validityMonths: null, credentialType: "external_aha_other", readinessFamily: "nrp" },
  { code: "PHTLS", label: "PHTLS (Prehospital Trauma Life Support)", issuer: "", validityMonths: null, credentialType: "external_aha_other", readinessFamily: "trauma" },
  { code: "OTHER", label: "Another life-support course", issuer: "", validityMonths: null, credentialType: "external_aha_other", readinessFamily: null },
];

export function findCourse(code: string | null | undefined): LifeSupportCourse | undefined {
  return LIFE_SUPPORT_COURSES.find(course => course.code === code);
}

/** Course code for a stored credential, including rows saved before course codes existed. */
export function courseCodeFor(credentialType: string, courseCode?: string | null): string | null {
  if (courseCode && findCourse(courseCode)) return courseCode;
  const legacy: Record<string, string> = { external_aha_bls: "BLS", external_aha_acls: "ACLS", external_aha_pals: "PALS", external_aha_nrp: "NRP" };
  return legacy[credentialType] ?? null;
}

/** Add whole months to a YYYY-MM-DD date, clamping to the last day of a shorter month. Returns YYYY-MM-DD. */
export function addMonthsToDate(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Expected end date from the issue date, or null when the course has no published standard validity. */
export function suggestedExpiry(course: LifeSupportCourse | undefined, issuedAt: string): string | null {
  if (!course?.validityMonths || !/^\d{4}-\d{2}-\d{2}$/.test(issuedAt)) return null;
  return addMonthsToDate(issuedAt, course.validityMonths);
}

/** Label for lists and reviewer screens. */
export function courseLabel(credentialType: string, courseCode?: string | null, courseName?: string | null): string {
  const code = courseCodeFor(credentialType, courseCode);
  if (code === "OTHER" || (!code && courseName)) return courseName?.trim() || "Other life-support course";
  const course = findCourse(code);
  return course ? course.label.split(" (")[0] : credentialType.replace("external_aha_", "").toUpperCase();
}

function monthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) + (td - fd) / 31;
}

/**
 * Things a reviewer should look at twice before verifying. These are prompts, never a verdict:
 * an unusual date is often a typing slip, but it can also mean the wrong certificate was uploaded.
 */
export function certificateReviewFlags(
  input: { credentialType: string; courseCode?: string | null; issuedAt: string | null; expiresAt: string | null },
  today: string,
): string[] {
  const flags: string[] = [];
  const { issuedAt, expiresAt } = input;
  if (!issuedAt || !expiresAt) return flags;
  const course = findCourse(courseCodeFor(input.credentialType, input.courseCode));
  const span = monthsBetween(issuedAt, expiresAt);
  if (course?.validityMonths) {
    if (span > course.validityMonths + 1) flags.push(`Valid for about ${Math.round(span)} months, but ${course.code} is normally ${course.validityMonths}. Check the dates against the certificate.`);
    else if (span < course.validityMonths - 3) flags.push(`Valid for only about ${Math.round(span)} months, but ${course.code} is normally ${course.validityMonths}. Check the dates.`);
  } else if (span > 72) {
    flags.push(`Valid for about ${Math.round(span / 12)} years, which is unusually long. Check the dates.`);
  }
  if (expiresAt < today) flags.push("This certificate has already expired.");
  else if (monthsBetween(today, expiresAt) < 1) flags.push("Expires within a month.");
  return flags;
}
