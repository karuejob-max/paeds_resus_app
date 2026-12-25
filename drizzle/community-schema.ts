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
    attributionSource: mysqlEnum("attributionSource", ["community_registration", "unresolved"]).default("community_registration").notNull(),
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
