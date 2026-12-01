/** "Nurse · Enrolled" style label from the cadre a person registered with. */
export function cadreLabel(parts: Array<string | null | undefined>): string | null {
  const text = parts.map(p => p?.trim()).filter(Boolean).join(" · ");
  return text || null;
}

/** Interns, students and other non-staff cadres, so a reviewer notices before approving. */
export function isNonStaffCadre(value: string | null | undefined): boolean {
  return /student|intern|\bnoi\b|\bcoi\b|\bmoi\b/i.test(value ?? "");
}
