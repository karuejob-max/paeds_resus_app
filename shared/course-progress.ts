/** Plain-language course progress for one nurse, from enrolment facts only (nothing inferred). */
export interface EnrolmentFact { programType: string; cognitiveModulesComplete: boolean; practicalSkillsSignedOff: boolean }

const NAMES: Record<string, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };

/** Courses that are enrolled but not yet finished. `currentPrograms` are programmes the nurse already holds a current certificate for. */
export function courseProgressText(enrolments: EnrolmentFact[], currentPrograms: string[] = []): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const e of enrolments) {
    const name = NAMES[e.programType];
    if (!name || seen.has(e.programType) || currentPrograms.includes(e.programType)) continue;
    seen.add(e.programType);
    if (e.cognitiveModulesComplete && e.practicalSkillsSignedOff) continue;
    parts.push(`${name}: ${e.cognitiveModulesComplete ? "online done, practical not yet signed off" : "online modules in progress"}`);
  }
  return parts.join("; ");
}
