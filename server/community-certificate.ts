import { createHash } from "node:crypto";

export function isEligibleCommunityCertificate(input: {
  sessionStatus: string;
  attendanceState: string;
}): boolean {
  return input.sessionStatus === "completed" && input.attendanceState === "attended";
}

export function hashCommunityCertificateToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isActiveCommunityCertificate(input: {
  revokedAt: Date | string | null | undefined;
}): boolean {
  return input.revokedAt == null;
}
