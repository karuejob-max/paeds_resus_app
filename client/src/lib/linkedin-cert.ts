/** LinkedIn "Add to profile" link for a certificate. Every field comes from the issued certificate; the URL is its public verify page. */
export function verifyUrl(origin: string, verificationCode: string): string {
  return `${origin.replace(/\/$/, "")}/verify?code=${encodeURIComponent(verificationCode)}`;
}

export function linkedInAddUrl(input: { name: string; certificateNumber: string; verificationCode: string; issueDate: Date | string | null; expiryDate?: Date | string | null; origin: string }): string {
  const p = new URLSearchParams({ startTask: "CERTIFICATION_NAME", name: input.name, organizationName: "Paeds Resus", certId: input.certificateNumber, certUrl: verifyUrl(input.origin, input.verificationCode) });
  const issue = input.issueDate ? new Date(input.issueDate) : null;
  if (issue && !Number.isNaN(issue.getTime())) { p.set("issueYear", String(issue.getUTCFullYear())); p.set("issueMonth", String(issue.getUTCMonth() + 1)); }
  const exp = input.expiryDate ? new Date(input.expiryDate) : null;
  if (exp && !Number.isNaN(exp.getTime())) { p.set("expirationYear", String(exp.getUTCFullYear())); p.set("expirationMonth", String(exp.getUTCMonth() + 1)); }
  return `https://www.linkedin.com/profile/add?${p.toString()}`;
}
