import { NRP_AT, PALS_AT } from "./referral-share";
import type { CourseJourney, JourneyCourse } from "./training-journey";

/**
 * Stage-completion emails for life support learners.
 *
 * One email per learner at a time: it lists every stage they have finished, with the date, says where they are now
 * and links to the exact next step. A stage is congratulated once (the server keeps a ledger), so a learner who
 * finishes two stages on the same day gets one email, not two.
 */
export type StageKey = "phase_1" | "phase_2" | "phase_3" | "final_exam";

export type CompletedStage = {
  course: JourneyCourse;
  stage: StageKey;
  /** When the learner finished it. Null when the platform has no record of the date (older records). */
  completedAt: Date | null;
};

const COURSE_TITLE: Record<JourneyCourse, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };
const COURSE_ORDER: JourneyCourse[] = ["bls", "acls", "pals", "nrp"];
const STAGE_ORDER: StageKey[] = ["phase_1", "phase_2", "phase_3", "final_exam"];

export function stageLabel(course: JourneyCourse, stage: StageKey, examTrack: "aha" | "paeds_resus" = "aha"): string {
  switch (stage) {
    case "phase_1":
      return course === "bls" ? "Phase 1: online coursework" : "Phase 1: online coursework and AHA eLearning certificates";
    case "phase_2":
      return "Phase 2: online simulations";
    case "phase_3":
      return "Phase 3: hands-on assessment";
    case "final_exam":
      return examTrack === "paeds_resus" && (course === "bls" || course === "acls") ? "Life Support final exam" : "AHA final online exam";
  }
}

/** Short label used in the email subject, for example "BLS Phase 2". */
export function stageShortLabel(course: JourneyCourse, stage: StageKey): string {
  const title = COURSE_TITLE[course];
  return stage === "final_exam" ? `the ${title} final exam` : `${title} ${stage === "phase_1" ? "Phase 1" : stage === "phase_2" ? "Phase 2" : "Phase 3"}`;
}

export function stageKey(s: Pick<CompletedStage, "course" | "stage">): string {
  return `${s.course}:${s.stage}`;
}

export function sortStages<T extends Pick<CompletedStage, "course" | "stage">>(stages: T[]): T[] {
  return [...stages].sort((a, b) => COURSE_ORDER.indexOf(a.course) - COURSE_ORDER.indexOf(b.course) || STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage));
}

/** Stages the journey marks complete. The final exam counts only once it is passed and verified. */
export function completedStagesFromJourneys(journeys: CourseJourney[]): Array<Pick<CompletedStage, "course" | "stage">> {
  const out: Array<Pick<CompletedStage, "course" | "stage">> = [];
  for (const j of journeys) for (const s of j.steps) if (s.status === "complete") out.push({ course: j.course, stage: s.key });
  return sortStages(out);
}

/**
 * The learner's one next step across all courses, in the owner's order: BLS Phase 1 and 2, then ACLS Phase 1 and 2,
 * then Phase 3 and the final exam. The journey builder already holds ACLS back until BLS Phase 2, so the first course
 * with something to do is the right one.
 */
export function overallNextStep(journeys: CourseJourney[]): { course: JourneyCourse; label: string; destination: string; isPhase3: boolean } | null {
  const ordered = [...journeys].sort((a, b) => COURSE_ORDER.indexOf(a.course) - COURSE_ORDER.indexOf(b.course));
  const steps = ordered.flatMap(j => j.next ? [{ course: j.course, label: j.next.label, destination: j.next.destination, isPhase3: j.next.destination.startsWith("/aha-book-session") }] : []);
  // Online work (Phase 1 and 2 of every course, BLS first) comes before the hands-on Phase 3,
  // so an ACLS learner finishes ACLS Phase 2 before being asked for Phase 3 days.
  return steps.find(s => !s.isPhase3) ?? steps[0] ?? null;
}

/** Something the learner is waiting on us for (no step of their own), so the email can say so instead of a link. */
export function waitingOnUs(journeys: CourseJourney[]): string | null {
  for (const j of journeys) {
    const p1 = j.steps.find(s => s.key === "phase_1");
    if (p1 && p1.status !== "complete" && /being verified/i.test(p1.detail)) return `Your ${j.title} AHA eLearning certificates are with us for checking. We will email you when they are verified.`;
  }
  return null;
}

export function formatStageDate(d: Date | null): string {
  if (!d) return "earlier";
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type StageEmailInput = {
  name: string;
  journeys: CourseJourney[];
  completed: CompletedStage[];
  /** Stages this email is congratulating for the first time. Empty for the one-off catch-up. */
  newlyCompleted: Array<Pick<CompletedStage, "course" | "stage">>;
  baseUrl: string;
  examTrack?: "aha" | "paeds_resus";
  kind: "catchup" | "stage";
  programme?: LearnerProgramme;
  /** NERP and IERP: the learner's share code and how many colleagues have paid so far. */
  referral?: { code: string; count: number } | null;
};

const joinNames = (names: string[]) => names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/**
 * "Where you are now": finished courses, progress on started ones, and enrolled courses not opened yet,
 * so an enrolment nobody has started never reads as 0% progress.
 */
export function whereYouAre(journeys: CourseJourney[], _nextCourse: JourneyCourse | null = null): string | null {
  const finished = journeys.filter(j => j.percentComplete >= 100).map(j => `${j.title} finished`);
  const started = journeys.filter(j => j.percentComplete > 0 && j.percentComplete < 100).map(j => `${j.title} ${j.percentComplete}% complete`);
  const untouched = journeys.filter(j => j.percentComplete <= 0).map(j => j.title);
  const parts = [...finished, ...started];
  if (untouched.length) parts.push(`${joinNames(untouched)} not started yet`);
  if (!started.length && !untouched.length) return null;
  return `Where you are now: ${parts.join("; ")}.`;
}

/** The programme a learner is on, which decides the order of their training and what the email offers. */
export type LearnerProgramme = "ierp" | "nerp" | "ilsp" | "aha_direct";

export const PROGRAMME_LABEL: Record<LearnerProgramme, string> = {
  ierp: "IERP",
  nerp: "NERP",
  ilsp: "Life Support Programme (ILSP)",
  aha_direct: "AHA Direct",
};

/**
 * The order of the learner's own training. NERP, IERP and ILSP run BLS then ACLS; a course bought on its own
 * goes straight from its Phase 2 to the hands-on Phase 3, with no other course added.
 */
export function programmeOrderLine(programme: LearnerProgramme | undefined, journeys: CourseJourney[]): string | null {
  const hasAcls = journeys.some(j => j.course === "acls");
  const ladder = "BLS Phase 1 and 2, then ACLS Phase 1 and 2, then the hands-on Phase 3";
  if (programme === "ierp" || programme === "nerp") return `Your ${PROGRAMME_LABEL[programme]} training goes in this order: ${ladder} and your final assessment.`;
  if (programme === "ilsp") return `Your Life Support Programme goes in this order: ${ladder} and the Life Support final exam.`;
  if (programme === "aha_direct") {
    if (hasAcls && journeys.some(j => j.course === "bls")) return `Your training goes in this order: ${ladder} and your final assessment.`;
    if (journeys.length === 1) return `Your ${journeys[0].title} course goes in this order: Phase 1 and 2 online, then the hands-on Phase 3 and your final assessment.`;
    return null;
  }
  return hasAcls ? `The order of your training: ${ladder} and your final assessment.` : null;
}

/** NERP and IERP (the Backbone Offer): bringing colleagues opens PALS and NRP Phase 1 and 2 at no cost. */
export function backboneBonus(programme: LearnerProgramme | undefined, referral: { code: string; count: number } | null | undefined, base: string):
  { text: string[]; html: string } | null {
  if ((programme !== "nerp" && programme !== "ierp") || !referral || referral.count >= NRP_AT) return null;
  const nurse = `${base}/programs/nerp-acls?ref=${referral.code}&utm_source=email&utm_medium=stage&utm_campaign=bring-colleagues-nerp`;
  const intern = `${base}/programs/ierp?ref=${referral.code}&utm_source=email&utm_medium=stage&utm_campaign=bring-colleagues-ierp`;
  const p1 = `A bonus on ${PROGRAMME_LABEL[programme]}: share Paeds Resus with colleagues and PALS and NRP Phase 1 and 2 are free for you. When ${PALS_AT} colleagues enrol in NERP or IERP and pay their first instalment, PALS opens for you, and at ${NRP_AT} colleagues NRP opens too. PALS opens after you finish ACLS, and NRP after PALS. You have ${referral.count} of ${NRP_AT} so far.`;
  return {
    text: [p1, `Your link for nurses: ${nurse}`, `Your link for interns: ${intern}`],
    html: `<p>${esc(p1)}</p><p><a href="${esc(nurse)}">Your link for nurses</a> &nbsp;|&nbsp; <a href="${esc(intern)}">Your link for interns</a></p>`,
  };
}

export function buildStageEmail(input: StageEmailInput): { subject: string; text: string; html: string; nextLink: string | null } {
  const base = input.baseUrl.replace(/\/$/, "");
  const first = input.name.trim().split(/\s+/)[0] || "there";
  const track = input.examTrack ?? "aha";
  const completed = sortStages(input.completed);
  const newly = sortStages(input.newlyCompleted);
  const next = overallNextStep(input.journeys);
  const waiting = next ? null : waitingOnUs(input.journeys);
  const nextLink = next ? `${base}${next.isPhase3 ? "/aha-book-session#availability" : next.destination}` : null;
  const allDone = !next && !waiting && input.journeys.length > 0 && input.journeys.every(j => j.percentComplete >= 100);

  const subject = input.kind === "catchup"
    ? "Well done on your Life Support progress, and your next step"
    : newly.length === 1
      ? `Well done: you have finished ${stageShortLabel(newly[0].course, newly[0].stage)}`
      : `Well done: you have finished ${newly.length} Life Support stages`;

  const opening = input.kind === "catchup" || !newly.length
    ? "Well done on the work you have put into your Life Support training. Here is everything you have completed with Paeds Resus so far."
    : `Congratulations on finishing ${newly.map(s => stageShortLabel(s.course, s.stage)).join(" and ")}. Here is everything you have completed with Paeds Resus so far.`;

  const byCourse = new Map<JourneyCourse, CompletedStage[]>();
  for (const s of completed) byCourse.set(s.course, [...(byCourse.get(s.course) ?? []), s]);

  const textLines: string[] = [`Hello ${first},`, "", opening, ""];
  const htmlParts: string[] = [`<p>Hello ${esc(first)},</p>`, `<p>${esc(opening)}</p>`];
  for (const [course, stages] of byCourse) {
    textLines.push(COURSE_TITLE[course]);
    for (const s of stages) textLines.push(`- ${stageLabel(course, s.stage, track)}: completed ${formatStageDate(s.completedAt)}`);
    textLines.push("");
    htmlParts.push(`<p style="margin:12px 0 4px"><strong>${COURSE_TITLE[course]}</strong></p><ul style="margin:0 0 8px;padding-left:20px">${stages.map(s => `<li>${esc(stageLabel(course, s.stage, track))}: completed ${esc(formatStageDate(s.completedAt))}</li>`).join("")}</ul>`);
  }

  const where = whereYouAre(input.journeys, next?.course ?? null);
  if (where) {
    textLines.push(where, "");
    htmlParts.push(`<p>${esc(where)}</p>`);
  }

  if (next && nextLink) {
    if (next.isPhase3) {
      const p = `Your next step is the hands-on session (Phase 3): practical skills, the simulation assessment and the final assessment. Tell us every day you could attend, and we will set the session on a day that suits you and others. Choosing several days helps us find one quickly.`;
      textLines.push(p, `Choose your days: ${nextLink}`, "");
      htmlParts.push(`<p>${esc(p)}</p><p><a href="${esc(nextLink)}" style="display:inline-block;background:#4338ca;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Choose the days you can attend</a></p>`);
    } else {
      const p = `Your next step: ${next.label}.`;
      textLines.push(p, nextLink, "");
      htmlParts.push(`<p><strong>${esc(p)}</strong></p><p><a href="${esc(nextLink)}" style="display:inline-block;background:#4338ca;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${esc(next.label)}</a></p>`);
    }
  } else if (waiting) {
    textLines.push(waiting, "");
    htmlParts.push(`<p>${esc(waiting)}</p>`);
  } else if (allDone) {
    const done = input.journeys.map(j => j.title);
    const p = `You have finished every stage of ${joinNames(done)}. Your ${done.length > 1 ? "certificates are" : "certificate is"} in My credentials.`;
    textLines.push(p, `${base}/my-credentials`, "");
    htmlParts.push(`<p>${esc(p)}</p><p><a href="${esc(base)}/my-credentials">Open My credentials</a></p>`);
  }

  const order = programmeOrderLine(input.programme, input.journeys);
  const bonus = backboneBonus(input.programme, input.referral, base);
  const help = "If something is in your way, reply to this email and tell us. We would rather help you move than have you stuck.";
  const prefs = `You can switch these progress emails off in your notification settings (Achievement notifications): ${base}/account/notifications`;
  if (order) textLines.push(order, "");
  if (bonus) textLines.push(...bonus.text, "");
  textLines.push(help, "", "Paeds Resus", "", prefs);
  if (order) htmlParts.push(`<p style="color:#475569">${esc(order)}</p>`);
  if (bonus) htmlParts.push(bonus.html);
  htmlParts.push(`<p>${esc(help)}</p><p>Paeds Resus</p><p style="font-size:12px;color:#64748b">You can switch these progress emails off in your <a href="${esc(base)}/account/notifications">notification settings</a>.</p>`);

  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;line-height:1.5">${htmlParts.join("")}</div>`;
  return { subject, text: textLines.join("\n"), html, nextLink };
}
