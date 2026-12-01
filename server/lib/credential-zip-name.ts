/** Name inside the ZIP: "<label> - <number or date> - <original file>", safe and unique. */
export function credentialZipName(
  row: { credentialType: string; courseCode?: string | null; courseName?: string | null; credentialNumber?: string | null; expiresAt?: Date | string | null; evidenceFileName?: string | null; evidenceContentType?: string | null },
  used: Set<string>
): string {
  const label = row.credentialType === "regulatory_license" ? "Nursing licence" : `${(row.courseCode && row.courseCode !== "OTHER" ? row.courseCode : (row.courseName || row.credentialType.replace("external_aha_", ""))).toUpperCase()} certificate`;
  const ext = (row.evidenceFileName?.match(/\.[A-Za-z0-9]{1,5}$/)?.[0]) ?? (row.evidenceContentType === "application/pdf" ? ".pdf" : row.evidenceContentType === "image/png" ? ".png" : ".jpg");
  const tail = row.expiresAt ? `valid until ${new Date(row.expiresAt).toISOString().slice(0, 10)}` : (row.credentialNumber ?? "");
  const base = `${label}${tail ? ` - ${tail}` : ""}`.replace(/[^a-zA-Z0-9 ._()-]/g, "_");
  let name = `${base}${ext}`;
  for (let i = 2; used.has(name); i++) name = `${base} (${i})${ext}`;
  used.add(name);
  return name;
}
