import {
  bigint,
  int,
  mysqlEnum,
  mysqlTable,
  timestamp,
  varchar,
  text,
  date,
  index,
  uniqueIndex,
} from "drizzle-orm/mysql-core";

export const codeReadyCommunityProgrammes = mysqlTable(
  "codeReadyCommunityProgrammes",
  {
    id: int("id").autoincrement().primaryKey(),
    slug: varchar("slug", { length: 120 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    status: mysqlEnum("status", ["draft", "published", "archived"])
      .default("draft")
      .notNull(),
    recurrenceFrequency: mysqlEnum("recurrenceFrequency", [
      "none",
      "weekly",
      "monthly",
    ])
      .default("none")
      .notNull(),
    recurrenceInterval: int("recurrenceInterval").default(1).notNull(),
    recurrenceWeekday: int("recurrenceWeekday"),
    recurrenceDayOfMonth: int("recurrenceDayOfMonth"),
    timezone: varchar("timezone", { length: 64 })
      .default("Africa/Nairobi")
      .notNull(),
    startsOn: date("startsOn"),
    endsOn: date("endsOn"),
    createdByUserId: int("createdByUserId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  t => ({
    slugUnique: uniqueIndex("cr_community_programme_slug_uq").on(t.slug),
    statusIdx: index("cr_community_programme_status_idx").on(t.status),
  })
);

export const codeReadyCommunitySessions = mysqlTable(
  "codeReadyCommunitySessions",
  {
    id: int("id").autoincrement().primaryKey(),
    programmeId: int("programmeId").notNull(),
    occurrenceKey: varchar("occurrenceKey", { length: 80 }).notNull(),
    topic: varchar("topic", { length: 255 }),
    description: text("description"),
    learningObjectives: text("learningObjectives"),
    startsAt: timestamp("startsAt").notNull(),
    endsAt: timestamp("endsAt"),
    status: mysqlEnum("status", ["scheduled", "cancelled", "completed"])
      .default("scheduled")
      .notNull(),
    capacity: int("capacity"),
    facilitatorUserId: int("facilitatorUserId"),
    meetUrl: varchar("meetUrl", { length: 512 }),
    meetUpdatedAt: timestamp("meetUpdatedAt"),
    meetUpdatedByUserId: int("meetUpdatedByUserId"),
    createdByUserId: int("createdByUserId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  t => ({
    occurrenceUnique: uniqueIndex("cr_community_session_occurrence_uq").on(
      t.programmeId,
      t.occurrenceKey
    ),
    publicIdx: index("cr_community_session_public_idx").on(
      t.status,
      t.startsAt
    ),
    programmeIdx: index("cr_community_session_programme_idx").on(
      t.programmeId,
      t.startsAt
    ),
  })
);

export const codeReadyCommunityMeetHistory = mysqlTable(
  "codeReadyCommunityMeetHistory",
  {
    id: int("id").autoincrement().primaryKey(),
    sessionId: int("sessionId").notNull(),
    meetUrl: varchar("meetUrl", { length: 512 }),
    changedByUserId: int("changedByUserId").notNull(),
    changedAt: timestamp("changedAt").defaultNow().notNull(),
    reason: varchar("reason", { length: 255 }),
  },
  t => ({
    sessionIdx: index("cr_community_meet_history_session_idx").on(
      t.sessionId,
      t.changedAt
    ),
  })
);

export const codeReadyCommunityRegistrations = mysqlTable(
  "codeReadyCommunityRegistrations",
  {
    id: int("id").autoincrement().primaryKey(),
    sessionId: int("sessionId").notNull(),
    programmeEnrollmentId: bigint("programmeEnrollmentId", { mode: "number" }),
    userId: int("userId"),
    fullName: varchar("fullName", { length: 255 }).notNull(),
    email: varchar("email", { length: 320 }),
    phone: varchar("phone", { length: 32 }),
    professionalCategory: varchar("professionalCategory", {
      length: 120,
    }).notNull(),
    cadre: varchar("cadre", { length: 128 }),
    cadreOther: varchar("cadreOther", { length: 128 }),
    cadreTaxonomyVersion: varchar("cadreTaxonomyVersion", { length: 32 }),
    kmhflFacilityId: int("kmhflFacilityId"),
    facilityNameSnapshot: varchar("facilityNameSnapshot", { length: 255 }),
    facilityCodeSnapshot: varchar("facilityCodeSnapshot", { length: 64 }),
    facilityCountySnapshot: varchar("facilityCountySnapshot", { length: 120 }),
    affiliationStatusSnapshot: mysqlEnum("affiliationStatusSnapshot", ["not_provided", "not_affiliated", "self_declared"]).default("not_provided").notNull(),
    affiliationLabelSnapshot: varchar("affiliationLabelSnapshot", { length: 255 }),
    profileSource: mysqlEnum("profileSource", ["guest_registration", "claimed_profile_review"]).default("guest_registration").notNull(),
    snapshotVersion: varchar("snapshotVersion", { length: 32 }).default("code-ready-profile-v1").notNull(),
    county: varchar("county", { length: 120 }).notNull(),
    locationType: mysqlEnum("locationType", ["kenya", "international"]).default("kenya").notNull(),
    country: varchar("country", { length: 120 }).default("Kenya").notNull(),
    institution: varchar("institution", { length: 255 }),
    promotionalConsent: int("promotionalConsent").default(0).notNull(),
    normalizedEmail: varchar("normalizedEmail", { length: 320 }),
    normalizedPhone: varchar("normalizedPhone", { length: 32 }),
    campaignSource: varchar("campaignSource", { length: 120 }),
    campaignMedium: varchar("campaignMedium", { length: 120 }),
    campaignName: varchar("campaignName", { length: 160 }),
    campaignTerm: varchar("campaignTerm", { length: 160 }),
    campaignContent: varchar("campaignContent", { length: 160 }),
    referralCode: varchar("referralCode", { length: 120 }),
    interestStatus: mysqlEnum("interestStatus", [
      "none",
      "interested",
      "enquiry",
      "application",
    ])
      .default("none")
      .notNull(),
    interestAt: timestamp("interestAt"),
    interestNote: varchar("interestNote", { length: 500 }),
    status: mysqlEnum("status", ["registered", "cancelled"])
      .default("registered")
      .notNull(),
    emailVerificationStatus: mysqlEnum("emailVerificationStatus", ["pending", "verified", "superseded", "legacy_unverified"])
      .default("legacy_unverified")
      .notNull(),
    emailVerifiedAt: timestamp("emailVerifiedAt"),
    emailVerificationVersion: int("emailVerificationVersion").default(1).notNull(),
    calendarDeliveryGeneration: int("calendarDeliveryGeneration").default(0).notNull(),
    claimedAt: timestamp("claimedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  t => ({
    emailUnique: uniqueIndex("cr_community_reg_email_uq").on(
      t.sessionId,
      t.normalizedEmail
    ),
    phoneUnique: uniqueIndex("cr_community_reg_phone_uq").on(
      t.sessionId,
      t.normalizedPhone
    ),
    userIdx: index("cr_community_reg_user_idx").on(t.userId, t.createdAt),
    sessionIdx: index("cr_community_reg_session_idx").on(t.sessionId, t.status),
    cadreIdx: index("cr_community_reg_cadre_idx").on(t.cadre, t.createdAt),
    interestIdx: index("cr_community_reg_interest_idx").on(
      t.interestStatus,
      t.interestAt
    ),
  })
);

export const codeReadyCommunityProgrammeEnrollments = mysqlTable("codeReadyCommunityProgrammeEnrollments", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
  programmeId: int("programmeId").notNull(),
  sourceRegistrationId: int("sourceRegistrationId").notNull(),
  userId: int("userId"),
  normalizedEmail: varchar("normalizedEmail", { length: 320 }),
  timezone: varchar("timezone", { length: 64 }).default("Africa/Nairobi").notNull(),
  consentVersion: varchar("consentVersion", { length: 32 }).notNull(),
  consentedAt: timestamp("consentedAt").notNull(),
  status: mysqlEnum("status", ["pending_verification", "active", "paused", "cancelled", "completed"]).default("pending_verification").notNull(),
  cancelledAt: timestamp("cancelledAt"),
  cancellationReason: varchar("cancellationReason", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => ({
  sourceUnique: uniqueIndex("cr_community_programme_enrolment_source_uq").on(t.sourceRegistrationId),
  userProgrammeIdx: index("cr_community_programme_enrolment_user_idx").on(t.userId, t.programmeId, t.status),
  emailProgrammeIdx: index("cr_community_programme_enrolment_email_idx").on(t.normalizedEmail, t.programmeId, t.status),
}));

export const codeReadyCommunityReminderDeliveries = mysqlTable("codeReadyCommunityReminderDeliveries", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
  registrationId: int("registrationId").notNull(),
  sessionId: int("sessionId").notNull(),
  reminderType: mysqlEnum("reminderType", ["24h", "1h", "30m", "start"]).notNull(),
  scheduledAt: timestamp("scheduledAt").notNull(),
  status: mysqlEnum("status", ["pending", "processing", "sent", "failed_retryable", "failed_permanent", "cancelled"]).default("pending").notNull(),
  leaseOwner: varchar("leaseOwner", { length: 128 }),
  leaseExpiresAt: timestamp("leaseExpiresAt"),
  attemptCount: int("attemptCount").default(0).notNull(),
  providerMessageId: varchar("providerMessageId", { length: 255 }),
  lastErrorRedacted: varchar("lastErrorRedacted", { length: 1000 }),
  sentAt: timestamp("sentAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => ({
  reminderUnique: uniqueIndex("cr_community_reminder_registration_type_uq").on(t.registrationId, t.reminderType),
  dueIdx: index("cr_community_reminder_due_idx").on(t.status, t.scheduledAt),
  leaseIdx: index("cr_community_reminder_lease_idx").on(t.status, t.leaseExpiresAt),
}));

export const codeReadyCommunityAttendance = mysqlTable(
  "codeReadyCommunityAttendance",
  {
    id: int("id").autoincrement().primaryKey(),
    registrationId: int("registrationId").notNull(),
    state: mysqlEnum("state", [
      "registered",
      "checked_in",
      "attended",
      "no_show",
      "cancelled",
    ])
      .default("registered")
      .notNull(),
    changedByUserId: int("changedByUserId"),
    note: varchar("note", { length: 500 }),
    changedAt: timestamp("changedAt").defaultNow().notNull(),
    participantUserIdAtAttendance: int("participantUserIdAtAttendance"),
    cadreSnapshotAtAttendance: varchar("cadreSnapshotAtAttendance", { length: 128 }),
    cadreOtherSnapshotAtAttendance: varchar("cadreOtherSnapshotAtAttendance", { length: 128 }),
    cadreTaxonomyVersionAtAttendance: varchar("cadreTaxonomyVersionAtAttendance", { length: 32 }),
    countySnapshotAtAttendance: varchar("countySnapshotAtAttendance", { length: 120 }),
    affiliationStatusAtAttendance: mysqlEnum("affiliationStatusAtAttendance", ["not_provided", "not_affiliated", "self_declared"]).default("not_provided").notNull(),
    facilityNameAtAttendance: varchar("facilityNameAtAttendance", { length: 255 }),
    facilityCodeAtAttendance: varchar("facilityCodeAtAttendance", { length: 64 }),
    facilityCountyAtAttendance: varchar("facilityCountyAtAttendance", { length: 120 }),
    kmhflFacilityIdAtAttendance: int("kmhflFacilityIdAtAttendance"),
    affiliationLabelAtAttendance: varchar("affiliationLabelAtAttendance", { length: 255 }),
    attributionSource: mysqlEnum("attributionSource", ["community_registration", "unresolved"]).default("unresolved").notNull(),
    attributionSnapshotAvailability: mysqlEnum("attributionSnapshotAvailability", ["available", "legacy_unavailable"]).default("legacy_unavailable").notNull(),
    attributionSourceId: bigint("attributionSourceId", { mode: "number" }),
    snapshotVersion: varchar("snapshotVersion", { length: 32 }).default("code-ready-profile-v1").notNull(),
    attributedAt: timestamp("attributedAt"),
    attendanceAttributionKey: varchar("attendanceAttributionKey", { length: 128 }),
  },
  t => ({
    registrationUnique: uniqueIndex("cr_community_attendance_reg_uq").on(
      t.registrationId
    ),
    stateIdx: index("cr_community_attendance_state_idx").on(
      t.state,
      t.changedAt
    ),
    attributionKeyUnique: uniqueIndex("cr_community_attendance_attr_key_uq").on(t.attendanceAttributionKey),
  })
);

export const codeReadyCommunityAttendanceHistory = mysqlTable(
  "codeReadyCommunityAttendanceHistory",
  {
    id: int("id").autoincrement().primaryKey(),
    registrationId: int("registrationId").notNull(),
    fromState: varchar("fromState", { length: 32 }),
    toState: varchar("toState", { length: 32 }).notNull(),
    changedByUserId: int("changedByUserId"),
    note: varchar("note", { length: 500 }),
    changedAt: timestamp("changedAt").defaultNow().notNull(),
  },
  t => ({
    registrationIdx: index("cr_community_att_hist_reg_idx").on(
      t.registrationId,
      t.changedAt
    ),
  })
);

/** Attendance-gated community certificate and platform CPD record. */
export const codeReadyCommunityCertificates = mysqlTable(
  "codeReadyCommunityCertificates",
  {
    id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
    registrationId: int("registrationId").notNull(),
    sessionId: int("sessionId").notNull(),
    certificateNumber: varchar("certificateNumber", { length: 120 }).notNull(),
    verificationCode: varchar("verificationCode", { length: 128 }).notNull(),
    downloadTokenHash: varchar("downloadTokenHash", { length: 128 }).notNull(),
    cpdPoints: varchar("cpdPoints", { length: 16 }).notNull().default("1.0"),
    issuedAt: timestamp("issuedAt").defaultNow().notNull(),
    emailedAt: timestamp("emailedAt"),
    revokedAt: timestamp("revokedAt"),
    revokedReason: varchar("revokedReason", { length: 500 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => ({
    registrationUnique: uniqueIndex("cr_community_certificate_registration_uq").on(t.registrationId),
    certificateNumberUnique: uniqueIndex("cr_community_certificate_number_uq").on(t.certificateNumber),
    verificationUnique: uniqueIndex("cr_community_certificate_verification_uq").on(t.verificationCode),
    tokenUnique: uniqueIndex("cr_community_certificate_token_uq").on(t.downloadTokenHash),
    sessionIdx: index("cr_community_certificate_session_idx").on(t.sessionId, t.issuedAt),
  })
);

export const codeReadyCommunityAccountClaims = mysqlTable(
  "codeReadyCommunityAccountClaims",
  {
    id: int("id").autoincrement().primaryKey(),
    registrationId: int("registrationId").notNull(),
    userId: int("userId").notNull(),
    evidenceType: mysqlEnum("evidenceType", ["email", "phone"]).notNull(),
    evidenceValue: varchar("evidenceValue", { length: 320 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => ({
    registrationUnique: uniqueIndex("cr_community_claim_registration_uq").on(
      t.registrationId
    ),
    userIdx: index("cr_community_claim_user_idx").on(t.userId, t.createdAt),
  })
);

export const codeReadyCommunityEmailIdentities = mysqlTable("codeReadyCommunityEmailIdentities", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(), registrationId: int("registrationId").notNull(), identityVersion: int("identityVersion").notNull(), normalizedEmail: varchar("normalizedEmail", { length: 320 }).notNull(), emailHmac: varchar("emailHmac", { length: 128 }).notNull(), verifiedAt: timestamp("verifiedAt").notNull(), deliveryGeneration: int("deliveryGeneration").notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => ({ versionUnique: uniqueIndex("cr_community_email_identity_version_uq").on(t.registrationId, t.identityVersion), generationUnique: uniqueIndex("cr_community_email_identity_generation_uq").on(t.registrationId, t.deliveryGeneration), registrationIdx: index("cr_community_email_identity_registration_idx").on(t.registrationId, t.createdAt) }));

export const codeReadyCommunityEmailIdentityEvents = mysqlTable("codeReadyCommunityEmailIdentityEvents", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(), emailIdentityId: bigint("emailIdentityId", { mode: "number" }).notNull(), eventType: mysqlEnum("eventType", ["verified", "superseded", "revoked", "redaction_approved"]).notNull(), occurredAt: timestamp("occurredAt").notNull(), actorUserId: int("actorUserId"), reason: varchar("reason", { length: 500 }), metadataRedacted: text("metadataRedacted"), createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => ({ identityIdx: index("cr_community_email_identity_event_idx").on(t.emailIdentityId, t.occurredAt) }));

export const codeReadyCommunityEmailVerificationChallenges = mysqlTable("codeReadyCommunityEmailVerificationChallenges", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(), registrationId: int("registrationId").notNull(), emailVersion: int("emailVersion").notNull(), emailHmac: varchar("emailHmac", { length: 128 }).notNull(), tokenHash: varchar("tokenHash", { length: 128 }).notNull(), status: mysqlEnum("status", ["pending", "consumed", "expired", "superseded", "revoked"]).default("pending").notNull(), expiresAt: timestamp("expiresAt").notNull(), consumedAt: timestamp("consumedAt"), requestedIpHmac: varchar("requestedIpHmac", { length: 128 }), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => ({ tokenUnique: uniqueIndex("cr_community_email_challenge_token_uq").on(t.tokenHash), lookupIdx: index("cr_community_email_challenge_lookup_idx").on(t.registrationId, t.emailVersion, t.status), expiryIdx: index("cr_community_email_challenge_expiry_idx").on(t.expiresAt, t.status) }));

export const codeReadyCommunityCalendarMappings = mysqlTable("codeReadyCommunityCalendarMappings", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(), sessionId: int("sessionId").notNull(), mappingVersion: int("mappingVersion").notNull(), isCurrent: int("isCurrent").default(1).notNull(), calendarId: varchar("calendarId", { length: 255 }).notNull(), calendarEventId: varchar("calendarEventId", { length: 255 }).notNull(), expectedMeetCode: varchar("expectedMeetCode", { length: 64 }).notNull(), expectedStartsAt: timestamp("expectedStartsAt").notNull(), expectedEndsAt: timestamp("expectedEndsAt"), verificationStatus: mysqlEnum("verificationStatus", ["pending", "verified", "mismatch", "disabled"]).default("pending").notNull(), verifiedAt: timestamp("verifiedAt"), verifiedByUserId: int("verifiedByUserId"), changedByUserId: int("changedByUserId"), changeReason: varchar("changeReason", { length: 500 }), previousMappingId: bigint("previousMappingId", { mode: "number" }), lastVerifiedEventEtag: varchar("lastVerifiedEventEtag", { length: 255 }), lastErrorCode: varchar("lastErrorCode", { length: 128 }), lastErrorMessageRedacted: varchar("lastErrorMessageRedacted", { length: 1000 }), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => ({ versionUnique: uniqueIndex("cr_community_calendar_mapping_version_uq").on(t.sessionId, t.mappingVersion), currentIdx: index("cr_community_calendar_mapping_current_idx").on(t.sessionId, t.isCurrent) }));

export const codeReadyCommunityCalendarInvitations = mysqlTable("codeReadyCommunityCalendarInvitations", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(), registrationId: int("registrationId").notNull(), sessionId: int("sessionId").notNull(), deliveryGeneration: int("deliveryGeneration").notNull(), emailIdentityId: bigint("emailIdentityId", { mode: "number" }).notNull(), recipientEmailHmac: varchar("recipientEmailHmac", { length: 128 }).notNull(), calendarId: varchar("calendarId", { length: 255 }).notNull(), calendarEventId: varchar("calendarEventId", { length: 255 }).notNull(), mappingId: bigint("mappingId", { mode: "number" }).notNull(), status: mysqlEnum("status", ["pending", "processing", "invited", "confirmed_by_readback", "failed_retryable", "failed_permanent", "blocked_manual_review", "cancelled", "superseded"]).default("pending").notNull(), leaseOwner: varchar("leaseOwner", { length: 128 }), leaseExpiresAt: timestamp("leaseExpiresAt"), lastHeartbeatAt: timestamp("lastHeartbeatAt"), attemptCount: int("attemptCount").default(0).notNull(), nextAttemptAt: timestamp("nextAttemptAt"), providerEventEtag: varchar("providerEventEtag", { length: 255 }), providerAttendeeResponse: varchar("providerAttendeeResponse", { length: 64 }), lastProviderRequestId: varchar("lastProviderRequestId", { length: 255 }), lastErrorCode: varchar("lastErrorCode", { length: 128 }), lastErrorMessageRedacted: varchar("lastErrorMessageRedacted", { length: 1000 }), firstAttemptAt: timestamp("firstAttemptAt"), lastAttemptAt: timestamp("lastAttemptAt"), invitedAt: timestamp("invitedAt"), providerMutationStartedAt: timestamp("providerMutationStartedAt"), providerMutationCompletedAt: timestamp("providerMutationCompletedAt"), providerMutationOutcome: mysqlEnum("providerMutationOutcome", ["not_submitted", "succeeded", "failed", "unknown", "succeeded_after_cancel", "succeeded_after_identity_supersession", "succeeded_after_mapping_change"]), completionDisposition: mysqlEnum("completionDisposition", ["normal", "late_external_success", "late_external_failure", "ambiguous_readback"]), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => ({ deliveryUnique: uniqueIndex("cr_community_calendar_delivery_uq").on(t.registrationId, t.deliveryGeneration), statusIdx: index("cr_community_calendar_delivery_status_idx").on(t.status, t.nextAttemptAt), leaseIdx: index("cr_community_calendar_delivery_lease_idx").on(t.status, t.leaseExpiresAt) }));

export const codeReadyCommunityProviderSideEffects = mysqlTable("codeReadyCommunityProviderSideEffects", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(), deliveryId: bigint("deliveryId", { mode: "number" }).notNull(), registrationId: int("registrationId").notNull(), sessionId: int("sessionId").notNull(), deliveryGeneration: int("deliveryGeneration").notNull(), emailIdentityId: bigint("emailIdentityId", { mode: "number" }).notNull(), mappingId: bigint("mappingId", { mode: "number" }).notNull(), leaseOwnerAtSubmission: varchar("leaseOwnerAtSubmission", { length: 128 }).notNull(), operationKey: varchar("operationKey", { length: 255 }).notNull(), providerRequestId: varchar("providerRequestId", { length: 255 }), submittedAt: timestamp("submittedAt").notNull(), completedAt: timestamp("completedAt"), outcome: mysqlEnum("outcome", ["submitted", "succeeded", "failed", "unknown", "succeeded_after_cancel", "succeeded_after_identity_supersession", "succeeded_after_mapping_change"]).notNull(), reconciliationDeadlineAt: timestamp("reconciliationDeadlineAt"), readbackAttemptCount: int("readbackAttemptCount").default(0).notNull(), readbackConfirmed: int("readbackConfirmed").default(0).notNull(), redactedProviderError: varchar("redactedProviderError", { length: 1000 }), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => ({ operationUnique: uniqueIndex("cr_community_provider_operation_uq").on(t.operationKey), deliveryIdx: index("cr_community_provider_delivery_idx").on(t.deliveryId, t.outcome) }));

export const codeReadyCommunityEmailVerificationOutbox = mysqlTable("codeReadyCommunityEmailVerificationOutbox", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(), challengeId: bigint("challengeId", { mode: "number" }).notNull(), registrationId: int("registrationId").notNull(), recipientEmailHmac: varchar("recipientEmailHmac", { length: 128 }).notNull(), tokenCiphertext: varchar("tokenCiphertext", { length: 512 }).notNull(), templateId: varchar("templateId", { length: 120 }).notNull(), status: mysqlEnum("status", ["pending", "processing", "sent", "failed_retryable", "failed_permanent", "cancelled"]).default("pending").notNull(), leaseOwner: varchar("leaseOwner", { length: 128 }), leaseExpiresAt: timestamp("leaseExpiresAt"), attemptCount: int("attemptCount").default(0).notNull(), nextAttemptAt: timestamp("nextAttemptAt"), providerMessageId: varchar("providerMessageId", { length: 255 }), lastErrorRedacted: varchar("lastErrorRedacted", { length: 1000 }), sentAt: timestamp("sentAt"), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => ({ challengeUnique: uniqueIndex("cr_community_email_outbox_challenge_uq").on(t.challengeId), statusIdx: index("cr_community_email_outbox_status_idx").on(t.status, t.nextAttemptAt), leaseIdx: index("cr_community_email_outbox_lease_idx").on(t.status, t.leaseExpiresAt) }));
