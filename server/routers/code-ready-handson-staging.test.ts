import { describe, it, expect, beforeAll, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { certificates, courses, enrollments, externalTrainingCompletions, modules, userProgress, instructorQualifications, platformSettings, users } from "../../drizzle/schema";
import { appRouter } from "../routers";
import { getDb } from "../db";
import type { TrpcContext } from "../_core/context";
import { initializeDatabase, runMigrations } from "../_core/initialize";
import { EXAM_LIVE_KEY } from "../lib/life-support-exam-live";
import { LIFE_SUPPORT_EXAM_BANK, LIFE_SUPPORT_EXAM_BANK_VERSION } from "../lib/life-support-exam-bank";
import { ensureBlsAhaCatalog } from "../lib/ensure-bls-aha-catalog";
import { ensureAclsCatalog } from "../lib/ensure-bls-acls-catalog";
import { checkResusPass, myResusPass } from "../lib/resuspass";
import { BLS_SKILL_ITEM_IDS } from "../../shared/bls-skills-checklist";
import { ACLS_SKILL_ITEM_IDS } from "../../shared/acls-skills-checklist";

/**
 * One Code Ready learner from payment to ResusPass, through the real router, on a DISPOSABLE local database holding
 * the full schema (`drizzle-kit push` into an empty database whose name contains "staging"). Never run on production.
 */
vi.mock("../storage", () => ({ storagePut: vi.fn(async (key: string) => ({ key, url: key })), storageGet: vi.fn(async (key: string) => ({ key, url: `https://files.invalid/${key}` })) }));

const url = process.env.CODE_READY_FULL_STAGING_DATABASE_URL || "";
const local = process.env.CODE_READY_STAGING_ENABLE === "1" && process.env.DATABASE_URL === url && /@(127\.0\.0\.1|localhost)[:/].*staging/i.test(url);

const ADMIN = 1;
const LEARNER = 2;
const INSTRUCTOR = 3;
const now = new Date();
const ctx = (id: number, role: "user" | "admin" = "user"): TrpcContext => ({
  user: { id, openId: `cr-full-${id}`, name: id === INSTRUCTOR ? "Ivy Instructor" : id === ADMIN ? "Admin" : "Lena Learner", email: `u${id}@example.test`, phone: null, loginMethod: "staging", passwordHash: null, role, institutionalRole: null, providerType: "nurse", userType: "individual", createdAt: now, updatedAt: now, lastSignedIn: now },
  req: { protocol: "https", headers: {} } as TrpcContext["req"],
  res: { clearCookie: () => undefined } as TrpcContext["res"],
});
const as = (id: number, role: "user" | "admin" = "user") => appRouter.createCaller(ctx(id, role));
const allTrue = (ids: readonly string[]) => Object.fromEntries(ids.map((i) => [i, true]));

(local ? describe : describe.skip)("Code Ready: one learner end to end", () => {
  let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
  let dayId = 0;

  beforeAll(async () => {
    process.env.CODE_READY_TEAMS_ENABLED = "true";
    db = (await getDb())!;
    await runMigrations();
    await initializeDatabase();
    const tables = ["users", "enrollments", "certificates", "instructorQualifications", "externalTrainingCompletions", "codeReadyEnrollments", "codeReadyPaymentEntries", "codeReadyTeams", "codeReadyTeamMembers", "codeReadyEvents", "codeReadyHandsOnDays", "codeReadyHandsOnResults", "codeReadyDayReviews", "resusPasses", "final_exam_records", "life_support_exam_attempts", "bls_skills_assessments", "userProgress", "inAppNotifications", "platformSettings"];
    for (const t of tables) await db.execute(sql.raw(`DELETE FROM \`${t}\``));
    for (const [id, role] of [[ADMIN, "admin"], [LEARNER, "user"], [INSTRUCTOR, "user"]] as const) {
      const u = ctx(id, role).user!;
      await db.insert(users).values({ id, openId: u.openId, name: u.name, email: u.email, role, userType: "individual", ...(id === INSTRUCTOR ? { instructorApprovedAt: now } : {}) });
    }
    await db.insert(instructorQualifications).values([{ userId: INSTRUCTOR, programType: "bls" }, { userId: INSTRUCTOR, programType: "acls" }]);
    await ensureBlsAhaCatalog(db);
    await ensureAclsCatalog(db);
    await db.insert(platformSettings).values({ settingKey: EXAM_LIVE_KEY, settingValue: LIFE_SUPPORT_EXAM_BANK_VERSION });
  }, 120_000);

  /** What the course player records as a learner works through the modules. */
  async function finishModules(programType: "bls" | "acls") {
    const [e] = await db.select().from(enrollments).where(and(eq(enrollments.userId, LEARNER), eq(enrollments.programType, programType)));
    const rows = await db.select({ id: modules.id }).from(modules).innerJoin(courses, eq(courses.id, modules.courseId)).where(eq(courses.programType, programType));
    expect(rows.length).toBeGreaterThan(0);
    await db.insert(userProgress).values(rows.map((m) => ({ userId: LEARNER, enrollmentId: e.id, moduleId: m.id, status: "completed" as const })));
    await db.update(enrollments).set({ cognitiveModulesComplete: true }).where(eq(enrollments.id, e.id));
  }

  it("pays, opens both courses and starts a team", async () => {
    await as(ADMIN, "admin").codeReady.adminRecordPayment({ userId: LEARNER, amountKes: 7000, kind: "bank", reference: "full-1" });
    await as(LEARNER).codeReady.createTeam({ name: "Code Ready team", mode: "ward" });
    expect((await as(LEARNER).courses.ensureAhaEnrollment({ programType: "bls" })).success).toBe(true);
    await finishModules("bls");
    expect((await as(LEARNER).courses.ensureAhaEnrollment({ programType: "acls" })).success).toBe(true);
    await finishModules("acls");
    const steps = await as(LEARNER).codeReady.mySteps();
    expect(steps.find((s) => s.key === "bls-course")?.done).toBe(true);
    expect(steps.find((s) => s.key === "hands-on")?.done).toBe(false);
  });

  it("sets a day, and refuses sign-off until simulations, checklists and video are in", async () => {
    await expect(as(LEARNER).codeReady.requestHandsOnDay({ preferredDate: "2099-01-10", venue: "Ward 5B" })).rejects.toThrow(/4 of your team/);
    const overview = await as(ADMIN, "admin").codeReady.adminHandsOn();
    const team = overview.teams[0];
    dayId = (await as(ADMIN, "admin").codeReady.adminScheduleDay({ teamId: team.id, scheduledFor: new Date("2030-01-10T09:00:00Z"), venue: "Ward 5B", instructorUserId: INSTRUCTOR })).dayId;
    await expect(as(INSTRUCTOR).codeReady.signOffLearner({ dayId, learnerId: LEARNER })).rejects.toThrow(/simulations not finished/);
    await expect(as(LEARNER).codeReady.dayDetail({ dayId })).rejects.toThrow(/not yours/);
  });

  it("signs the learner off for both courses, with certificates waiting for the exam", async () => {
    for (const courseProgramType of ["bls", "acls"] as const) {
      await db.insert(externalTrainingCompletions).values({ recordKey: `full-${courseProgramType}`, userId: LEARNER, courseProgramType, phase2Completed: true, recordedByUserId: ADMIN, recordedByName: "Admin" } as never);
    }
    await as(INSTRUCTOR).codeReady.saveAssessment({ dayId, learnerId: LEARNER, blsMarks: allTrue(BLS_SKILL_ITEM_IDS), aclsMarks: allTrue(ACLS_SKILL_ITEM_IDS), video: { contentType: "video/mp4", dataBase64: Buffer.from("clip").toString("base64") } });
    const detail = await as(INSTRUCTOR).codeReady.dayDetail({ dayId });
    expect(detail.learners[0].blocks).toEqual([]);
    await as(INSTRUCTOR).codeReady.signOffLearner({ dayId, learnerId: LEARNER });
    const rows = await db.select().from(enrollments).where(eq(enrollments.userId, LEARNER));
    expect(rows.every((r) => r.practicalSkillsSignedOff)).toBe(true);
    const issued = (await db.select().from(certificates).where(eq(certificates.userId, LEARNER))).map((c) => c.programType).sort();
    expect(issued).toEqual(["paeds_resus_acls_phase2", "paeds_resus_acls_phase3", "paeds_resus_bls_phase3"]);
    expect((await myResusPass(db, LEARNER)).courses).toEqual([]);
    expect((await as(ADMIN, "admin").codeReady.adminHandsOn()).pay).toMatchObject([{ instructorUserId: INSTRUCTOR, amountKes: 1500 }]);
  });

  it("puts BLS and ACLS on the ResusPass once both final exams are passed", async () => {
    for (const course of ["bls", "acls"] as const) {
      const exam = await as(LEARNER).lifeSupportProgress.startExam({ course });
      const answers = Object.fromEntries(exam.questions.map((q) => {
        const bank = LIFE_SUPPORT_EXAM_BANK.find((b) => b.id === q.id)!;
        return [q.id, q.options.indexOf(bank.options[bank.answer])];
      }));
      expect((await as(LEARNER).lifeSupportProgress.submitExam({ attemptId: exam.attemptId, answers })).passed).toBe(true);
    }
    const mine = await myResusPass(db, LEARNER);
    expect(mine.courses.map((c) => c.label).join(" ")).toMatch(/BLS/);
    expect(mine.courses.map((c) => c.label).join(" ")).toMatch(/ACLS/);
    expect((await checkResusPass(db, mine.code!))?.name).toBe("Lena Learner");
  });

  it("holds an instructor after a failed review until it is lifted", async () => {
    await as(ADMIN, "admin").codeReady.recordReview({ dayId, outcome: "fail", note: "Compressions too shallow in the clip" });
    await expect(as(ADMIN, "admin").codeReady.adminScheduleDay({ teamId: (await as(ADMIN, "admin").codeReady.adminHandsOn()).teams[0].id, scheduledFor: new Date("2030-02-10T09:00:00Z"), venue: "Ward 5B", instructorUserId: INSTRUCTOR })).rejects.toThrow();
    expect((await as(ADMIN, "admin").codeReady.adminHandsOn()).holds).toHaveLength(1);
    await as(ADMIN, "admin").codeReady.adminLiftHold({ instructorUserId: INSTRUCTOR });
    expect((await as(ADMIN, "admin").codeReady.adminHandsOn()).holds).toHaveLength(0);
  });
});
