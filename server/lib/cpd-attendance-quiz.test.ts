import { describe, expect, it } from "vitest";
import { ATTENDANCE_CHECK_PREFIX, buildAttendanceQuestions } from "./cpd-attendance-quiz";

const base = {
  seed: 38,
  presenterName: "Leah Kirigo Murage",
  objectives: ["Recognise septic shock in the neonate", "Outline initial resuscitation", "Apply lessons learnt"],
  otherPresenters: ["Job Karue", "Arabel Elkanah", "Leah Kirigo Murage", "Eunice Mwangi"],
  otherObjectives: ["Measure blood pressure accurately", "Describe the progress report", "Recognise raised ICP", "Use the reporting template"],
};

describe("attendance check for NCK sessions", () => {
  it("asks who presented and two objective questions, with the right answer among the options", () => {
    const questions = buildAttendanceQuestions(base);
    expect(questions).toHaveLength(3);
    for (const q of questions) {
      expect(q.question.startsWith(ATTENDANCE_CHECK_PREFIX)).toBe(true);
      expect(q.options).toContain(q.correctAnswer);
      expect(new Set(q.options).size).toBe(q.options.length);
    }
    expect(questions[0].correctAnswer).toBe("Leah Kirigo Murage");
    expect(questions[0].options.filter(o => o === "Leah Kirigo Murage")).toHaveLength(1);
  });

  it("never uses the session's own objectives as wrong answers", () => {
    const q = buildAttendanceQuestions(base)[1];
    const wrong = q.options.filter(o => o !== q.correctAnswer);
    for (const w of wrong) expect(base.objectives).not.toContain(w);
  });

  it("skips questions it cannot build fairly instead of inventing answers", () => {
    expect(buildAttendanceQuestions({ ...base, otherPresenters: [], otherObjectives: [] })).toEqual([]);
    expect(buildAttendanceQuestions({ ...base, presenterName: null, otherObjectives: [] })).toEqual([]);
  });
});
