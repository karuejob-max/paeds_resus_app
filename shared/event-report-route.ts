/** Which safety reporter fits a patient: Care Signal for children and adolescents under 18, Code Signal for adults. */
export function eventReportPath(ageYears: number | null | undefined): "/care-signal" | "/code-signal" | null {
  if (ageYears == null || !Number.isFinite(ageYears) || ageYears < 0 || ageYears > 120) return null;
  return ageYears < 18 ? "/care-signal" : "/code-signal";
}
