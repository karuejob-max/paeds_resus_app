import { z } from "zod";
import {
  hasUsableModuleContent,
  splitModuleHtmlIntoSections,
  moduleSectionsStale,
} from "../../shared/split-module-html-sections";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { isAhaProgramType, assertAhaAccess } from "../lib/aha-access";
import { getIerpInternProfile, getIerpInternProfileAccessMessage, getIerpPaymentAccessForUser, isIerpInternProfileReady } from "../lib/ierp-program-state";
import { eq, and, desc, sql } from "drizzle-orm";
import { CAPSTONE_PASS_PERCENT } from "@shared/capstone-passmark";
import { invokeLLM } from "../_core/llm";
import {
  courses,
  modules,
  moduleSections,
  quizzes,
  quizQuestions,
  userProgress,
  enrollments,
} from "../../drizzle/schema";
import { ensurePalsAhaCatalog } from "../lib/ensure-pals-aha-catalog";
import { ensurePals2025Content } from "../lib/ensure-pals-2025-content";
import { ensureSeriouslyIllChildFellowshipCatalog } from "../lib/ensure-seriously-ill-child-fellowship-catalog";
import {
  ensurePaediatricSepticShockCatalog,
  getPaediatricSepticShockCourseId,
} from "../lib/ensure-paediatric-septic-shock-catalog";
import { ensureInstructorCourseCatalog } from "../lib/ensure-instructor-course-catalog";
import { ensureInstitutionalLifeSupportCatalog } from "../lib/ensure-institutional-life-support-catalog";
import {
  ensureIntubationSampleCourseCatalog,
  getIntubationSampleCourseId,
} from "../lib/ensure-intubation-sample-course-catalog";
import {
  issueCertificateForEnrollmentIfEligible,
  markAhaCognitiveComplete,
  markIlsCognitiveComplete,
} from "../certificates";
import { ensureBlsCatalog, ensureAclsCatalog } from "../lib/ensure-bls-acls-catalog";
import {
  getBlsModuleDefinitionForCourse,
  getBlsV2Audience,
  isBlsCourseShapeStale,
} from "../lib/bls-course-versions";
import { resolvePinnedBlsCourse } from "../lib/resolve-enrollment-course";
import { fellowshipSimulations } from "../../drizzle/schema";
import { ensureHeartsaverCatalog } from "../lib/ensure-heartsaver-catalog";
import {
  resolveAhaCourseAnchor,
  type AhaAnchorProgramType,
} from "../lib/resolve-aha-course-anchor";
import {
  isMicroCourseEnrollmentId,
  syncMicroCourseEnrollmentProgress,
} from "../lib/sync-micro-course-enrollment-progress";
import {
  assertMicrocourseCompletionAllowed,
  computeQuizScoreFromDb,
  getAhaCourseExamState,
  getMicrocourseExamState,
  loadSummativeQuestionBank,
} from "../lib/microcourse-exam-gate";
import {
  MICROCOURSE_SUMMATIVE_PASS_PERCENT,
  canAttemptSummative,
  dedupeQuizRowsByStem,
  examKindFromQuizTitle,
  shuffleQuestionIndices,
  shuffleQuestionsDisplayOptions,
  summativePassed,
} from "../../shared/microcourse-exam-policy";
import { formatSummativeForbiddenMessage } from "../../shared/summative-retry-display";
import { parseFellowshipScenarioData } from "../../shared/fellowship-simulation-scenario";
import { parseStoredQuizCorrectAnswer } from "../../shared/quiz-answer-contract";
import { TRPCError } from "@trpc/server";
import { trackEvent } from "../services/analytics.service";

const SUMMATIVE_IDEMPOTENT_WINDOW_MS = 30_000;

const SEEDED_COURSES = new Set<string>();
let blsCatalogSyncPromise: Promise<void> | null = null;

async function getProgramTypeForModule(
  db: any,
  moduleId: number
): Promise<string | null> {
  const moduleRows = await db
    .select({ courseId: modules.courseId })
    .from(modules)
    .where(eq(modules.id, moduleId))
    .limit(1);
  const courseId = moduleRows[0]?.courseId;
  if (!courseId) return null;
  const courseRows = await db
    .select({ programType: courses.programType })
    .from(courses)
    .where(eq(courses.id, courseId))
    .limit(1);
  return courseRows[0]?.programType ?? null;
}

async function getProgramTypeForQuiz(
  db: any,
  quizId: number
): Promise<string | null> {
  const quizRows = await db
    .select({ moduleId: quizzes.moduleId })
    .from(quizzes)
    .where(eq(quizzes.id, quizId))
    .limit(1);
  const moduleId = Number(quizRows[0]?.moduleId ?? 0);
  return moduleId > 0 ? getProgramTypeForModule(db, moduleId) : null;
}

async function assertAhaCognitiveAccess(
  db: any,
  userId: number | undefined,
  programType: string | null | undefined,
  pathway?: "ierp",
  mode: "read" | "write" = "write",
) {
  if (!isAhaProgramType(programType)) return;
  if (!userId) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Sign in and complete payment, redeem an access code, or enter through the relevant approved pathway before opening AHA course content." });
  }
  // An active IERP enrollment owns BLS/ACLS cognitive access. Infer it here
  // for every player request, not only the first route load, so module content,
  // quizzes, and summative exams cannot fall back to standalone AHA pricing.
  const ierpPayment = await getIerpPaymentAccessForUser(db, userId);
  if (mode === "write" && ierpPayment && (programType === "bls" || programType === "acls" || pathway === "ierp")) {
    const profile = await getIerpInternProfile(db, userId);
    const profileMessage = getIerpInternProfileAccessMessage(profile);
    if (!isIerpInternProfileReady(profile) || profileMessage) {
      throw new TRPCError({ code: "FORBIDDEN", message: profileMessage ?? "Complete your IERP Intern Profile before starting coursework." });
    }
    if (ierpPayment.cognitiveAccessLocked) {
      throw new TRPCError({ code: "FORBIDDEN", message: "IERP cognitive access opens once your first instalment (from KES 2,500) is paid." });
    }
    return;
  }
  await assertAhaAccess(db, userId, programType, mode);
}

async function assertCourseEnrollmentAccess(
  db: any,
  userId: number | undefined,
  courseId: number,
  programType: string | null | undefined
) {
  if (isAhaProgramType(programType)) {
    await assertAhaCognitiveAccess(db, userId, programType, undefined, "read");
    return;
  }
  if (!userId) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Sign in and complete an approved enrollment before opening course content.",
    });
  }
  const rows = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, userId),
        eq(enrollments.courseId, courseId),
        eq(enrollments.paymentStatus, "completed")
      )
    )
    .limit(1);
  if (!rows.length) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Complete payment or redeem an approved access grant before opening this course.",
    });
  }
}

function synchronizeBlsCatalog(db: any): Promise<void> {
  if (!blsCatalogSyncPromise) {
    blsCatalogSyncPromise = ensureBlsCatalog(db).finally(() => {
      blsCatalogSyncPromise = null;
    });
  }
  return blsCatalogSyncPromise;
}

function answersArrayToMap(
  answers: { questionId: number; answer: string }[]
): Record<number, string> {
  const map: Record<number, string> = {};
  for (const a of answers) {
    map[a.questionId] = a.answer;
  }
  return map;
}

function scheduleMicroEnrollmentProgressSync(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  userId: number,
  enrollmentId: number
) {
  void syncMicroCourseEnrollmentProgress(db as any, userId, enrollmentId).catch(
    err => {
      console.error(
        "[learning.recordQuizAttempt] syncMicroCourseEnrollmentProgress",
        err
      );
    }
  );
}

const ILS_USES_STANDARD_PATHWAY_MESSAGE =
  "Institutional Life Support providers learn on the standard BLS then ACLS pathway. Open the course hub (/aha-courses) to continue: BLS cognitive, ACLS prework and self-assessment, ACLS Phase 2 simulations, then combined Phase 3 hands-on simulations and final assessments.";

export const learningRouter = router({
  // Get all courses
  getSepticShockCourseMeta: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { courseId: null as number | null };
    try {
      await ensurePaediatricSepticShockCatalog(db);
      const id = await getPaediatricSepticShockCourseId(db);
      return { courseId: id };
    } catch (e) {
      console.error("[learning.getSepticShockCourseMeta]", e);
      return { courseId: null };
    }
  }),

  getIntubationSampleCourseMeta: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { courseId: null as number | null };
    try {
      await ensureIntubationSampleCourseCatalog(db);
      const id = await getIntubationSampleCourseId(db);
      return { courseId: id };
    } catch (e) {
      console.error("[learning.getIntubationSampleCourseMeta]", e);
      return { courseId: null };
    }
  }),

  getCourses: publicProcedure
    .input(
      z.object({
        programType: z.string().optional(),
        level: z.string().optional(),
        /** When set (e.g. PALS micro-course), only this catalog row is returned. */
        courseId: z.number().optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      if (input.programType) {
        const pt = input.programType as
          | "bls"
          | "acls"
          | "pals"
          | "fellowship"
          | "instructor"
          | "paeds_resus_ils";
        let rows = await (db as any)
          .select()
          .from(courses)
          .where(eq(courses.programType, pt))
          .orderBy(courses.order);
        if (pt === "pals") {
          try {
            await ensurePaediatricSepticShockCatalog(db);
            await ensurePalsAhaCatalog(db);
            rows = await (db as any)
              .select()
              .from(courses)
              .where(eq(courses.programType, pt))
              .orderBy(courses.order);
          } catch (e) {
            console.error(
              "[learning.getCourses] ensure PALS catalog failed:",
              e
            );
          }
        }
        if (pt === "fellowship") {
          try {
            await ensureSeriouslyIllChildFellowshipCatalog(db);
            rows = await (db as any)
              .select()
              .from(courses)
              .where(eq(courses.programType, pt))
              .orderBy(courses.order);
          } catch (e) {
            console.error(
              "[learning.getCourses] ensure fellowship catalog failed:",
              e
            );
          }
        }
        if (input.courseId != null) {
          rows = rows.filter((r: { id: number }) => r.id === input.courseId);
        }
        if (pt === "paeds_resus_ils") {
          try {
            await ensureInstitutionalLifeSupportCatalog(db);
            rows = await (db as any)
              .select()
              .from(courses)
              .where(eq(courses.programType, pt))
              .orderBy(courses.order);
          } catch (e) {
            console.error(
              "[learning.getCourses] ensure Institutional Life Support catalog failed:",
              e
            );
          }
        }
        if (pt === "instructor" && rows.length === 0) {
          try {
            await ensureInstructorCourseCatalog(db);
            rows = await (db as any)
              .select()
              .from(courses)
              .where(eq(courses.programType, pt))
              .orderBy(courses.order);
          } catch (e) {
            console.error(
              "[learning.getCourses] ensure Instructor catalog failed:",
              e
            );
          }
        }
        return rows;
      }
      return (db as any).select().from(courses).orderBy(courses.order);
    }),

  /** Canonical AHA catalog row (most modules) for BLS / ACLS / PALS / Heartsaver. */
  getAhaCourseAnchor: publicProcedure
    .input(
      z.object({
        programType: z.enum([
          "bls",
          "acls",
          "pals",
          "heartsaver",
          "nrp",
          "instructor",
        ]),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      return resolveAhaCourseAnchor(
        db,
        input.programType as AhaAnchorProgramType
      );
    }),

  // Get course details with modules
  getCourseDetails: publicProcedure
    .input(
      z.object({
        courseId: z.number(),
        /** When the URL has a stale numeric id (e.g. /micro-course/1), resolve the real row. */
        programType: z
          .enum([
            "bls",
            "acls",
            "pals",
            "heartsaver",
            "nrp",
            "instructor",
            "paeds_resus_ils",
          ])
          .optional(),
        pathway: z.enum(["ierp"]).optional(),
        /** BLS: read the curriculum version this enrollment belongs to. */
        enrollmentId: z.number().int().positive().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Course catalogue is temporarily unavailable." });
      }

      let courseRow: typeof courses.$inferSelect | null = null;

      // AHA enrollments historically stored numeric course ids from several catalog
      // generations. A valid legacy row can still have the same programType, so merely
      // checking that the id exists is not enough: it can select a row with no usable
      // learner content and surface the misleading "Content Not Found" state. Resolve
      // without seeding on the read path; the URL slug remains the source of truth for
      // the learner's course identity. Catalog repair is handled below only when the
      // selected row is missing/stale, preserving the non-blocking first-paint branch.
      if (input.programType && input.programType !== "paeds_resus_ils") {
        courseRow = await resolveAhaCourseAnchor(db, input.programType as AhaAnchorProgramType, {
          skipEnsure: true,
        });
      }

      if (input.programType && (!input.courseId || input.courseId <= 0)) {
        if (input.programType === "paeds_resus_ils") {
          await ensureInstitutionalLifeSupportCatalog(db);
          const ilsRows = await (db as any)
            .select()
            .from(courses)
            .where(eq(courses.programType, "paeds_resus_ils"))
            .orderBy(courses.order)
            .limit(1);
          courseRow = ilsRows[0] ?? null;
        } else {
          courseRow = await resolveAhaCourseAnchor(db, input.programType, { skipEnsure: true });
        }
      }

      if (!courseRow && input.courseId > 0) {
        const byId = await (db as any)
          .select()
          .from(courses)
          .where(eq(courses.id, input.courseId))
          .limit(1);

        if (byId.length) {
          const row = byId[0];
          const pt = input.programType;
          if (!pt || row.programType === pt) {
            courseRow = row;
          }
        }
      }

      if (!courseRow && input.programType) {
        if (input.programType === "paeds_resus_ils") {
          await ensureInstitutionalLifeSupportCatalog(db);
          const ilsRows = await (db as any)
            .select()
            .from(courses)
            .where(eq(courses.programType, "paeds_resus_ils"))
            .orderBy(courses.order)
            .limit(1);
          courseRow = ilsRows[0] ?? null;
        } else {
          courseRow = await resolveAhaCourseAnchor(db, input.programType, { skipEnsure: true });
        }
      }

      // BLS has more than one curriculum version. A learner keeps reading the course
      // their enrollment points at (their modules, progress and exam), whichever
      // version is the current default for new learners.
      if (input.programType === "bls" && ctx.user?.id && getBlsV2Audience() !== "everyone") {
        const pinned = await resolvePinnedBlsCourse(db, {
          userId: ctx.user.id,
          enrollmentId: input.enrollmentId,
        });
        if (pinned) courseRow = pinned;
      }

      if (!courseRow) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `${input.programType?.toUpperCase() ?? "AHA"} course catalogue entry was not found. Please refresh and try again.`,
        });
      }

      const pt = courseRow.programType as string;
      await assertCourseEnrollmentAccess(db, ctx.user?.id, courseRow.id, pt);
      if (pt === "paeds_resus_ils") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: ILS_USES_STANDARD_PATHWAY_MESSAGE,
        });
      }
      let blsCatalogStale = false;
      let blsModuleCount = 0;
      if (pt === "bls") {
        const blsModuleRows = await (db as any)
          .select({ order: modules.order, title: modules.title })
          .from(modules)
          .where(eq(modules.courseId, courseRow.id))
          .orderBy(modules.order);
        blsModuleCount = blsModuleRows.length;
        blsCatalogStale = isBlsCourseShapeStale(courseRow, blsModuleRows);
      }

      if (pt === "bls") {
        if (blsModuleCount > 0) {
          // Existing learner content is usable, including on a cold server
          // instance. Never make first paint wait for the full sequential
          // catalogue repair; repair asynchronously for subsequent loads.
          if (!SEEDED_COURSES.has(pt) || blsCatalogStale) {
            void synchronizeBlsCatalog(db)
              .then(() => SEEDED_COURSES.add(pt))
              .catch(error =>
                console.error("[learning.getCourseDetails] BLS background sync:", error)
              );
          }
        } else {
          // A row with no modules cannot render any coursework. This is the
          // only BLS read path that waits for provisioning to create content.
          await synchronizeBlsCatalog(db);
          SEEDED_COURSES.add(pt);
          // The seeder maintains the current (v2) row; serve it instead of the empty row.
          courseRow =
            (await resolveAhaCourseAnchor(db, "bls", { skipEnsure: true })) ?? courseRow;
        }
      } else if (pt && !SEEDED_COURSES.has(pt)) {
        // Non-BLS catalog provisioning retains its existing behavior. BLS is
        // handled above because its completed-course read path must stay fast.
        if (pt === "acls") {
          await ensureAclsCatalog(db);
        } else if (pt === "heartsaver") {
          await ensureHeartsaverCatalog(db);
        } else if (pt === "pals") {
          await ensurePalsAhaCatalog(db);
          try {
            await ensurePals2025Content(db);
          } catch (e) {
            console.error(
              "[learning.getCourseDetails] ensure PALS 2025 content:",
              e
            );
          }
        } else if (pt === "nrp") {
          const { ensureNrpCatalog } = await import(
            "../lib/ensure-nrp-catalog"
          );
          await ensureNrpCatalog(db);
        } else if (pt === "instructor") {
          const { ensureInstructorCourseCatalog } = await import(
            "../lib/ensure-instructor-course-catalog"
          );
          await ensureInstructorCourseCatalog(db);
        } else if (pt === "paeds_resus_ils") {
          await ensureInstitutionalLifeSupportCatalog(db);
        }
        SEEDED_COURSES.add(pt);
      }

      const courseModules = await (db as any)
        .select()
        .from(modules)
        .where(eq(modules.courseId, courseRow.id))
        .orderBy(modules.order);

      return {
        ...courseRow,
        modules: courseModules,
      };
    }),

  // Get module content with sections and quizzes
  getModuleContent: publicProcedure
    .input(z.object({ moduleId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });
      let module = await (db as any)
        .select()
        .from(modules)
        .where(eq(modules.id, input.moduleId))
        .limit(1);

      if (!module.length) {
        throw new Error("Module not found");
      }

      const moduleCourse = await (db as any)
        .select({ programType: courses.programType })
        .from(courses)
        .where(eq(courses.id, module[0].courseId))
        .limit(1);
      await assertCourseEnrollmentAccess(
        db,
        ctx.user?.id,
        module[0].courseId,
        moduleCourse[0]?.programType
      );
      if (moduleCourse[0]?.programType === "paeds_resus_ils") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: ILS_USES_STANDARD_PATHWAY_MESSAGE,
        });
      }

      // Fetch sections for this module
      let sections = await (db as any)
        .select()
        .from(moduleSections)
        .where(eq(moduleSections.moduleId, input.moduleId))
        .orderBy(moduleSections.order);

      // Production can contain a legacy BLS row with quizzes but no lesson body.
      // Repair the catalog once before returning a blank learner experience.
      if (!hasUsableModuleContent(module[0].content, sections)) {
        const courseRow = await (db as any)
          .select({ programType: courses.programType, title: courses.title })
          .from(courses)
          .where(eq(courses.id, module[0].courseId))
          .limit(1);
        if (courseRow[0]?.programType === "bls") {
          const definition = getBlsModuleDefinitionForCourse(courseRow[0], module[0].order);
          if (definition?.sections.length) {
            // Return source content immediately even when the deployed DB seed is
            // stale. The background sync repairs the database for subsequent loads.
            sections = definition.sections.map((section, index) => ({
              id: index + 1,
              moduleId: input.moduleId,
              title: section.title,
              content: section.content,
              order: section.order,
            }));
            void synchronizeBlsCatalog(db).catch(error => {
              console.error(
                "[learning.getModuleContent] BLS background sync:",
                error
              );
            });
          } else {
            await synchronizeBlsCatalog(db);
            module = await (db as any)
              .select()
              .from(modules)
              .where(eq(modules.id, input.moduleId))
              .limit(1);
            if (!module.length) {
              throw new Error(
                "Module no longer exists after BLS catalog repair"
              );
            }
            sections = await (db as any)
              .select()
              .from(moduleSections)
              .where(eq(moduleSections.moduleId, input.moduleId))
              .orderBy(moduleSections.order);
          }
        }
      }

      const moduleHtml = String(module[0].content ?? "");
      if (moduleSectionsStale(moduleHtml, sections)) {
        sections = splitModuleHtmlIntoSections(moduleHtml).map(
          (section, index) => ({
            id: index + 1,
            moduleId: input.moduleId,
            title: section.title,
            content: section.content,
            order: section.order,
          })
        );
      }

      const moduleQuizzes = await (db as any)
        .select()
        .from(quizzes)
        .where(eq(quizzes.moduleId, input.moduleId))
        .orderBy(quizzes.order);

      const mapQuizQuestions = async (quiz: { id: number; title?: string }) => {
        const raw = await (db as any)
          .select()
          .from(quizQuestions)
          .where(eq(quizQuestions.quizId, quiz.id))
          .orderBy(quizQuestions.order);
        const questions = dedupeQuizRowsByStem(
          raw.map((q: Record<string, unknown>) => {
            let options: string[] = [];
            if (q.options) {
              try {
                const parsed = JSON.parse(q.options as string);
                options = Array.isArray(parsed) ? parsed : [];
              } catch {
                options = [];
              }
            }
            const kind = examKindFromQuizTitle(quiz.title as string);
            const base = { ...q, question: String(q.question ?? ""), options };
            if (kind === "summative") {
              const {
                correctAnswer: _omitAnswer,
                explanation: _omitExplanation,
                ...withoutAnswer
              } = base as Record<string, unknown>;
              return withoutAnswer;
            }
            const { explanation: _omitExplanation, ...withoutRationale } =
              base as Record<string, unknown>;
            return withoutRationale;
          }) as { id?: number; question: string }[]
        );
        return { ...quiz, questions };
      };

      const quizzesWithQuestions = await Promise.all(
        moduleQuizzes.map(mapQuizQuestions)
      );

      return {
        ...module[0],
        sections,
        quizzes: quizzesWithQuestions,
      };
    }),

  // Get quiz questions only for an authorized course learner.
  getQuizQuestions: protectedProcedure
    .input(z.object({ quizId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      const quizRows = await (db as any)
        .select({ moduleId: quizzes.moduleId })
        .from(quizzes)
        .where(eq(quizzes.id, input.quizId))
        .limit(1);
      const moduleId = Number(quizRows[0]?.moduleId ?? 0);
      const moduleRows = await (db as any)
        .select({ courseId: modules.courseId })
        .from(modules)
        .where(eq(modules.id, moduleId))
        .limit(1);
      const courseId = Number(moduleRows[0]?.courseId ?? 0);
      if (!courseId) throw new TRPCError({ code: "NOT_FOUND", message: "Quiz course not found" });
      await assertCourseEnrollmentAccess(
        db,
        ctx.user.id,
        courseId,
        await getProgramTypeForQuiz(db, input.quizId)
      );
      const rows = await (db as any)
        .select()
        .from(quizQuestions)
        .where(eq(quizQuestions.quizId, input.quizId))
        .orderBy(quizQuestions.order);
      return rows.map((row: Record<string, unknown>) => {
        const { correctAnswer: _correctAnswer, explanation: _explanation, ...safe } = row;
        return safe;
      });
    }),

  // Enroll in course
  enrollCourse: protectedProcedure
    .input(z.object({ courseId: z.number(), programType: z.string() }))
    .mutation(async () => {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Direct free enrollment is disabled. Use the server-priced checkout or an approved access grant.",
      });
    }),

  // Get user progress
  getUserProgress: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      const progress = await (db as any)
        .select()
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.enrollmentId, input.courseId)
          )
        );

      return progress;
    }),

  getMicroCourseExamState: protectedProcedure
    .input(z.object({ enrollmentId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return null;
      if (
        await isMicroCourseEnrollmentId(
          db as any,
          input.enrollmentId,
          ctx.user.id
        )
      ) {
        return getMicrocourseExamState(
          db as any,
          ctx.user.id,
          input.enrollmentId
        );
      }
      return getAhaCourseExamState(db as any, ctx.user.id, input.enrollmentId);
    }),

  getFellowshipSimulation: protectedProcedure
    .input(
      z.object({
        courseId: z.string(),
        level: z.enum(["foundational", "advanced"]),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });

      const [simulation] = await db
        .select()
        .from(fellowshipSimulations)
        .where(
          and(
            eq(fellowshipSimulations.courseId, input.courseId),
            eq(fellowshipSimulations.level, input.level)
          )
        )
        .limit(1);

      if (!simulation) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Fellowship simulation not found",
        });
      }

      const scenarioData = parseFellowshipScenarioData(simulation.scenarioData);
      if (Object.keys(scenarioData.pages).length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Fellowship simulation scenario has no steps",
        });
      }

      return {
        ...simulation,
        scenarioData,
      };
    }),

  getSummativeExamQuestions: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number(),
        summativeQuizId: z.number(),
        shuffleSeed: z.number().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });

      await assertAhaCognitiveAccess(
        db,
        ctx.user.id,
        await getProgramTypeForQuiz(db, input.summativeQuizId)
      );

      const isMicro = await isMicroCourseEnrollmentId(
        db as any,
        input.enrollmentId,
        ctx.user.id
      );
      const state = isMicro
        ? await getMicrocourseExamState(
            db as any,
            ctx.user.id,
            input.enrollmentId
          )
        : await getAhaCourseExamState(
            db as any,
            ctx.user.id,
            input.enrollmentId
          );

      if (!state) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enrollment not found for summative exam",
        });
      }
      if (
        state.summativeQuizId &&
        state.summativeQuizId !== input.summativeQuizId
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid summative quiz for this course",
        });
      }
      const bank = dedupeQuizRowsByStem(
        await loadSummativeQuestionBank(db as any, input.summativeQuizId)
      );
      const sessionSeed = input.shuffleSeed ?? Date.now();
      const order = shuffleQuestionIndices(bank.length, sessionSeed);
      const ordered = order.map(i => bank[i]!);
      const withShuffledOptions = shuffleQuestionsDisplayOptions(
        ordered,
        sessionSeed
      );
      return {
        questions: withShuffledOptions,
        passPercent: MICROCOURSE_SUMMATIVE_PASS_PERCENT,
      };
    }),

  recordQuizAttempt: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number(),
        quizId: z.number(),
        answers: z.array(
          z.object({
            questionId: z.number(),
            answer: z.string(),
          })
        ),
        shuffleSeed: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });

      const quizMeta = await (db as any)
        .select({
          passingScore: quizzes.passingScore,
          title: quizzes.title,
          moduleId: quizzes.moduleId,
        })
        .from(quizzes)
        .where(eq(quizzes.id, input.quizId))
        .limit(1);
      const quizTitle = quizMeta[0]?.title as string | undefined;
      const examKind = examKindFromQuizTitle(quizTitle);
      const moduleId = Number(quizMeta[0]?.moduleId ?? 0);
      const quizPassingScore = Number(quizMeta[0]?.passingScore ?? 70);
      if (moduleId > 0) {
        await assertAhaCognitiveAccess(
          db,
          ctx.user.id,
          await getProgramTypeForModule(db, moduleId)
        );
      }
      const answersMap = answersArrayToMap(input.answers);

      const isMicro = await isMicroCourseEnrollmentId(
        db as any,
        input.enrollmentId,
        ctx.user.id
      );
      const state = isMicro
        ? await getMicrocourseExamState(
            db as any,
            ctx.user.id,
            input.enrollmentId
          )
        : await getAhaCourseExamState(
            db as any,
            ctx.user.id,
            input.enrollmentId
          );

      if (!state) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enrollment not found for quiz attempt",
        });
      }

      if (examKind === "summative") {
        if (state.summativeQuizId && state.summativeQuizId !== input.quizId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid quiz for this course",
          });
        }
      } else if (examKind === "diagnostic") {
        if (state.diagnosticQuizId && state.diagnosticQuizId !== input.quizId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid diagnostic quiz for this course",
          });
        }
      }

      const existing = await (db as any)
        .select()
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.enrollmentId, input.enrollmentId),
            eq(userProgress.moduleId, moduleId),
            eq(userProgress.quizId, input.quizId)
          )
        );

      const existingRow = existing?.[0] as
        | {
            id: number;
            score?: number | null;
            attempts?: number;
            completedAt?: Date | null;
            updatedAt?: Date | null;
          }
        | undefined;

      if (examKind === "diagnostic") {
        const graded = await computeQuizScoreFromDb(
          db as any,
          input.quizId,
          answersMap
        );
        if (existingRow?.completedAt) {
          scheduleMicroEnrollmentProgressSync(
            db as any,
            ctx.user.id,
            input.enrollmentId
          );
          return {
            success: true,
            score: existingRow.score ?? graded.score,
            passed: true,
            passingScore: 0,
            examKind: "diagnostic" as const,
            noRetake: true,
            alreadyCompleted: true,
            questionResults: graded.questionResults,
          };
        }
        const now = new Date();
        if (existingRow) {
          await (db as any)
            .update(userProgress)
            .set({
              score: graded.score,
              attempts: 1,
              status: "completed",
              completedAt: now,
              updatedAt: now,
            })
            .where(eq(userProgress.id, existingRow.id));
        } else {
          await (db as any).insert(userProgress).values({
            userId: ctx.user.id,
            enrollmentId: input.enrollmentId,
            moduleId,
            quizId: input.quizId,
            score: graded.score,
            attempts: 1,
            status: "completed",
            completedAt: now,
            createdAt: now,
            updatedAt: now,
          });
        }
        scheduleMicroEnrollmentProgressSync(
          db as any,
          ctx.user.id,
          input.enrollmentId
        );
        return {
          success: true,
          score: graded.score,
          passed: true,
          passingScore: 0,
          examKind: "diagnostic" as const,
          noRetake: true,
          questionResults: graded.questionResults,
        };
      }

      let passingScore = Math.min(100, Math.max(0, quizPassingScore));
      let score = 0;
      let questionResults:
        | Awaited<ReturnType<typeof computeQuizScoreFromDb>>["questionResults"]
        | undefined;
      let progressRow = existingRow;

      if (examKind === "summative") {
        passingScore = MICROCOURSE_SUMMATIVE_PASS_PERCENT;

        if (progressRow && summativePassed(progressRow.score)) {
          const graded = await computeQuizScoreFromDb(
            db as any,
            input.quizId,
            answersMap
          );
          if (isMicro) {
            scheduleMicroEnrollmentProgressSync(
              db as any,
              ctx.user.id,
              input.enrollmentId
            );
          }
          return {
            success: true,
            score: progressRow.score ?? graded.score,
            passed: true,
            passingScore,
            examKind: "summative" as const,
            questionResults: graded.questionResults,
            alreadyCompleted: true,
          };
        }

        if (progressRow?.updatedAt && (progressRow.attempts ?? 0) > 0) {
          const elapsed =
            Date.now() - new Date(progressRow.updatedAt).getTime();
          if (elapsed < SUMMATIVE_IDEMPOTENT_WINDOW_MS) {
            const graded = await computeQuizScoreFromDb(
              db as any,
              input.quizId,
              answersMap
            );
            const replayScore = progressRow.score ?? graded.score;
            return {
              success: true,
              score: replayScore,
              passed: summativePassed(replayScore),
              passingScore,
              examKind: "summative" as const,
              questionResults: graded.questionResults,
              idempotentReplay: true,
            };
          }
        }

        const retry = canAttemptSummative({
          attempts: progressRow?.attempts ?? 0,
          lastAttemptAt:
            progressRow?.updatedAt ?? progressRow?.completedAt ?? null,
        });
        if (!retry.allowed) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: formatSummativeForbiddenMessage({
              attempts: progressRow?.attempts ?? 0,
              maxAttempts: state.summativeMaxAttempts,
              blockKind: retry.blockKind,
              retryAvailableAt: retry.retryAvailableAt ?? null,
            }),
          });
        }

        const graded = await computeQuizScoreFromDb(
          db as any,
          input.quizId,
          answersMap
        );
        score = graded.score;
        questionResults = graded.questionResults;
      } else {
        const graded = await computeQuizScoreFromDb(
          db as any,
          input.quizId,
          answersMap
        );
        score = graded.score;
        questionResults = graded.questionResults;
      }

      const passed =
        examKind === "summative"
          ? summativePassed(score)
          : score >= passingScore;

      if (!progressRow) {
        const reread = await (db as any)
          .select()
          .from(userProgress)
          .where(
            and(
              eq(userProgress.userId, ctx.user.id),
              eq(userProgress.enrollmentId, input.enrollmentId),
              eq(userProgress.moduleId, moduleId),
              eq(userProgress.quizId, input.quizId)
            )
          );
        progressRow = reread?.[0] as typeof progressRow;
      }

      if (progressRow) {
        await (db as any)
          .update(userProgress)
          .set({
            score,
            attempts: (progressRow.attempts || 0) + 1,
            status: passed
              ? "completed"
              : examKind === "summative"
                ? "failed"
                : "in_progress",
            completedAt: passed ? new Date() : progressRow.completedAt,
            updatedAt: new Date(),
          })
          .where(eq(userProgress.id, progressRow.id));
      } else {
        await (db as any).insert(userProgress).values({
          userId: ctx.user.id,
          enrollmentId: input.enrollmentId,
          moduleId,
          quizId: input.quizId,
          score,
          attempts: 1,
          status: passed
            ? "completed"
            : examKind === "summative"
              ? "failed"
              : "in_progress",
          completedAt: passed ? new Date() : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }

      if (isMicro) {
        scheduleMicroEnrollmentProgressSync(
          db as any,
          ctx.user.id,
          input.enrollmentId
        );
      }

      if (examKind === "summative" && passed) {
        // AHA summative completion is the Phase 1 boundary. The shared helper
        // verifies all required modules, marks the enrollment complete, and
        // issues the idempotent cognitive gatepass. Non-AHA paths retain their
        // existing final-certificate behavior.
        if (!isMicro) {
          await markAhaCognitiveComplete(input.enrollmentId);
        }
        await issueCertificateForEnrollmentIfEligible(input.enrollmentId);
      }

      if (examKind === "summative") {
        void trackEvent({
          userId: ctx.user.id,
          eventType: isMicro ? "micro_course" : "aha_course",
          eventName: passed
            ? "Summative exam passed"
            : "Summative exam attempt",
          pageUrl: isMicro ? "/micro-course" : "/course/pals",
          eventData: {
            quizId: input.quizId,
            enrollmentId: input.enrollmentId,
            score,
            passed,
            attemptNumber: (progressRow?.attempts ?? 0) + 1,
          },
        });
      }

      return {
        success: true,
        score,
        passed,
        passingScore,
        examKind,
        questionResults,
        correctAnswers: questionResults?.filter(r => r.correct).length,
        totalQuestions: questionResults?.length,
      };
    }),

  /** Persist a UniversalCapstone result without routing it through quiz grading. */
  recordCapstoneSimulation: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number().int().positive(),
        score: z.number().int().min(0).max(100),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const enrollmentRows = await db
        .select({ id: enrollments.id, programType: enrollments.programType })
        .from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id)))
        .limit(1);
      const enrollment = enrollmentRows[0];
      if (!enrollment || !isAhaProgramType(enrollment.programType)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This capstone is not available for the selected enrolment." });
      }

      const existingRows = await db
        .select()
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.enrollmentId, input.enrollmentId),
            eq(userProgress.moduleId, -1),
            eq(userProgress.quizId, -1),
          )
        )
        .limit(1);
      const existing = existingRows[0];
      const score = Math.max(Number(existing?.score ?? 0), input.score);
      const now = new Date();
      const values = {
        score,
        attempts: Number(existing?.attempts ?? 0) + 1,
        status: "completed" as const,
        completedAt: now,
        updatedAt: now,
      };

      if (existing) {
        await db.update(userProgress).set(values).where(eq(userProgress.id, existing.id));
      } else {
        await db.insert(userProgress).values({
          userId: ctx.user.id,
          enrollmentId: input.enrollmentId,
          moduleId: -1,
          quizId: -1,
          createdAt: now,
          ...values,
        });
      }

      return { success: true, score, passed: score >= CAPSTONE_PASS_PERCENT, passingScore: CAPSTONE_PASS_PERCENT };
    }),

  /**
   * Save one submitted capstone phase (pass or fail) so the owner can see where learners struggle.
   * Analytics only: it does not grant or block progression.
   */
  recordCapstoneStepAttempt: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number().int().positive(),
        phase: z.string().trim().min(1).max(64),
        score: z.number().int().min(0).max(100),
        passed: z.boolean(),
        userOrder: z.array(z.string().max(200)).max(30),
        missingCritical: z.array(z.string().max(200)).max(30),
        misplaced: z.array(z.string().max(200)).max(30),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { recorded: false };
      const [enrollment] = await db
        .select({ id: enrollments.id, programType: enrollments.programType })
        .from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id)))
        .limit(1);
      if (!enrollment || !isAhaProgramType(enrollment.programType)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This capstone is not available for the selected enrolment." });
      }
      await db.execute(sql`INSERT INTO capstone_step_attempts (user_id, enrollment_id, program_type, phase, score, passed, user_order_json, missing_critical_json, misplaced_json)
        VALUES (${ctx.user.id}, ${enrollment.id}, ${enrollment.programType}, ${input.phase}, ${input.score}, ${input.passed ? 1 : 0}, ${JSON.stringify(input.userOrder)}, ${JSON.stringify(input.missingCritical)}, ${JSON.stringify(input.misplaced)})`);
      return { recorded: true };
    }),

  completeFellowshipSimulation: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number(),
        courseId: z.string(),
        level: z.enum(["foundational", "advanced"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });

      // Check if the simulation exists and is associated with the course/level
      const [simulation] = await db
        .select()
        .from(fellowshipSimulations)
        .where(
          and(
            eq(fellowshipSimulations.courseId, input.courseId),
            eq(fellowshipSimulations.level, input.level)
          )
        )
        .limit(1);

      if (!simulation) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Fellowship simulation not found",
        });
      }

      const existing = await (db as any)
        .select()
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.enrollmentId, input.enrollmentId),
            eq(userProgress.fellowshipSimulationId, simulation.id)
          )
        )
        .limit(1);

      const now = new Date();
      if (existing.length > 0) {
        await (db as any)
          .update(userProgress)
          .set({
            status: "completed",
            completedAt: existing[0]?.completedAt ?? now,
            updatedAt: now,
          })
          .where(eq(userProgress.id, existing[0].id));
      } else {
        await (db as any).insert(userProgress).values({
          userId: ctx.user.id,
          enrollmentId: input.enrollmentId,
          fellowshipSimulationId: simulation.id,
          status: "completed",
          completedAt: now,
          createdAt: now,
          updatedAt: now,
          moduleId: 0, // Placeholder
        });
      }

      scheduleMicroEnrollmentProgressSync(
        db as any,
        ctx.user.id,
        input.enrollmentId
      );

      return { success: true };
    }),

  // Get recommended courses based on performance
  getRecommendedCourses: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();

    // Get all courses
    const allCourses = await (db as any).select().from(courses).limit(5);

    return allCourses;
  }),

  // Mark module as completed
  completeModule: protectedProcedure
    .input(z.object({ moduleId: z.number(), enrollmentId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database unavailable",
        });

      const [enrollmentScope] = await (db as any)
        .select({
          userId: enrollments.userId,
          courseId: enrollments.courseId,
          enrollmentStatus: enrollments.enrollmentStatus,
        })
        .from(enrollments)
        .where(
          and(
            eq(enrollments.id, input.enrollmentId),
            eq(enrollments.userId, ctx.user.id)
          )
        )
        .limit(1);
      if (!enrollmentScope || enrollmentScope.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Enrollment is not owned by the current user" });
      }
      if (enrollmentScope.enrollmentStatus !== "active") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Enrollment is not active" });
      }

      const [moduleScope] = await (db as any)
        .select({ courseId: modules.courseId })
        .from(modules)
        .where(eq(modules.id, input.moduleId))
        .limit(1);
      if (!moduleScope) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Module not found" });
      }
      if (enrollmentScope.courseId != null && enrollmentScope.courseId !== moduleScope.courseId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Module is not part of this enrollment" });
      }

      await assertAhaCognitiveAccess(
        db,
        ctx.user.id,
        await getProgramTypeForModule(db, input.moduleId)
      );

      // Check if any progress row exists for this module + enrollment
      const existing = await (db as any)
        .select()
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.enrollmentId, input.enrollmentId),
            eq(userProgress.moduleId, input.moduleId)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        // Update existing row(s) to completed
        await (db as any)
          .update(userProgress)
          .set({
            status: "completed",
            completedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(userProgress.userId, ctx.user.id),
              eq(userProgress.enrollmentId, input.enrollmentId),
              eq(userProgress.moduleId, input.moduleId)
            )
          );
      } else {
        // Insert a new progress row to mark the module as completed
        await (db as any).insert(userProgress).values({
          userId: ctx.user.id,
          enrollmentId: input.enrollmentId,
          moduleId: input.moduleId,
          status: "completed",
          completedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }

      const [enrollmentForActivity] = await (db as any)
        .select({
          programType: enrollments.programType,
          paymentStatus: enrollments.paymentStatus,
          activatedAt: enrollments.activatedAt,
        })
        .from(enrollments)
        .where(
          and(
            eq(enrollments.id, input.enrollmentId),
            eq(enrollments.userId, ctx.user.id)
          )
        )
        .limit(1);
      if (enrollmentForActivity?.programType === "paeds_resus_ils") {
        const activityAt = new Date();
        await (db as any)
          .update(enrollments)
          .set({
            activatedAt: enrollmentForActivity.activatedAt ?? activityAt,
            lastActivityAt: activityAt,
            updatedAt: activityAt,
          })
          .where(
            and(
              eq(enrollments.id, input.enrollmentId),
              eq(enrollments.userId, ctx.user.id),
              eq(enrollments.enrollmentStatus, "active"),
              eq(enrollments.paymentStatus, "completed")
            )
          );
        const ilsResult = await markIlsCognitiveComplete(input.enrollmentId);
        if (ilsResult.cognitiveComplete && ilsResult.certificateIssued) {
          console.log(
            `[Learning] ILS certificate gate completed for enrollment ${input.enrollmentId}`
          );
        }
      } else {
        // Preserve the existing AHA certificate gate for all non-ILS programmes.
        await markAhaCognitiveComplete(input.enrollmentId);
      }

      if (
        await isMicroCourseEnrollmentId(
          db as any,
          input.enrollmentId,
          ctx.user.id
        )
      ) {
        await syncMicroCourseEnrollmentProgress(
          db as any,
          ctx.user.id,
          input.enrollmentId
        );
      }

      return { success: true };
    }),

  // Get course completion stats
  getCourseStats: protectedProcedure
    .input(
      z.object({
        courseId: z.number(),
        /** When set, stats only count progress rows for this enrollment (recommended). */
        enrollmentId: z.number().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await getDb();

      // Get course modules
      const courseModules = await (db as any)
        .select()
        .from(modules)
        .where(eq(modules.courseId, input.courseId));

      const moduleIds = new Set(courseModules.map((m: { id: number }) => m.id));

      // Get user progress for each module
      const progressRows = await (db as any)
        .select()
        .from(userProgress)
        .where(
          input.enrollmentId !== undefined
            ? and(
                eq(userProgress.userId, ctx.user.id),
                eq(userProgress.enrollmentId, input.enrollmentId)
              )
            : eq(userProgress.userId, ctx.user.id)
        );

      const progress = progressRows.filter((p: { moduleId: number }) =>
        moduleIds.has(p.moduleId)
      );

      const completedModules = progress.filter(
        (p: any) => p.status === "completed"
      ).length;
      const averageScore =
        progress.length > 0
          ? progress.reduce((sum: number, p: any) => sum + (p.score || 0), 0) /
            progress.length
          : 0;

      const totalModules = courseModules.length;
      return {
        totalModules,
        completedModules,
        averageScore: Math.round(averageScore),
        percentComplete:
          totalModules === 0
            ? 0
            : Math.round((completedModules / totalModules) * 100),
      };
    }),

  // Get learning dashboard
  getLearningDashboard: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();

    // Get enrolled courses
    const enrolledCourses = await (db as any)
      .select()
      .from(enrollments)
      .where(eq(enrollments.userId, ctx.user.id));

    // Get all courses for reference
    const allCourses = await (db as any).select().from(courses);

    // Get progress for each enrollment
    const courseProgress = enrolledCourses.map((enrollment: any) => {
      const course = allCourses.find(
        (c: any) => c.id === enrollment.programType
      );
      return {
        ...enrollment,
        course,
        progress: { completed: 0, total: 0, percentage: 0 },
      } as any;
    });

    return {
      enrolledCourses: courseProgress,
      totalCoursesCompleted: courseProgress.filter(
        (c: any) => (c as any).status === "completed"
      ).length,
      inProgressCourses: courseProgress.filter(
        (c: any) => c.status === "in_progress"
      ).length,
    };
  }),

  // Get personalized learning path
  getPersonalizedPath: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number(),
        programType: z.enum([
          "bls",
          "acls",
          "pals",
          "fellowship",
          "instructor",
        ]),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database connection failed");
      const enrollment = await (db as any)
        .select()
        .from(enrollments)
        .where(
          and(
            eq(enrollments.id, input.enrollmentId),
            eq(enrollments.userId, ctx.user.id)
          )
        )
        .limit(1);
      if (!enrollment[0]) throw new Error("Enrollment not found");
      let programCourses = await (db as any)
        .select()
        .from(courses)
        .where(eq(courses.programType, input.programType as any))
        .orderBy(courses.order);
      if (input.programType === "pals") {
        try {
          await ensurePaediatricSepticShockCatalog(db);
          await ensurePalsAhaCatalog(db);
        } catch (e) {
          console.error(
            "[learning.getPersonalizedPath] ensure PALS catalog:",
            e
          );
        }
        const ec = (enrollment[0] as { courseId?: number | null }).courseId;
        if (ec != null) {
          programCourses = programCourses.filter(
            (c: { id: number }) => c.id === ec
          );
        } else {
          const anchor = await resolveAhaCourseAnchor(db, "pals");
          if (anchor) {
            programCourses = programCourses.filter(
              (c: { id: number }) => c.id === anchor.id
            );
          }
        }
      }
      const courseProgress = await Promise.all(
        programCourses.map(async (course: any) => {
          const progress = await (db as any)
            .select()
            .from(userProgress)
            .where(
              and(
                eq(userProgress.userId, ctx.user.id),
                eq(userProgress.enrollmentId, input.enrollmentId)
              )
            );
          const totalModules = await (db as any)
            .select()
            .from(modules)
            .where(eq(modules.courseId, course.id));
          const moduleIds = new Set(
            totalModules.map((m: { id: number }) => m.id)
          );
          const completedModules = progress.filter(
            (p: any) => p.status === "completed" && moduleIds.has(p.moduleId)
          ).length;
          return {
            ...course,
            completedModules,
            totalModules: totalModules.length,
            progressPercentage:
              totalModules.length > 0
                ? Math.round((completedModules / totalModules.length) * 100)
                : 0,
          };
        })
      );
      return { enrollment: enrollment[0], courses: courseProgress };
    }),

  // Get learning statistics
  getLearningStats: protectedProcedure
    .input(z.object({ enrollmentId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database connection failed");
      const progress = await (db as any)
        .select()
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.enrollmentId, input.enrollmentId)
          )
        );
      const completedModules = progress.filter(
        (p: any) => p.status === "completed"
      ).length;
      const totalAttempts = progress.reduce(
        (sum: number, p: any) => sum + p.attempts,
        0
      );
      const averageScore =
        progress.length > 0
          ? Math.round(
              progress.reduce(
                (sum: number, p: any) => sum + (p.score || 0),
                0
              ) / progress.length
            )
          : 0;
      const firstProgressDate =
        progress.length > 0 ? progress[0].createdAt : new Date();
      const daysSinceStart = Math.max(
        1,
        Math.floor(
          (new Date().getTime() - new Date(firstProgressDate).getTime()) /
            (1000 * 60 * 60 * 24)
        )
      );
      const learningVelocity = (completedModules / daysSinceStart).toFixed(2);
      return {
        completedModules,
        totalAttempts,
        averageScore,
        learningVelocity: parseFloat(learningVelocity),
        daysSinceStart,
        estimatedCompletionDays: Math.ceil(
          (100 - completedModules) / parseFloat(learningVelocity)
        ),
      };
    }),

  // Submit quiz
  submitQuiz: protectedProcedure
    .input(
      z.object({
        quizId: z.number(),
        moduleId: z.number(),
        enrollmentId: z.number(),
        answers: z.array(
          z.object({
            questionId: z.number(),
            answer: z.string(),
          })
        ),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database connection failed");
      const questions = await (db as any)
        .select()
        .from(quizQuestions)
        .where(eq(quizQuestions.quizId, input.quizId));
      let correctCount = 0;
      questions.forEach((question: any) => {
        const userAnswer = input.answers.find(
          a => a.questionId === question.id
        );
        if (
          userAnswer &&
          userAnswer.answer ===
            parseStoredQuizCorrectAnswer(question.correctAnswer)
        ) {
          correctCount++;
        }
      });
      const score = Math.round((correctCount / questions.length) * 100);
      const quiz = await (db as any)
        .select()
        .from(quizzes)
        .where(eq(quizzes.id, input.quizId))
        .limit(1);
      const passed = score >= (quiz[0]?.passingScore || 70);
      const existingProgress = await (db as any)
        .select()
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.moduleId, input.moduleId),
            eq(userProgress.quizId, input.quizId)
          )
        )
        .limit(1);
      if (existingProgress[0]) {
        await (db as any)
          .update(userProgress)
          .set({
            score,
            attempts: existingProgress[0].attempts + 1,
            status: passed ? "completed" : "in_progress",
            completedAt: passed ? new Date() : null,
          })
          .where(eq(userProgress.id, existingProgress[0].id));
      } else {
        await (db as any).insert(userProgress).values({
          userId: ctx.user.id,
          enrollmentId: input.enrollmentId,
          moduleId: input.moduleId,
          quizId: input.quizId,
          score,
          attempts: 1,
          status: passed ? "completed" : "in_progress",
          completedAt: passed ? new Date() : null,
        });
      }
      return {
        score,
        passed,
        passingScore: quiz[0]?.passingScore || 70,
        correctAnswers: correctCount,
        totalQuestions: questions.length,
      };
    }),

  // Mark module as complete
  markModuleComplete: protectedProcedure
    .input(
      z.object({
        moduleId: z.number(),
        enrollmentId: z.number(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database connection failed");
      const existingProgress = await (db as any)
        .select()
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.moduleId, input.moduleId),
            eq(userProgress.enrollmentId, input.enrollmentId)
          )
        )
        .limit(1);
      if (existingProgress[0]) {
        await (db as any)
          .update(userProgress)
          .set({
            status: "completed",
            completedAt: new Date(),
          })
          .where(eq(userProgress.id, existingProgress[0].id));
      } else {
        await (db as any).insert(userProgress).values({
          userId: ctx.user.id,
          enrollmentId: input.enrollmentId,
          moduleId: input.moduleId,
          status: "completed",
          completedAt: new Date(),
        });
      }
      return { success: true };
    }),

  /**
   * getResumeModule — returns the 0-based index of the first module the user
   * has NOT yet completed for a given enrollment.  Returns 0 if no progress
   * exists (fresh start).
   *
   * When all modules are complete (allCompleted=true), returns resumeIndex=0
   * so that review mode always starts from the first module rather than
   * dropping the user onto the final exam.
   */
  getResumeModule: protectedProcedure
    .input(
      z.object({
        courseId: z.number(), // DB course id (modules.courseId)
        enrollmentId: z.number(), // enrollment id scoping the progress rows
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database connection failed");

      // Fetch ordered module list for this course
      const courseModules = await (db as any)
        .select({ id: modules.id })
        .from(modules)
        .where(eq(modules.courseId, input.courseId))
        .orderBy(modules.order);

      if (!courseModules.length) return { resumeIndex: 0, totalModules: 0 };

      // Fetch all completed progress rows for this user + enrollment
      const completedRows = await (db as any)
        .select({ moduleId: userProgress.moduleId })
        .from(userProgress)
        .where(
          and(
            eq(userProgress.userId, ctx.user.id),
            eq(userProgress.enrollmentId, input.enrollmentId),
            eq(userProgress.status, "completed")
          )
        );

      const completedModuleIds = new Set(
        completedRows.map((r: { moduleId: number }) => r.moduleId)
      );

      // First module whose id is NOT in the completed set
      const resumeIndex = courseModules.findIndex(
        (m: { id: number }) => !completedModuleIds.has(m.id)
      );

      // -1 means every module is completed → review mode: start from module 1
      const allCompleted = resumeIndex === -1;
      return {
        resumeIndex: allCompleted ? 0 : resumeIndex,
        totalModules: courseModules.length,
        allCompleted,
      };
    }),
});
