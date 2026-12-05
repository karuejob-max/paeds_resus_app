/**
 * Version-aware, in-place upgrade of a course's module text, sections and module knowledge checks.
 *
 * Why: the ensure-* catalog functions only insert when a row is missing, so a content correction would never reach a
 * database that was seeded earlier. This keeps module, section and question row ids (learner progress and attempts stay
 * attached) and only rewrites text. Idempotent; the last section of the last module is written last and is used as the
 * "already upgraded" sentinel, so an interrupted upgrade is retried on the next call.
 */
import { and, desc, eq, gt, not, like } from "drizzle-orm";
import { modules, moduleSections, quizzes, quizQuestions } from "../../drizzle/schema";

export type UpgradeQuestionDef = {
  order: number;
  questionText: string;
  options: string;
  correctAnswer: string;
  explanation: string;
};
export type UpgradeModuleDef = {
  order: number;
  title: string;
  description: string;
  content: string;
  duration: number;
  sections: readonly { order: number; title: string; content: string }[];
  quiz?: {
    title: string;
    passingScore: number;
    questions: readonly UpgradeQuestionDef[];
  };
};

export async function courseContentIsCurrent(
  db: any,
  courseId: number,
  defs: readonly UpgradeModuleDef[]
): Promise<boolean> {
  const last = [...defs].sort((a, b) => b.order - a.order)[0];
  if (!last || last.sections.length === 0) return true;
  const lastSection = [...last.sections].sort((a, b) => b.order - a.order)[0];
  const modRows = await db
    .select({ id: modules.id })
    .from(modules)
    .where(and(eq(modules.courseId, courseId), eq(modules.order, last.order)))
    .limit(1);
  if (modRows.length === 0) return false;
  const sec = await db
    .select({ content: moduleSections.content })
    .from(moduleSections)
    .where(and(eq(moduleSections.moduleId, modRows[0].id), eq(moduleSections.order, lastSection.order)))
    .limit(1);
  return sec.length > 0 && sec[0].content === lastSection.content;
}

export async function upgradeCourseContentInPlace(
  db: any,
  courseId: number,
  defs: readonly UpgradeModuleDef[]
): Promise<{ upgraded: boolean }> {
  if (await courseContentIsCurrent(db, courseId, defs)) return { upgraded: false };

  const ordered = [...defs].sort((a, b) => a.order - b.order);
  for (const def of ordered) {
    const found = await db
      .select({ id: modules.id })
      .from(modules)
      .where(and(eq(modules.courseId, courseId), eq(modules.order, def.order)))
      .limit(1);

    let moduleId: number;
    if (found.length > 0) {
      moduleId = found[0].id;
      await db
        .update(modules)
        .set({ title: def.title, description: def.description, content: def.content, duration: def.duration })
        .where(eq(modules.id, moduleId));
    } else {
      await db.insert(modules).values({
        courseId,
        title: def.title,
        description: def.description,
        content: def.content,
        duration: def.duration,
        order: def.order,
      });
      const row = await db
        .select({ id: modules.id })
        .from(modules)
        .where(and(eq(modules.courseId, courseId), eq(modules.order, def.order)))
        .orderBy(desc(modules.id))
        .limit(1);
      moduleId = row[0]!.id;
    }

    // Quiz first, so the sentinel section (written below) is the last write of the whole upgrade.
    if (def.quiz) {
      const q = await db
        .select({ id: quizzes.id })
        .from(quizzes)
        // The course-level summative exam may sit on the last module; never overwrite it with a knowledge check.
        .where(and(eq(quizzes.moduleId, moduleId), not(like(quizzes.title, "%Summative%"))))
        .orderBy(quizzes.order)
        .limit(1);
      let quizId: number;
      if (q.length > 0) {
        quizId = q[0].id;
        await db
          .update(quizzes)
          .set({ title: def.quiz.title, description: def.quiz.title, passingScore: def.quiz.passingScore })
          .where(eq(quizzes.id, quizId));
      } else {
        await db.insert(quizzes).values({
          moduleId,
          title: def.quiz.title,
          description: def.quiz.title,
          passingScore: def.quiz.passingScore,
          order: 1,
        });
        const row = await db
          .select({ id: quizzes.id })
          .from(quizzes)
          .where(and(eq(quizzes.moduleId, moduleId), not(like(quizzes.title, "%Summative%"))))
          .orderBy(desc(quizzes.id))
          .limit(1);
        quizId = row[0]!.id;
      }
      for (const qd of def.quiz.questions) {
        const existing = await db
          .select({ id: quizQuestions.id })
          .from(quizQuestions)
          .where(and(eq(quizQuestions.quizId, quizId), eq(quizQuestions.order, qd.order)))
          .limit(1);
        const values = {
          question: qd.questionText,
          questionType: "multiple_choice" as const,
          options: qd.options,
          correctAnswer: JSON.stringify(qd.correctAnswer),
          explanation: qd.explanation,
        };
        if (existing.length > 0) {
          await db.update(quizQuestions).set(values).where(eq(quizQuestions.id, existing[0].id));
        } else {
          await db.insert(quizQuestions).values({ quizId, order: qd.order, ...values });
        }
      }
      // Old versions may have had more questions than the new set; stale items would keep teaching old content.
      await db
        .delete(quizQuestions)
        .where(and(eq(quizQuestions.quizId, quizId), gt(quizQuestions.order, def.quiz.questions.length)));
    }

    for (const s of [...def.sections].sort((a, b) => a.order - b.order)) {
      const existing = await db
        .select({ id: moduleSections.id })
        .from(moduleSections)
        .where(and(eq(moduleSections.moduleId, moduleId), eq(moduleSections.order, s.order)))
        .limit(1);
      if (existing.length > 0) {
        await db
          .update(moduleSections)
          .set({ title: s.title, content: s.content })
          .where(eq(moduleSections.id, existing[0].id));
      } else {
        await db.insert(moduleSections).values({ moduleId, title: s.title, content: s.content, order: s.order });
      }
    }
    // Remove sections beyond the new set (old text that no longer exists).
    await db
      .delete(moduleSections)
      .where(and(eq(moduleSections.moduleId, moduleId), gt(moduleSections.order, def.sections.length)));
  }
  return { upgraded: true };
}
