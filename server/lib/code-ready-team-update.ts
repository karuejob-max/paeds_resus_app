import { and, eq, isNotNull, sql } from "drizzle-orm";
import { codeReadyEnrollments, codeReadyEvents, users } from "../../drizzle/schema";
import { REFERRAL_CREDIT_CAP_KES, REFERRAL_QUALIFYING_KES } from "@shared/code-ready-reward";
import { sendEmail } from "../email";
import { ENV } from "../_core/env";
import { CodeReadyError } from "./code-ready-teams";
import { referralCreditKes } from "./code-ready-reward";
import { referralCodeForUser } from "./complete-four-referrals";

/**
 * The note to a learner moved from NERP or IERP that explains how teams work now: you already have a team named
 * after you, and everyone who joins through your link is in it. Sent once per learner, only when an admin presses
 * the button, and only while learners can open the page it links to.
 */
type Db = any;
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

export function buildTeamUpdateNote(input: { firstName: string; programme: "nerp" | "ierp"; paidKes: number; linkMine: string; teamPage: string; creditPerColleagueKes: number }) {
  const subject = "Your Code Ready team starts with your link";
  const opening =
    input.paidKes > 0
      ? `Your ${input.programme.toUpperCase()} place is now part of Code Ready from Paeds Resus. What you paid counts: ${kes(input.paidKes)} is on your account, and nothing you had open has closed.`
      : `Your ${input.programme.toUpperCase()} place is now part of Code Ready from Paeds Resus, and nothing you had open has closed.`;
  const teams = `We have also made teams simpler. You no longer set up a ward or a hospital. You already have a team, named after you: ${input.firstName}'s team.`;
  const points = [
    "Share your link. Everyone who joins Code Ready through it joins your team automatically, whichever ward or hospital they work in.",
    "If a colleague already joined through a link you shared, they are in your team now. You can see them on your team page.",
    `When 2 colleagues have each paid ${kes(REFERRAL_QUALIFYING_KES)}, you get free access to Paeds Resus PALS coursework and simulations. When 5 have, you get NRP as well.`,
    ...(input.creditPerColleagueKes > 0
      ? [`You also get ${kes(input.creditPerColleagueKes)} off your own balance for each of those colleagues, up to ${kes(REFERRAL_CREDIT_CAP_KES)}. It is credit, not cash.`]
      : []),
  ];
  const text = [`Hello ${input.firstName},`, opening, teams, points.map((p) => `- ${p}`).join("\n"), `Your link: ${input.linkMine}`, `Your team page: ${input.teamPage}`, "Job Karue, Paeds Resus"].join("\n\n");
  const html = [
    `<p>Hello ${escapeHtml(input.firstName)},</p>`,
    `<p>${escapeHtml(opening)}</p>`,
    `<p>${escapeHtml(teams)}</p>`,
    `<ul>${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`,
    `<p>Your link: <a href="${escapeHtml(input.linkMine)}">${escapeHtml(input.linkMine)}</a></p>`,
    `<p><a href="${escapeHtml(input.teamPage)}">Open your team page</a></p>`,
    "<p>Job Karue, Paeds Resus</p>",
  ].join("\n");
  return { subject, text, html };
}

const base = () => (ENV.appBaseUrl || "https://www.paedsresus.com").replace(/\/$/, "");

export async function sendTeamUpdateNote(db: Db, userId: number, adminUserId: number) {
  if (process.env.CODE_READY_TEAMS_ENABLED !== "true") throw new CodeReadyError("bad_request", "Turn Code Ready teams on first, or the link in the note will not open.");
  const claim = await db.transaction(async (tx: Db) => {
    const [e] = await tx.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1).for("update");
    if (!e?.movedAt) throw new CodeReadyError("bad_request", "Move this learner first.");
    const [sent] = await tx.select({ id: codeReadyEvents.id }).from(codeReadyEvents).where(and(eq(codeReadyEvents.userId, userId), eq(codeReadyEvents.kind, "team_update_sent"))).limit(1);
    if (sent) throw new CodeReadyError("bad_request", "This learner has already had the team update.");
    const [u] = await tx.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    if (!u?.email) throw new CodeReadyError("bad_request", "This learner has no email address.");
    const res = await tx.insert(codeReadyEvents).values({ teamId: null, userId, kind: "team_update_sent", detail: `By admin ${adminUserId}` });
    return { e, u, eventId: Number((res as any)[0]?.insertId) };
  });
  const note = buildTeamUpdateNote({
    firstName: String(claim.u.name ?? "").trim().split(/\s+/)[0] || "there",
    programme: claim.e.movedFrom === "ierp" ? "ierp" : "nerp",
    paidKes: claim.e.paidKes,
    linkMine: `${base()}/code-ready?ref=${referralCodeForUser(userId)}`,
    teamPage: `${base()}/code-ready/team`,
    creditPerColleagueKes: referralCreditKes(),
  });
  const result = await sendEmail({ to: claim.u.email, subject: note.subject, htmlBody: note.html, textBody: note.text });
  if (!result.success) {
    await db.update(codeReadyEvents).set({ kind: "team_update_failed", detail: result.error.slice(0, 500) }).where(eq(codeReadyEvents.id, claim.eventId));
    throw new CodeReadyError("bad_request", `The email did not send: ${result.error}`);
  }
  return { ok: true as const };
}

/** Every moved learner who has not had the note yet. Counts only: nothing is sent. */
export async function pendingTeamUpdates(db: Db): Promise<number[]> {
  const moved = await db.select({ userId: codeReadyEnrollments.userId }).from(codeReadyEnrollments).where(isNotNull(codeReadyEnrollments.movedAt)).limit(5000);
  const sent = await db.select({ userId: codeReadyEvents.userId }).from(codeReadyEvents).where(sql`${codeReadyEvents.kind} IN ('team_update_sent')`).limit(20000);
  const done = new Set<number>(sent.map((r: any) => r.userId));
  return moved.map((m: any) => m.userId as number).filter((id: number) => !done.has(id));
}

/** Sends the note to each of them, one at a time. A failure for one never stops the rest. */
export async function sendTeamUpdatesToAll(db: Db, adminUserId: number) {
  const ids = await pendingTeamUpdates(db);
  let sent = 0;
  const failed: { userId: number; reason: string }[] = [];
  for (const id of ids) {
    try {
      await sendTeamUpdateNote(db, id, adminUserId);
      sent += 1;
    } catch (e) {
      failed.push({ userId: id, reason: e instanceof Error ? e.message : "Unknown error" });
    }
  }
  return { sent, failed };
}
