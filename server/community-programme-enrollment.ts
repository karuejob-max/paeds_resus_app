import { and, eq, gt, inArray, sql } from "drizzle-orm";
import {
  codeReadyCommunityCalendarInvitations as calendarInvitations,
  codeReadyCommunityCalendarMappings as calendarMappings,
  codeReadyCommunityProgrammeEnrollments as programmeEnrollments,
  codeReadyCommunityReminderDeliveries as reminders,
  codeReadyCommunityRegistrations as registrations,
  codeReadyCommunitySessions as sessions,
  codeReadyCommunityEmailIdentities as emailIdentities,
  codeReadyCommunityAttendance as attendance,
} from "../drizzle/schema";
import { protectCommunityValue } from "./community-option-b";

export const COMMUNITY_SERIES_CONSENT_VERSION = "series-v1";
const REMINDERS = [
  ["24h", 24 * 60 * 60 * 1000],
  ["1h", 60 * 60 * 1000],
  ["30m", 30 * 60 * 1000],
  ["start", 0],
] as const;

export function reminderSchedule(sessionStartsAt: Date, now = new Date()) {
  return REMINDERS.map(([reminderType, offset]) => ({
    reminderType,
    scheduledAt: new Date(Math.max(sessionStartsAt.getTime() - offset, now.getTime())),
  }));
}

type Tx = any;

export async function createCommunityProgrammeEnrollment(tx: Tx, input: {
  programmeId: number;
  sourceRegistrationId: number;
  userId?: number | null;
  normalizedEmail?: string | null;
  timezone?: string;
  active: boolean;
}) {
  const [created] = await tx.insert(programmeEnrollments).values({
    programmeId: input.programmeId,
    sourceRegistrationId: input.sourceRegistrationId,
    userId: input.userId ?? null,
    normalizedEmail: input.normalizedEmail ?? null,
    timezone: input.timezone ?? "Africa/Nairobi",
    consentVersion: COMMUNITY_SERIES_CONSENT_VERSION,
    consentedAt: new Date(),
    status: input.active ? "active" : "pending_verification",
  }).$returningId();
  return Number(created.id);
}

export async function activateCommunityProgrammeEnrollment(tx: Tx, enrollmentId: number) {
  const [enrollment] = await tx.select().from(programmeEnrollments).where(eq(programmeEnrollments.id, enrollmentId)).limit(1);
  if (!enrollment || ["cancelled", "completed"].includes(enrollment.status)) return { enrollmentId, created: 0, reminders: 0 };
  const [source] = await tx.select().from(registrations).where(eq(registrations.id, enrollment.sourceRegistrationId)).limit(1);
  if (!source || source.status !== "registered" || source.emailVerificationStatus !== "verified") return { enrollmentId, created: 0, reminders: 0 };

  const futureSessions = await tx.select().from(sessions).where(and(
    eq(sessions.programmeId, enrollment.programmeId),
    eq(sessions.status, "scheduled"),
    gt(sessions.startsAt, new Date()),
  )).orderBy(sessions.startsAt);
  const existing = await tx.select({ sessionId: registrations.sessionId }).from(registrations).where(eq(registrations.programmeEnrollmentId, enrollmentId));
  const existingSessionIds = new Set(existing.map((row: any) => Number(row.sessionId)));
  const [sourceIdentity] = await tx.select().from(emailIdentities).where(eq(emailIdentities.registrationId, source.id)).orderBy(emailIdentities.id).limit(1);
  let created = 0;
  let reminderCount = 0;

  for (const session of futureSessions) {
    if (existingSessionIds.has(Number(session.id))) continue;
    const [newRegistration] = await tx.insert(registrations).values({
      sessionId: session.id,
      programmeEnrollmentId: enrollmentId,
      userId: source.userId ?? null,
      fullName: source.fullName,
      email: source.email,
      phone: source.phone,
      professionalCategory: source.professionalCategory,
      cadre: source.cadre,
      cadreOther: source.cadreOther,
      cadreTaxonomyVersion: source.cadreTaxonomyVersion,
      kmhflFacilityId: source.kmhflFacilityId,
      facilityNameSnapshot: source.facilityNameSnapshot,
      facilityCodeSnapshot: source.facilityCodeSnapshot,
      facilityCountySnapshot: source.facilityCountySnapshot,
      affiliationStatusSnapshot: source.affiliationStatusSnapshot,
      affiliationLabelSnapshot: source.affiliationLabelSnapshot,
      profileSource: source.profileSource,
      snapshotVersion: source.snapshotVersion,
      county: source.county,
      locationType: source.locationType,
      country: source.country,
      institution: source.institution,
      promotionalConsent: source.promotionalConsent,
      normalizedEmail: source.normalizedEmail,
      normalizedPhone: source.normalizedPhone,
      campaignSource: source.campaignSource,
      campaignMedium: source.campaignMedium,
      campaignName: source.campaignName,
      campaignTerm: source.campaignTerm,
      campaignContent: source.campaignContent,
      referralCode: source.referralCode,
      emailVerificationStatus: "verified",
      emailVerifiedAt: source.emailVerifiedAt,
      emailVerificationVersion: source.emailVerificationVersion,
      calendarDeliveryGeneration: 1,
    }).$returningId();
    const registrationId = Number(newRegistration.id);
    await tx.insert(attendance).values({ registrationId });

    let identityId = null;
    if (sourceIdentity) {
      const [identity] = await tx.insert(emailIdentities).values({
        registrationId,
        identityVersion: 1,
        normalizedEmail: sourceIdentity.normalizedEmail,
        emailHmac: sourceIdentity.emailHmac,
        verifiedAt: sourceIdentity.verifiedAt,
        deliveryGeneration: 1,
      }).$returningId();
      identityId = Number(identity.id);
      const [mapping] = await tx.select().from(calendarMappings).where(and(eq(calendarMappings.sessionId, session.id), eq(calendarMappings.isCurrent, 1), eq(calendarMappings.verificationStatus, "verified"))).limit(1);
      if (mapping) {
        await tx.insert(calendarInvitations).values({
          registrationId,
          sessionId: session.id,
          deliveryGeneration: 1,
          emailIdentityId: identityId,
          recipientEmailHmac: sourceIdentity.emailHmac,
          calendarId: mapping.calendarId,
          calendarEventId: mapping.calendarEventId,
          mappingId: mapping.id,
          status: "pending",
        });
      }
    }

    for (const { reminderType, scheduledAt } of reminderSchedule(new Date(session.startsAt))) {
      await tx.insert(reminders).values({ registrationId, sessionId: session.id, reminderType, scheduledAt, status: "pending" });
      reminderCount++;
    }
    created++;
  }
  await tx.update(programmeEnrollments).set({ status: "active" }).where(eq(programmeEnrollments.id, enrollmentId));
  return { enrollmentId, created, reminders: reminderCount };
}

export async function cancelCommunityProgrammeEnrollment(tx: Tx, enrollmentId: number, reason: string) {
  await tx.update(programmeEnrollments).set({ status: "cancelled", cancelledAt: new Date(), cancellationReason: reason.slice(0, 500) }).where(and(eq(programmeEnrollments.id, enrollmentId), inArray(programmeEnrollments.status, ["pending_verification", "active", "paused"])));
  await tx.execute(sql`UPDATE codeReadyCommunityReminderDeliveries SET status = 'cancelled', leaseOwner = NULL, leaseExpiresAt = NULL WHERE registrationId IN (SELECT id FROM codeReadyCommunityRegistrations WHERE programmeEnrollmentId = ${enrollmentId}) AND status IN ('pending','failed_retryable')`);
  return { enrollmentId, cancelled: true };
}

export function reminderLabel(type: string) {
  return type === "24h" ? "24 hours" : type === "1h" ? "1 hour" : type === "30m" ? "30 minutes" : "now";
}

export function reminderJoinUrl(sessionId: number, meetUrl: string | null) {
  return meetUrl || `${process.env.PUBLIC_APP_URL ?? process.env.APP_BASE_URL ?? "https://www.paedsresus.com"}/code-ready-community?sessionId=${sessionId}`;
}

export function reminderEmailHmac(email: string) {
  return protectCommunityValue(email, process.env.COMMUNITY_VERIFICATION_SECRET ?? "account-email");
}
