import type { AhaProgramType } from "@/lib/providerCourseRoutes";

/** Display order for AHA hub, enroll, and public course grids. */
export const AHA_COURSE_ORDER: readonly AhaProgramType[] = [
  "bls",
  "acls",
  "pals",
  "heartsaver",
  "nrp",
  "instructor",
] as const;

/**
 * Approximate total contact hours used by the catalogue when a course has a stable
 * catalogue estimate. ACLS is the midpoint of the AHA full-course range (15.50–16.50
 * hours with breaks), not the online cognitive portion. Delivery format still matters.
 */
export const AHA_RECOMMENDED_TOTAL_HOURS: Record<AhaProgramType, number> = {
  bls: 1,
  acls: 16,
  pals: 16,
  heartsaver: 2,
  nrp: 6,
  instructor: 7,
};

/** @deprecated Use AHA_RECOMMENDED_TOTAL_HOURS */
export const AHA_COURSE_HOURS = AHA_RECOMMENDED_TOTAL_HOURS;

/**
 * Realistic online-only cognitive workload (self-paced modules, quizzes, reading).
 * Sources (module duration sums from seed scripts; rounded up for quiz/review time):
 * - BLS: seed-bls.ts — 6 modules, 110 min + formative quizzes → ~1.5 h online
 *   (PSOT historically listed BLS as 6 h total; CEO label is 1 h AHA recommendation.)
 * - ACLS: seed-acls.ts — 6 modules, 135 min + quizzes → ~3.5 h online (remainder ≈ practical)
 * - PALS: pals-modules-data.ts — 9 modules; AHA 16 h total with ~10 h typical online cognitive
 *   portion (module seeds undercount full case/quiz workload vs contact-hour split)
 * - Heartsaver: heartsaver-modules-data.ts — 4 modules, 70 min → ~1 h online
 * - NRP: nrp-modules-data.ts — 7 modules, 335 min + quizzes → ~5 h online (6 h AHA total)
 */
export const AHA_COGNITIVE_COURSEWORK_HOURS: Record<AhaProgramType, number> = {
  bls: 1.5,
  acls: 3.5,
  pals: 10,
  heartsaver: 1,
  nrp: 5,
  instructor: 7,
};

export type AhaCourseMetadata = {
  programType: AhaProgramType;
  badge: string;
  title: string;
  shortDescription: string;
};

const AHA_COURSE_METADATA: Record<AhaProgramType, AhaCourseMetadata> = {
  bls: {
    programType: "bls",
    badge: "BLS",
    title: "BLS (Basic Life Support)",
    shortDescription: "Core life support skills for rapid recognition, CPR, and team response.",
  },
  acls: {
    programType: "acls",
    badge: "ACLS",
    title: "ACLS (Advanced Cardiovascular Life Support)",
    shortDescription: "Advanced cardiac emergency assessment, algorithms, and post-event management.",
  },
  pals: {
    programType: "pals",
    badge: "PALS",
    title: "PALS (Pediatric Advanced Life Support)",
    shortDescription: "2025 AHA PALS Update — Foundational pediatric assessment, BLS, systematic ABCDE, physiology-directed algorithms, and recovery.",
  },
  heartsaver: {
    programType: "heartsaver",
    badge: "HS",
    title: "Heartsaver CPR AED",
    shortDescription:
      "CPR and AED skills for lay rescuers and non-clinical healthcare workers. Covers adult, child, and infant CPR.",
  },
  nrp: {
    programType: "nrp",
    badge: "NRP",
    title: "NRP (Neonatal Resuscitation Program)",
    shortDescription:
      "2025 AHA/AAP neonatal resuscitation — anticipation, initial steps, PPV, chest compressions, medications, and post-resuscitation care.",
  },
  instructor: {
    programType: "instructor",
    badge: "INS",
    title: "Paeds Resus Instructor Course",
    shortDescription:
      "Train-the-trainer foundations: adult learning, course-specific delivery, objective assessment and debriefing, and mentorship.",
  },
};

export function getAhaCourseMetadata(programType: AhaProgramType): AhaCourseMetadata {
  return AHA_COURSE_METADATA[programType];
}

export function getAhaRecommendedTotalHours(programType: AhaProgramType): number {
  return AHA_RECOMMENDED_TOTAL_HOURS[programType];
}

/** @deprecated Use getAhaRecommendedTotalHours */
export function getAhaCourseHours(programType: AhaProgramType): number {
  return AHA_RECOMMENDED_TOTAL_HOURS[programType];
}

export function getAhaCognitiveCourseworkHours(programType: AhaProgramType): number {
  return AHA_COGNITIVE_COURSEWORK_HOURS[programType];
}

function formatHourCount(hours: number): string {
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

/** e.g. "1 hour" or "16 hours" — catalogue estimate, not an online-only duration */
export function formatAhaRecommendedDuration(programType: AhaProgramType): string {
  return formatHourCount(AHA_RECOMMENDED_TOTAL_HOURS[programType]);
}

/** e.g. "~3.5 hours online" — realistic online cognitive workload */
export function formatCognitiveCourseworkDuration(programType: AhaProgramType): string {
  const hours = AHA_COGNITIVE_COURSEWORK_HOURS[programType];
  return `~${formatHourCount(hours)} online`;
}

/** Public duration label. ACLS includes the authoritative AHA full-course range. */
export function formatAhaRecommendedDurationLabel(programType: AhaProgramType): string {
  if (programType === "acls") return "AHA full course: 15.5–16.5 hours with breaks (format-dependent)";
  return `Total time (AHA recommendation): ${formatAhaRecommendedDuration(programType)}`;
}

/** e.g. "Cognitive coursework: ~10 hours online" */
export function formatCognitiveCourseworkDurationLabel(programType: AhaProgramType): string {
  const moduleCountMap: Record<AhaProgramType, number> = {
    bls: 6,
    acls: 6,
    pals: 10,
    heartsaver: 7,
    nrp: 6,
    instructor: 6,
  };
  const moduleCount = moduleCountMap[programType] || 6;
  return `Cognitive coursework: ${moduleCount} modules • ${formatCognitiveCourseworkDuration(programType)}`;
}

/** @deprecated Use formatAhaRecommendedDuration — kept for schema.org and legacy copy */
export function formatAhaDuration(programType: AhaProgramType): string {
  return formatAhaRecommendedDuration(programType);
}

/** @deprecated Use formatAhaRecommendedDurationLabel + formatCognitiveCourseworkDurationLabel */
export function formatAhaDurationLabel(programType: AhaProgramType): string {
  return formatAhaRecommendedDurationLabel(programType);
}

/** ISO-8601 duration for schema.org (PT{n}H) — uses AHA recommended total. */
export function ahaDurationIsoHours(programType: AhaProgramType): string {
  return `PT${AHA_RECOMMENDED_TOTAL_HOURS[programType]}H`;
}
