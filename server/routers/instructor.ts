import { eq, and, isNotNull, desc, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  users,
  trainingSchedules,
  trainingAttendance,
  enrollments,
  courses,
  institutionalAccounts,
  instructorQualifications,
  instructorMentorships,
  instructorMentorshipGroups,
  retrospectiveRoleClaims,
} from "../../drizzle/schema";
import { signOffPracticalSkills } from "../certificates";
import { BLS_SKILLS_CHECKLIST_VERSION, evaluateBlsSkills } from "@shared/bls-skills-checklist";
import { notifyMentorshipTierPromoted } from "../lib/cohort-program-notifications";
import { getCompleteFourSteps } from "../lib/complete-four";

/** Helper to compute how many unique learner milestones this instructor has facilitated/assessed. */
export async function getInstructorTaughtCounts(db: any, userId: number) {
  // Phase 2 online simulations: simulationCompetencyPassed = true in online sessions taught by this instructor
  const [p2AttendanceCountRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(trainingAttendance)
    .innerJoin(trainingSchedules, eq(trainingAttendance.trainingScheduleId, trainingSchedules.id))
    .where(
      and(
        eq(trainingSchedules.instructorId, userId),
        eq(trainingSchedules.trainingType, "online"),
        eq(trainingAttendance.simulationCompetencyPassed, true)
      )
    );

  // Phase 2 online simulations: approved retrospective claims in sessions taught by this instructor
  const [p2ClaimCountRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(retrospectiveRoleClaims)
    .innerJoin(trainingSchedules, eq(retrospectiveRoleClaims.trainingScheduleId, trainingSchedules.id))
    .where(
      and(
        eq(trainingSchedules.instructorId, userId),
        eq(retrospectiveRoleClaims.status, "approved")
      )
    );

  const phase2TaughtCount = Number(p2AttendanceCountRow?.count ?? 0) + Number(p2ClaimCountRow?.count ?? 0);

  // Phase 3 hands-on practical assessments: signed off by this instructor
  const [p3SignedCountRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.practicalSkillsSignedOff, true),
        eq(enrollments.practicalSignedOffByUserId, userId)
      )
    );
  const phase3TaughtCount = Number(p3SignedCountRow?.count ?? 0);

  // 1 cohort equivalent = 7 Phase 2 completions + 8 Phase 3 completions
  const cohortsCompleted = Math.min(
    Math.floor(phase2TaughtCount / 7),
    Math.floor(phase3TaughtCount / 8)
  );

  return {
    phase2TaughtCount,
    phase3TaughtCount,
    cohortsCompleted,
  };
}

export const instructorRouter = router({
  /** Certification + platform approval flags for the instructor journey. */
  getStatus: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.userType !== "individual" && ctx.user.role !== "admin") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Instructor portal is available to provider accounts only.",
      });
    }
    const db = await getDb();
    if (!db) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
    }
    const [row] = await db
      .select({
        instructorNumber: users.instructorNumber,
        instructorCertifiedAt: users.instructorCertifiedAt,
        instructorApprovedAt: users.instructorApprovedAt,
        instructorTier: users.instructorTier,
      })
      .from(users)
      .where(eq(users.id, ctx.user.id))
      .limit(1);

    const qualifications = await db
      .select({ programType: instructorQualifications.programType })
      .from(instructorQualifications)
      .where(eq(instructorQualifications.userId, ctx.user.id));

    const [mentorship] = await db
      .select({ id: instructorMentorships.id, mentorUserId: instructorMentorships.mentorUserId })
      .from(instructorMentorships)
      .where(eq(instructorMentorships.menteeUserId, ctx.user.id))
      .limit(1);

    // Dynamic learner-count calculation
    const taughtStats = await getInstructorTaughtCounts(db, ctx.user.id);

    // Retrieve manual mentor confirmed groups
    let confirmedGroupCount = 0;
    if (mentorship) {
      const groups = await db
        .select({ id: instructorMentorshipGroups.id })
        .from(instructorMentorshipGroups)
        .where(eq(instructorMentorshipGroups.mentorshipId, mentorship.id));
      confirmedGroupCount = groups.length;
    }

    // Merge manual and auto-calculated group counts to determine progression
    const effectiveGroupsCompleted = Math.max(taughtStats.cohortsCompleted, confirmedGroupCount);

    // Complete Four is an Instructor prerequisite, not a prerequisite for every provider
    // navigation request. Avoid running its reconciliation/referral queries for ordinary
    // providers. There are currently no approved instructors, so no grandfather migration
    // is needed; future approved instructors must complete both PALS and NRP before access.
    const baseInstructorApproval = Boolean(row?.instructorNumber && row?.instructorCertifiedAt && row?.instructorApprovedAt);
    const completeFour = baseInstructorApproval ? await getCompleteFourSteps(db, ctx.user.id) : null;
    const completedPalsAndNrp = completeFour?.steps.find(step => step.programType === "pals")?.state === "done"
      && completeFour?.steps.find(step => step.programType === "nrp")?.state === "done";

    let currentTier = row?.instructorTier ?? null;

    // Auto-promote from provisional to qualified if they hit 3 cohorts
    if (currentTier === "provisional" && effectiveGroupsCompleted >= 3) {
      await db
        .update(users)
        .set({ instructorTier: "qualified" })
        .where(eq(users.id, ctx.user.id));
      currentTier = "qualified";
      void notifyMentorshipTierPromoted(db, ctx.user.id, "qualified");
    }

    return {
      certified: Boolean(row?.instructorCertifiedAt && row?.instructorNumber),
      instructorNumber: row?.instructorNumber ?? null,
      instructorCertifiedAt: row?.instructorCertifiedAt ?? null,
      approved: Boolean(row?.instructorApprovedAt),
      instructorApprovedAt: row?.instructorApprovedAt ?? null,
      portalUnlocked: Boolean(baseInstructorApproval && completedPalsAndNrp),
      instructorTier: currentTier,
      qualifiedCourses: qualifications.map((q: { programType: string }) => q.programType),
      mentorUserId: mentorship?.mentorUserId ?? null,
      confirmedGroupCount: effectiveGroupsCompleted,
      groupsNeededForQualified: Math.max(0, 3 - effectiveGroupsCompleted),
      phase2TaughtCount: taughtStats.phase2TaughtCount,
      phase3TaughtCount: taughtStats.phase3TaughtCount,
      phase2TaughtRequired: 21,
      phase3TaughtRequired: 24,
      cohortsCompleted: taughtStats.cohortsCompleted,
    };
  }),

  /** B2B sessions where this user is the assigned instructor (`trainingSchedules.instructorId`). */
  getMyAssignments: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.userType !== "individual" && ctx.user.role !== "admin") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Instructor assignments are available to provider accounts only.",
      });
    }
    const db = await getDb();
    if (!db) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
    }

    const [u] = await db
      .select({
        instructorNumber: users.instructorNumber,
        instructorCertifiedAt: users.instructorCertifiedAt,
        instructorApprovedAt: users.instructorApprovedAt,
      })
      .from(users)
      .where(eq(users.id, ctx.user.id))
      .limit(1);

    const eligible =
      u?.instructorNumber &&
      u.instructorCertifiedAt &&
      u.instructorApprovedAt;

    if (!eligible) {
      return { assignments: [] as const, eligible: false as const };
    }

    const rows = await db
      .select({
        id: trainingSchedules.id,
        scheduledDate: trainingSchedules.scheduledDate,
        startTime: trainingSchedules.startTime,
        endTime: trainingSchedules.endTime,
        location: trainingSchedules.location,
        trainingType: trainingSchedules.trainingType,
        status: trainingSchedules.status,
        maxCapacity: trainingSchedules.maxCapacity,
        enrolledCount: trainingSchedules.enrolledCount,
        programType: courses.programType,
        courseTitle: courses.title,
        institutionName: institutionalAccounts.companyName,
        institutionContactName: institutionalAccounts.contactName,
        institutionContactEmail: institutionalAccounts.contactEmail,
        institutionContactPhone: institutionalAccounts.contactPhone,
      })
      .from(trainingSchedules)
      .innerJoin(courses, eq(trainingSchedules.courseId, courses.id))
      .innerJoin(
        institutionalAccounts,
        eq(trainingSchedules.institutionalAccountId, institutionalAccounts.id)
      )
      .where(
        and(eq(trainingSchedules.instructorId, ctx.user.id), isNotNull(trainingSchedules.instructorId))
      );

    const now = Date.now();
    const assignments = [...rows].sort((a, b) => {
      const ta = a.scheduledDate ? new Date(a.scheduledDate).getTime() : 0;
      const tb = b.scheduledDate ? new Date(b.scheduledDate).getTime() : 0;
      const aUp = ta >= now;
      const bUp = tb >= now;
      if (aUp && !bUp) return -1;
      if (!aUp && bUp) return 1;
      if (aUp && bUp) return ta - tb;
      return tb - ta;
    });

    return { assignments, eligible: true as const };
  }),

  // ─────────────────────────────────────────────────────────────────────────
  // Instructor's own view of self-declared Phase 2 sessions
  // (docs/IERP_NERP_PROGRAM_V2_SPEC.md §4.4). Deliberately separate from
  // getMyAssignments above -- that query inner-joins institutionalAccounts,
  // which would silently exclude these sessions entirely (they have
  // institutionalAccountId = null by design, since they're self-service and
  // cross-program, not tied to one institution). Bundles bookings and
  // pending retrospective claims for each session in one call so the
  // instructor's "manage my Phase 2 sessions" view doesn't need N+1 calls.
  // ─────────────────────────────────────────────────────────────────────────
  getMyPhase2Sessions: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

    const sessions = await db
      .select({
        id: trainingSchedules.id,
        courseId: trainingSchedules.courseId,
        courseTitle: courses.title,
        scheduledDate: trainingSchedules.scheduledDate,
        startTime: trainingSchedules.startTime,
        endTime: trainingSchedules.endTime,
        location: trainingSchedules.location,
        status: trainingSchedules.status,
      })
      .from(trainingSchedules)
      .innerJoin(courses, eq(trainingSchedules.courseId, courses.id))
      .where(and(eq(trainingSchedules.instructorId, ctx.user.id), eq(trainingSchedules.trainingType, "online")))
      .orderBy(desc(trainingSchedules.scheduledDate));

    if (sessions.length === 0) return [];

    const scheduleIds = sessions.map((s) => s.id);
    const allBookings = await db
      .select({
        id: trainingAttendance.id,
        trainingScheduleId: trainingAttendance.trainingScheduleId,
        staffMemberId: trainingAttendance.staffMemberId,
        learnerName: users.name,
        simulationRole: trainingAttendance.simulationRole,
        attendanceStatus: trainingAttendance.attendanceStatus,
        simulationCompetencyPassed: trainingAttendance.simulationCompetencyPassed,
      })
      .from(trainingAttendance)
      .innerJoin(users, eq(trainingAttendance.staffMemberId, users.id))
      .where(inArray(trainingAttendance.trainingScheduleId, scheduleIds));

    const pendingClaims = await db
      .select({
        id: retrospectiveRoleClaims.id,
        trainingScheduleId: retrospectiveRoleClaims.trainingScheduleId,
        claimantUserId: retrospectiveRoleClaims.claimantUserId,
        claimantName: users.name,
        role: retrospectiveRoleClaims.role,
        notes: retrospectiveRoleClaims.notes,
      })
      .from(retrospectiveRoleClaims)
      .innerJoin(users, eq(retrospectiveRoleClaims.claimantUserId, users.id))
      .where(and(inArray(retrospectiveRoleClaims.trainingScheduleId, scheduleIds), eq(retrospectiveRoleClaims.status, "pending")));

    return sessions.map((s) => ({
      ...s,
      bookings: allBookings.filter((b) => b.trainingScheduleId === s.id),
      pendingClaims: pendingClaims.filter((c) => c.trainingScheduleId === s.id),
    }));
  }),

  // ─────────────────────────────────────────────────────────────────────────
  // AHA-CERT-1: Roster for a training session — lists enrolled learners with
  // their cognitive completion status and practical sign-off state.
  // ─────────────────────────────────────────────────────────────────────────
  getSessionRoster: protectedProcedure
    .input(z.object({ scheduleId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Only the assigned instructor or an admin may view the roster
      const [schedule] = await db
        .select({ instructorId: trainingSchedules.instructorId, courseId: trainingSchedules.courseId })
        .from(trainingSchedules)
        .where(eq(trainingSchedules.id, input.scheduleId))
        .limit(1);

      if (!schedule) throw new TRPCError({ code: "NOT_FOUND", message: "Training session not found" });
      if (ctx.user.role !== "admin" && schedule.instructorId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You are not the assigned instructor for this session." });
      }

      // Get attendance records for this session
      const attendanceRows = await db
        .select({
          id: trainingAttendance.id,
          staffMemberId: trainingAttendance.staffMemberId,
          attendanceStatus: trainingAttendance.attendanceStatus,
          skillsAssessmentScore: trainingAttendance.skillsAssessmentScore,
          feedback: trainingAttendance.feedback,
          certificateIssued: trainingAttendance.certificateIssued,
        })
        .from(trainingAttendance)
        .where(eq(trainingAttendance.trainingScheduleId, input.scheduleId));

      if (attendanceRows.length === 0) return { roster: [] };

      const staffIds = attendanceRows.map((r) => r.staffMemberId);

      // Get user details for each staff member
      const userRows = await db
        .select({ id: users.id, name: users.name, email: users.email })
        .from(users)
        .where(inArray(users.id, staffIds));

      // Get enrollment records for these users for the course
      const enrollmentRows = await db
        .select({
          id: enrollments.id,
          userId: enrollments.userId,
          programType: enrollments.programType,
          cognitiveModulesComplete: enrollments.cognitiveModulesComplete,
          practicalSkillsSignedOff: enrollments.practicalSkillsSignedOff,
          practicalSignedOffAt: enrollments.practicalSignedOffAt,
          practicalSignedOffByName: enrollments.practicalSignedOffByName,
          paymentStatus: enrollments.paymentStatus,
          fellowshipGrandfathered: enrollments.fellowshipGrandfathered,
        })
        .from(enrollments)
        .where(eq(enrollments.courseId, schedule.courseId))
        .orderBy(desc(enrollments.createdAt));

      // Build roster map
      const enrollmentByUserId = new Map(enrollmentRows.map((e) => [e.userId, e]));
      const userById = new Map(userRows.map((u) => [u.id, u]));

      const roster = attendanceRows.map((att) => {
        const user = userById.get(att.staffMemberId);
        const enrollment = enrollmentByUserId.get(att.staffMemberId);
        return {
          attendanceId: att.id,
          enrollmentId: enrollment?.id ?? null,
          enrollmentProgramType: enrollment?.programType ?? null,
          userId: att.staffMemberId,
          name: user?.name ?? "Unknown",
          email: user?.email ?? null,
          attendanceStatus: att.attendanceStatus,
          skillsAssessmentScore: att.skillsAssessmentScore,
          feedback: att.feedback,
          cognitiveModulesComplete: enrollment?.cognitiveModulesComplete ?? false,
          practicalSkillsSignedOff: enrollment?.practicalSkillsSignedOff ?? false,
          practicalSignedOffAt: enrollment?.practicalSignedOffAt ?? null,
          practicalSignedOffByName: enrollment?.practicalSignedOffByName ?? null,
          certificateIssued: att.certificateIssued,
          paymentStatus: enrollment?.paymentStatus ?? "pending",
          fellowshipGrandfathered: enrollment?.fellowshipGrandfathered ?? false,
        };
      });

      return { roster };
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // BLS: the instructor records the practical skills checklist. A passing record is required before sign-off.
  recordBlsSkillsAssessment: protectedProcedure
    .input(z.object({ enrollmentId: z.number().int().positive(), marks: z.record(z.string(), z.boolean()), notes: z.string().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      const [u] = await db.select({ instructorApprovedAt: users.instructorApprovedAt, role: users.role }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
      if (!u || (!u.instructorApprovedAt && u.role !== "admin")) throw new TRPCError({ code: "FORBIDDEN", message: "Only approved instructors or admins can record a skills assessment." });
      const [e] = await db.select({ programType: enrollments.programType }).from(enrollments).where(eq(enrollments.id, input.enrollmentId)).limit(1);
      if (!e || e.programType !== "bls") throw new TRPCError({ code: "BAD_REQUEST", message: "This checklist is for BLS enrolments only." });
      const result = evaluateBlsSkills(input.marks);
      if (result.unknown.length) throw new TRPCError({ code: "BAD_REQUEST", message: "The checklist is out of date. Reload the page and try again." });
      await db.execute(sql`INSERT INTO bls_skills_assessments (enrollment_id, assessor_id, checklist_version, marks, passed, notes) VALUES (${input.enrollmentId}, ${ctx.user.id}, ${BLS_SKILLS_CHECKLIST_VERSION}, ${JSON.stringify(input.marks)}, ${result.passed ? 1 : 0}, ${input.notes ?? null})`);
      return { passed: result.passed, missing: result.missing };
    }),

  // AHA-CERT-1: Instructor signs off practical skills for a learner.
  // This is the trigger that allows certificate issuance for BLS/ACLS/PALS.
  // ─────────────────────────────────────────────────────────────────────────
  signOffPracticalSkills: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number().int().positive(),
        /** Optional score 0-100 for the skills assessment */
        skillsScore: z.number().int().min(0).max(100).optional(),
        /** Optional notes from the instructor */
        notes: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      // Verify the calling user is an approved instructor or admin
      const [u] = await db
        .select({
          name: users.name,
          instructorApprovedAt: users.instructorApprovedAt,
          role: users.role,
        })
        .from(users)
        .where(eq(users.id, ctx.user.id))
        .limit(1);

      if (!u) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      if (!u.instructorApprovedAt && u.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only approved instructors or admins can sign off practical skills assessments.",
        });
      }

      const instructorName = u.name ?? "Instructor";

      // Perform the sign-off (this will also attempt to issue the certificate)
      const result = await signOffPracticalSkills(input.enrollmentId, ctx.user.id, instructorName);

      if (!result.success) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: result.error ?? "Sign-off failed",
        });
      }

      return {
        success: true,
        certificateIssued: result.certificateIssued,
        message: result.certificateIssued
          ? "Practical skills signed off and certificate issued successfully."
          : "Practical skills signed off. Certificate will be issued once all cognitive modules are also complete.",
      };
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // "Sign off all eligible" — one click instead of clicking through every
  // learner. Reuses the exact same signOffPracticalSkills call (and its
  // eligibility rules) per learner, so no new judgment call is introduced;
  // this is purely a time-saver over the per-learner button. Skips learners
  // who are already signed off or have no resolvable enrollment for this
  // course, same as the individual button already does implicitly.
  // ─────────────────────────────────────────────────────────────────────────
  signOffAllEligible: protectedProcedure
    .input(z.object({ scheduleId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const [schedule] = await db
        .select({ instructorId: trainingSchedules.instructorId, courseId: trainingSchedules.courseId })
        .from(trainingSchedules)
        .where(eq(trainingSchedules.id, input.scheduleId))
        .limit(1);
      if (!schedule) throw new TRPCError({ code: "NOT_FOUND", message: "Training session not found" });

      const [u] = await db
        .select({ name: users.name, instructorApprovedAt: users.instructorApprovedAt, role: users.role })
        .from(users)
        .where(eq(users.id, ctx.user.id))
        .limit(1);
      if (!u) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      if (ctx.user.role !== "admin" && schedule.instructorId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You are not the assigned instructor for this session." });
      }
      if (!u.instructorApprovedAt && u.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only approved instructors or admins can sign off practical skills assessments.",
        });
      }

      const attendanceRows = await db
        .select({ staffMemberId: trainingAttendance.staffMemberId })
        .from(trainingAttendance)
        .where(eq(trainingAttendance.trainingScheduleId, input.scheduleId));

      const enrollmentRows = await db
        .select({
          id: enrollments.id,
          userId: enrollments.userId,
          practicalSkillsSignedOff: enrollments.practicalSkillsSignedOff,
        })
        .from(enrollments)
        .where(eq(enrollments.courseId, schedule.courseId))
        .orderBy(desc(enrollments.createdAt));

      const enrollmentByUserId = new Map(enrollmentRows.map((e) => [e.userId, e]));
      const instructorName = u.name ?? "Instructor";

      let signedCount = 0;
      let certificatesIssuedCount = 0;
      const skipped: { userId: number; reason: string }[] = [];

      for (const att of attendanceRows) {
        const enrollment = enrollmentByUserId.get(att.staffMemberId);
        if (!enrollment) {
          skipped.push({ userId: att.staffMemberId, reason: "No matching enrollment for this course" });
          continue;
        }
        if (enrollment.practicalSkillsSignedOff) {
          continue; // already signed off — not a skip worth reporting, just a no-op
        }
        const result = await signOffPracticalSkills(enrollment.id, ctx.user.id, instructorName);
        if (result.success) {
          signedCount++;
          if (result.certificateIssued) certificatesIssuedCount++;
        } else {
          skipped.push({ userId: att.staffMemberId, reason: result.error ?? "Sign-off failed" });
        }
      }

      return { success: true as const, signedCount, certificatesIssuedCount, skipped };
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // AHA-CERT-1: Update attendance status for a learner in a session
  // ─────────────────────────────────────────────────────────────────────────
  updateAttendance: protectedProcedure
    .input(
      z.object({
        attendanceId: z.number().int().positive(),
        attendanceStatus: z.enum(["registered", "attended", "absent", "cancelled"]),
        skillsAssessmentScore: z.number().int().min(0).max(100).optional(),
        feedback: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const [u] = await db
        .select({ instructorApprovedAt: users.instructorApprovedAt, role: users.role })
        .from(users)
        .where(eq(users.id, ctx.user.id))
        .limit(1);

      if (!u?.instructorApprovedAt && u?.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only approved instructors or admins can update attendance.",
        });
      }

      await db
        .update(trainingAttendance)
        .set({
          attendanceStatus: input.attendanceStatus,
          ...(input.skillsAssessmentScore !== undefined
            ? { skillsAssessmentScore: input.skillsAssessmentScore }
            : {}),
          ...(input.feedback !== undefined ? { feedback: input.feedback } : {}),
        })
        .where(eq(trainingAttendance.id, input.attendanceId));

      return { success: true };
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // MENTORSHIP PATHWAY (CEO decision, 2026-07-21): provisional -> qualified
  // -> lead_instructor. Admin-only to assign a mentor (keeps this a deliberate
  // pairing decision, not self-service). A mentor confirms groups their
  // mentee led independently; 3 confirmed groups auto-promotes the mentee
  // to qualified; 10 mentees taken to qualified auto-promotes the mentor
  // to lead_instructor.
  // ─────────────────────────────────────────────────────────────────────────

  assignMentor: protectedProcedure
    .input(z.object({ menteeUserId: z.number().int().positive(), mentorUserId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only platform admins can assign an instructor mentor." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const existing = await db
        .select({ id: instructorMentorships.id })
        .from(instructorMentorships)
        .where(eq(instructorMentorships.menteeUserId, input.menteeUserId))
        .limit(1);

      if (existing.length > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This instructor already has a mentor assigned for their provisional period." });
      }

      await db.insert(instructorMentorships).values({
        menteeUserId: input.menteeUserId,
        mentorUserId: input.mentorUserId,
      });

      return { success: true };
    }),

  confirmMentorshipGroup: protectedProcedure
    .input(z.object({
      menteeUserId: z.number().int().positive(),
      programType: z.enum(["bls", "acls", "pals", "fellowship", "instructor", "fellowship_diploma", "heartsaver", "nrp"]),
      institutionalAccountId: z.number().int().positive().optional(),
      notes: z.string().max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      const [mentorship] = await db
        .select({ id: instructorMentorships.id, mentorUserId: instructorMentorships.mentorUserId })
        .from(instructorMentorships)
        .where(eq(instructorMentorships.menteeUserId, input.menteeUserId))
        .limit(1);

      if (!mentorship) {
        throw new TRPCError({ code: "NOT_FOUND", message: "This instructor has no mentor assigned." });
      }
      if (mentorship.mentorUserId !== ctx.user.id && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only this instructor's assigned mentor (or an admin) can confirm a group." });
      }

      await db.insert(instructorMentorshipGroups).values({
        mentorshipId: mentorship.id,
        institutionalAccountId: input.institutionalAccountId,
        programType: input.programType,
        confirmedByUserId: ctx.user.id,
        notes: input.notes,
      });

      const groups = await db
        .select({ id: instructorMentorshipGroups.id })
        .from(instructorMentorshipGroups)
        .where(eq(instructorMentorshipGroups.mentorshipId, mentorship.id));

      let promoted = false;
      if (groups.length >= 3) {
        await db
          .update(users)
          .set({ instructorTier: "qualified" })
          .where(and(eq(users.id, input.menteeUserId), eq(users.instructorTier, "provisional")));
        promoted = true;
        void notifyMentorshipTierPromoted(db, input.menteeUserId, "qualified");

        // Lead Instructor check: has this mentor now taken 10 distinct mentees to "qualified"?
        const mentorMentorships = await db
          .select({ menteeUserId: instructorMentorships.menteeUserId })
          .from(instructorMentorships)
          .where(eq(instructorMentorships.mentorUserId, mentorship.mentorUserId));

        let qualifiedMenteeCount = 0;
        for (const m of mentorMentorships) {
          const [menteeUser] = await db
            .select({ instructorTier: users.instructorTier })
            .from(users)
            .where(eq(users.id, m.menteeUserId))
            .limit(1);
          if (menteeUser?.instructorTier === "qualified" || menteeUser?.instructorTier === "lead_instructor") {
            qualifiedMenteeCount++;
          }
        }
        if (qualifiedMenteeCount >= 10) {
          await db
            .update(users)
            .set({ instructorTier: "lead_instructor" })
            .where(and(eq(users.id, mentorship.mentorUserId), eq(users.instructorTier, "qualified")));
          void notifyMentorshipTierPromoted(db, mentorship.mentorUserId, "lead_instructor");
        }
      }

      return { success: true, groupCount: groups.length, promotedToQualified: promoted };
    }),

  /** Bootstrap override (CEO decision, 2026-07-21): for instructors trained
   * directly by the CEO before this system existed, who have no real
   * mentor to log into it. Admin-only, direct tier assignment. */
  setInstructorTierOverride: protectedProcedure
    .input(z.object({ userId: z.number().int().positive(), tier: z.enum(["provisional", "qualified", "lead_instructor"]) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only platform admins can override an instructor's tier." });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

      await db.update(users).set({ instructorTier: input.tier }).where(eq(users.id, input.userId));
      return { success: true };
    }),

  /** For a mentor's own portal view: who they're mentoring and progress toward lead instructor. */
  getMyMentees: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });

    const mentorships = await db
      .select({ id: instructorMentorships.id, menteeUserId: instructorMentorships.menteeUserId })
      .from(instructorMentorships)
      .where(eq(instructorMentorships.mentorUserId, ctx.user.id));

    const result = [];
    for (const m of mentorships) {
      const [mentee] = await db
        .select({ name: users.name, instructorTier: users.instructorTier })
        .from(users)
        .where(eq(users.id, m.menteeUserId))
        .limit(1);

      const groups = await db
        .select({ id: instructorMentorshipGroups.id })
        .from(instructorMentorshipGroups)
        .where(eq(instructorMentorshipGroups.mentorshipId, m.id));

      const taughtStats = await getInstructorTaughtCounts(db, m.menteeUserId);
      const effectiveGroupsCompleted = Math.max(taughtStats.cohortsCompleted, groups.length);

      result.push({
        menteeUserId: m.menteeUserId,
        menteeName: mentee?.name ?? "Unknown",
        instructorTier: mentee?.instructorTier ?? null,
        confirmedGroupCount: effectiveGroupsCompleted,
        phase2TaughtCount: taughtStats.phase2TaughtCount,
        phase3TaughtCount: taughtStats.phase3TaughtCount,
        cohortsCompleted: taughtStats.cohortsCompleted,
      });
    }
    return result;
  }),
});
