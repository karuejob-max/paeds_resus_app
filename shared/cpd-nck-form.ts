import { z } from "zod";

/**
 * NCK CPD Secret Code Award Application Form (Serial NCK/RL/L/F/002).
 *
 * Every field the Nursing Council of Kenya asks for on the form is captured
 * when a CPD session is created, so the request to NCK is generated from the
 * session record instead of being retyped each week. The NCK code that comes
 * back is then recorded against the same session and attendees are notified.
 */

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const nckSessionDetailsSchema = z.object({
  venue: z.string().trim().min(3, "Enter the venue.").max(256),
  mainOutcome: z
    .string()
    .trim()
    .min(10, "Describe the main outcome in a sentence.")
    .max(1000),
  learningObjectives: z
    .array(z.string().trim().max(400))
    .transform(list => list.filter(item => item.length > 0))
    .refine(list => list.length >= 3, "NCK requires at least 3 learning objectives.")
    .refine(list => list.length <= 8, "Keep to 8 objectives or fewer."),
  targetParticipants: z.string().trim().min(3, "Enter the target participants.").max(512),
  expectedParticipants: z.number().int().min(1, "Enter the expected number of participants.").max(5000),
  teachingStrategy: z.string().trim().min(3, "Enter the teaching strategy.").max(256),
  deliveryMode: z.string().trim().min(3, "Enter the delivery mode.").max(256),
  learnerActivities: z.string().trim().min(3, "Enter the learner activities.").max(256),
  evaluationMethod: z.string().trim().min(3, "Enter the method of evaluation.").max(256),
});

export type NckSessionDetails = z.infer<typeof nckSessionDetailsSchema>;

export const sessionTimesSchema = z
  .object({
    scheduledStartTime: z.string().regex(TIME, "Use a 24-hour start time, e.g. 07:30."),
    scheduledEndTime: z.string().regex(TIME, "Use a 24-hour end time, e.g. 09:30."),
  })
  .refine(t => minutesOf(t.scheduledEndTime) > minutesOf(t.scheduledStartTime), {
    message: "The session must end after it starts.",
    path: ["scheduledEndTime"],
  });

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Duration in hours, rounded to the nearest quarter hour (NCK form "Duration in Hours"). */
export function durationHours(start: string | null | undefined, end: string | null | undefined): number | null {
  if (!start || !end || !TIME.test(start) || !TIME.test(end)) return null;
  const minutes = minutesOf(end) - minutesOf(start);
  if (minutes <= 0) return null;
  return Math.round((minutes / 60) * 4) / 4;
}

export function formatDurationHours(hours: number | null): string {
  if (hours == null) return "";
  return `${hours} ${hours === 1 ? "Hour" : "Hours"}`;
}

/** 07:30 -> 7:30 am */
export function formatClock(hhmm: string | null | undefined): string {
  if (!hhmm || !TIME.test(hhmm)) return "";
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function ordinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "2026-12-08" -> "8th December 2026" */
export function formatNckDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  return `${ordinal(Number(match[3]))} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

export function formatNckDateTime(
  isoDate: string | null | undefined,
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  const date = formatNckDate(isoDate);
  const from = formatClock(start);
  const to = formatClock(end);
  if (!from) return date;
  return `${date}, ${from}${to ? ` – ${to}` : ""}`;
}

/**
 * Starting values for the form, by session type. These are suggestions only:
 * the person creating the session reviews and edits every field before saving.
 */
export function suggestNckDetails(input: {
  departmentScoped: boolean;
  departmentName?: string | null;
  institutionName?: string | null;
  isCaseReview?: boolean;
}): Omit<NckSessionDetails, "learningObjectives" | "mainOutcome"> & {
  learningObjectives: string[];
  mainOutcome: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
} {
  const institution = input.institutionName?.trim() || "";
  if (input.departmentScoped) {
    const dept = input.departmentName?.trim() || "the department";
    return {
      venue: [institution, dept].filter(Boolean).join(", "),
      mainOutcome: "",
      learningObjectives: ["", "", ""],
      targetParticipants: `Nurses and other healthcare providers in ${dept}.`,
      expectedParticipants: 10,
      teachingStrategy: "Interactive learning",
      deliveryMode: "Lecture with group discussion",
      learnerActivities: "Active listening and participation",
      evaluationMethod: "Question and Answers.",
      scheduledStartTime: "07:30",
      scheduledEndTime: "08:30",
    };
  }
  return {
    venue: institution,
    mainOutcome: input.isCaseReview ? "Learners will be able to take lessons from a locally experienced event." : "",
    learningObjectives: ["", "", ""],
    targetParticipants: "All Nurses, Nursing students, and other interested healthcare providers.",
    expectedParticipants: 70,
    teachingStrategy: input.isCaseReview ? "Experiential Learning" : "Interactive learning",
    deliveryMode: input.isCaseReview ? "Case presentation and discussion" : "Lecture with group discussion",
    learnerActivities: "Active listening and participation",
    evaluationMethod: "Question and Answers.",
    scheduledStartTime: "07:30",
    scheduledEndTime: "09:30",
  };
}

/** Parse the stored objectives column (JSON array). Tolerates legacy/empty values. */
export function parseLearningObjectives(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return raw.split("\n").map(line => line.trim()).filter(Boolean);
  }
}

export type NckFormSession = {
  name: string;
  eventDateAt: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  presenterName: string | null;
  coPresenterNames?: string[];
  institutionName: string;
  coordinatorName: string;
  venue: string | null;
  mainOutcome: string | null;
  learningObjectives: string[];
  targetParticipants: string | null;
  expectedParticipants: number | null;
  teachingStrategy: string | null;
  deliveryMode: string | null;
  learnerActivities: string | null;
  evaluationMethod: string | null;
};

/** The 15 rows of the NCK form, in order. Objectives are returned as separate lines. */
export function nckFormRows(session: NckFormSession): { label: string; value: string | string[] }[] {
  const presenters = [session.presenterName, ...(session.coPresenterNames ?? [])]
    .filter((name): name is string => Boolean(name?.trim()))
    .join(", ");
  return [
    { label: "Live Event Name/Topic of the session", value: session.name },
    { label: "Name of the CPD provider", value: session.institutionName },
    { label: "Author/Facilitator", value: presenters },
    { label: "Coordinator", value: session.coordinatorName },
    { label: "Description of CPD/Main Outcome", value: session.mainOutcome ?? "" },
    { label: "Venue", value: session.venue ?? "" },
    {
      label: "Date and Time",
      value: formatNckDateTime(session.eventDateAt, session.scheduledStartTime, session.scheduledEndTime),
    },
    {
      label: "Duration in Hours",
      value: formatDurationHours(durationHours(session.scheduledStartTime, session.scheduledEndTime)),
    },
    {
      label: "Live Event Objectives/Learning Outcomes",
      value: session.learningObjectives.map((objective, index) => `${index + 1}. ${objective}`),
    },
    { label: "Target participants", value: session.targetParticipants ?? "" },
    {
      label: "Expected number of participants",
      value: session.expectedParticipants == null ? "" : String(session.expectedParticipants),
    },
    { label: "Teaching Strategy", value: session.teachingStrategy ?? "" },
    { label: "Delivery mode", value: session.deliveryMode ?? "" },
    { label: "Learner Activities", value: session.learnerActivities ?? "" },
    { label: "Method of evaluation", value: session.evaluationMethod ?? "" },
  ];
}

/** Which required form values are still missing for a session (empty list = ready to send). */
export function missingNckFields(session: NckFormSession): string[] {
  const missing: string[] = [];
  for (const row of nckFormRows(session)) {
    const empty = Array.isArray(row.value) ? row.value.length < 3 : !row.value.trim();
    if (empty) missing.push(row.label);
  }
  if (!session.eventDateAt) missing.push("Session date");
  return Array.from(new Set(missing));
}

/** File name in the pattern the coordinator already uses: "... FORM CHM 8 12 26.docx". */
export function nckFormFileName(institutionShortName: string, eventDateAt: string | null): string {
  const match = eventDateAt ? /^(\d{4})-(\d{2})-(\d{2})/.exec(eventDateAt) : null;
  const datePart = match ? ` ${Number(match[3])} ${Number(match[2])} ${match[1].slice(2)}` : "";
  const prefix = institutionShortName.trim() ? `${institutionShortName.trim()} ` : "";
  return `${prefix}CPD SECRET CODE AWARD APPLICATION FORM${datePart}.docx`.replace(/[^A-Za-z0-9 ._-]/g, "");
}

/** Short institution name for file names: "Consolata Hospital Mathari" -> "CHM". */
export function institutionInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(word => /^[A-Za-z]/.test(word))
    .map(word => word[0].toUpperCase())
    .join("")
    .slice(0, 8);
}

export const recordNckCodeSchema = z.object({
  code: z.string().trim().min(2, "Enter the code from NCK.").max(64),
  claimByDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the claim-by date NCK gave."),
});

/** Text for the in-app notice that the NCK code is available. */
export function nckCodeNotice(input: { sessionName: string; claimByDate: string }) {
  return {
    title: "Your NCK CPD code is ready",
    body: `The NCK secret code for "${input.sessionName}" is now in My CPD. Enter it on the NCK WCEA portal by ${formatNckDate(input.claimByDate)} — NCK will not accept it after that date.`,
  };
}
