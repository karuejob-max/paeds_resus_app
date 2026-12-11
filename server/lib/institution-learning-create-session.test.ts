import { describe, expect, it } from "vitest";
import { institutionLearningRouter } from "../routers/institution-learning";

const createSessionInput = (overrides: Record<string, unknown> = {}) => ({
  institutionId: 1,
  name: "Paediatric sepsis recognition",
  eventDate: "2026-08-31",
  eventDateAt: "2026-08-31",
  eventType: "cpd_general",
  audienceScope: "facility_wide",
  presenterUserId: 42,
  scheduledStartTime: "07:30",
  scheduledEndTime: "09:30",
  nckDetails: {
    venue: "Main Hall",
    mainOutcome: "Learners will be able to recognise paediatric sepsis early.",
    learningObjectives: ["Recognise sepsis", "Start antibiotics on time", "Escalate care"],
    targetParticipants: "All nurses",
    expectedParticipants: 40,
    teachingStrategy: "Interactive learning",
    deliveryMode: "Lecture with discussion",
    learnerActivities: "Active participation",
    evaluationMethod: "Question and answers",
  },
  ...overrides,
});

describe("institution learning createSession contract", () => {
  const inputParser = (
    institutionLearningRouter._def.procedures.createSession as any
  )._def.inputs[0];

  it("accepts a session with a lead presenter and no co-presenters", () => {
    const result = inputParser.safeParse(createSessionInput());

    expect(result.success).toBe(true);
    expect(result.data.coPresenters).toEqual([]);
  });

  it("treats a legacy blank co-presenter row as no co-presenter", () => {
    const result = inputParser.safeParse(
      createSessionInput({ coPresenters: [{ userId: "" }] })
    );

    expect(result.success).toBe(true);
    expect(result.data.coPresenters).toEqual([]);
  });

  it("continues to reject a nonblank co-presenter without a valid member id", () => {
    const result = inputParser.safeParse(
      createSessionInput({ coPresenters: [{ userId: "not-a-member" }] })
    );

    expect(result.success).toBe(false);
    expect(
      result.error?.issues.some(
        (issue: { path: (string | number)[] }) =>
          issue.path.join(".") === "coPresenters.0.userId"
      )
    ).toBe(true);
  });

  it("rejects a session without the NCK form details", () => {
    expect(inputParser.safeParse(createSessionInput({ nckDetails: undefined })).success).toBe(false);
    const twoObjectives = createSessionInput();
    (twoObjectives.nckDetails as any).learningObjectives = ["One", "Two"];
    expect(inputParser.safeParse(twoObjectives).success).toBe(false);
    expect(inputParser.safeParse(createSessionInput({ scheduledStartTime: undefined })).success).toBe(false);
  });
});
