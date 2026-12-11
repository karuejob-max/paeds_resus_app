import { describe, expect, it } from "vitest";
import {
  durationHours,
  formatNckDate,
  formatNckDateTime,
  institutionInitials,
  missingNckFields,
  nckCodeNotice,
  nckFormFileName,
  nckFormRows,
  nckSessionDetailsSchema,
  parseLearningObjectives,
  sessionTimesSchema,
  suggestNckDetails,
  type NckFormSession,
} from "./cpd-nck-form";

const session: NckFormSession = {
  name: "Neonatal Septic Shock – Case Review",
  eventDateAt: "2026-12-08",
  scheduledStartTime: "07:30",
  scheduledEndTime: "09:30",
  presenterName: "Leah Murage",
  coPresenterNames: [],
  institutionName: "Consolata Hospital Mathari",
  coordinatorName: "Job Karue",
  venue: "Consolata Hospital Mathari, CCC Hall",
  mainOutcome: "Learners will be able to take lessons from a locally experienced event.",
  learningObjectives: ["Recognise septic shock", "Resuscitate", "Apply lessons"],
  targetParticipants: "All Nurses",
  expectedParticipants: 70,
  teachingStrategy: "Experiential Learning",
  deliveryMode: "Case presentation and discussion",
  learnerActivities: "Active listening and participation",
  evaluationMethod: "Question and Answers.",
};

describe("NCK CPD form helpers", () => {
  it("formats dates and times the way the coordinator writes them on the form", () => {
    expect(formatNckDate("2026-12-01")).toBe("1st December 2026");
    expect(formatNckDate("2026-12-03")).toBe("3rd December 2026");
    expect(formatNckDate("2026-12-11")).toBe("11th December 2026");
    expect(formatNckDate("2026-12-22")).toBe("22nd December 2026");
    expect(formatNckDateTime("2026-12-08", "07:30", "09:30")).toBe("8th December 2026, 7:30 am – 9:30 am");
    expect(formatNckDateTime("2026-12-08", "13:00", "14:00")).toBe("8th December 2026, 1:00 pm – 2:00 pm");
  });

  it("derives duration from the session times", () => {
    expect(durationHours("07:30", "09:30")).toBe(2);
    expect(durationHours("07:30", "08:30")).toBe(1);
    expect(durationHours("07:30", "08:15")).toBe(0.75);
    expect(durationHours("09:30", "07:30")).toBeNull();
    expect(durationHours(null, "07:30")).toBeNull();
  });

  it("rejects end times before start times", () => {
    expect(sessionTimesSchema.safeParse({ scheduledStartTime: "07:30", scheduledEndTime: "09:30" }).success).toBe(true);
    expect(sessionTimesSchema.safeParse({ scheduledStartTime: "09:30", scheduledEndTime: "07:30" }).success).toBe(false);
  });

  it("requires at least three learning objectives and ignores blanks", () => {
    const base = { ...session, expectedParticipants: 70 };
    const ok = nckSessionDetailsSchema.safeParse({ ...base, learningObjectives: ["a", "b", "c", ""] });
    expect(ok.success && ok.data.learningObjectives).toEqual(["a", "b", "c"]);
    expect(nckSessionDetailsSchema.safeParse({ ...base, learningObjectives: ["a", "b", ""] }).success).toBe(false);
  });

  it("produces the 15 NCK rows in form order", () => {
    const rows = nckFormRows(session);
    expect(rows).toHaveLength(15);
    expect(rows[0].value).toBe(session.name);
    expect(rows[3].value).toBe("Job Karue");
    expect(rows[7].value).toBe("2 Hours");
    expect(rows[8].value).toEqual(["1. Recognise septic shock", "2. Resuscitate", "3. Apply lessons"]);
    expect(missingNckFields(session)).toEqual([]);
  });

  it("lists what is missing on an older session", () => {
    const missing = missingNckFields({ ...session, venue: null, learningObjectives: [], coordinatorName: "" });
    expect(missing).toContain("Venue");
    expect(missing).toContain("Coordinator");
    expect(missing).toContain("Live Event Objectives/Learning Outcomes");
  });

  it("names files in the coordinator's existing pattern", () => {
    expect(institutionInitials("Consolata Hospital Mathari")).toBe("CHM");
    expect(nckFormFileName("CHM", "2026-12-08")).toBe("CHM CPD SECRET CODE AWARD APPLICATION FORM 8 12 26.docx");
  });

  it("suggests department defaults without hard-coding one hospital's hall", () => {
    const dept = suggestNckDetails({ departmentScoped: true, departmentName: "Male Surgical", institutionName: "X Hospital" });
    expect(dept.venue).toBe("X Hospital, Male Surgical");
    expect(dept.expectedParticipants).toBe(10);
    expect(dept.scheduledEndTime).toBe("08:30");
    const wide = suggestNckDetails({ departmentScoped: false, institutionName: "X Hospital" });
    expect(wide.venue).toBe("X Hospital");
    expect(wide.scheduledEndTime).toBe("09:30");
  });

  it("reads stored objectives from JSON or legacy lines", () => {
    expect(parseLearningObjectives('["a","b"]')).toEqual(["a", "b"]);
    expect(parseLearningObjectives("a\nb")).toEqual(["a", "b"]);
    expect(parseLearningObjectives(null)).toEqual([]);
  });

  it("tells attendees NCK's claim-by date, not a generic 48 hours", () => {
    const notice = nckCodeNotice({ sessionName: "Delayed TB", claimByDate: "2026-11-19" });
    expect(notice.body).toContain("19th November 2026");
    expect(notice.body).not.toMatch(/48/);
  });
});
