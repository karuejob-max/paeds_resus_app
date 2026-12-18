import { eq, sql } from "drizzle-orm";
import { codeReadyEvents, users } from "../../drizzle/schema";
import { REFERRAL_CREDIT_CAP_KES, REFERRAL_QUALIFYING_KES } from "@shared/code-ready-reward";
import { sendEmail } from "../email";
import { ENV } from "../_core/env";
import { CodeReadyError } from "./code-ready-teams";
import { referralCreditKes } from "./code-ready-reward";
import { referralCodeForUser } from "./complete-four-referrals";

/**
 * The welcome note to learners who finished BLS or ACLS with Paeds Resus before Code Ready and were counted as paid.
 * Sent once per learner, only when an admin presses the button, and only to people who were actually credited.
 */
type Db = any;
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;
const base = () => (ENV.appBaseUrl || "https://www.paedsresus.com").replace(/\/$/, "");

export function buildGrandfatherNote(input: { firstName: string; finished: "bls" | "acls"; linkMine: string; teamPage: string; creditPerColleagueKes: number }) {
  const subject = "You trained with Paeds Resus. Welcome to Code Ready";
  const opening =
    input.finished === "acls"
      ? "Thank you for completing BLS and ACLS with Paeds Resus. We have moved you into Code Ready, our new home for training with your ward team. Your completed training counts in full: there is nothing more to pay for it."
      : "Thank you for completing BLS with Paeds Resus. We have moved you into Code Ready, our new home for training with your ward team. Your completed BLS counts as your first step, so you do not pay for it again.";
  const next =
    input.finished === "acls"
      ? "Your coursework, certificates and ResusPass stay on your account."
      : `Your next step is ACLS coursework. ${kes(2000)} by M-Pesa opens it, and you pay one step at a time.`;
  const points = [
    `You already have a team, named after you: ${input.firstName}'s team. Share your link and everyone who joins Code Ready through it joins your team, whichever ward or hospital they work in.`,
    `When 2 colleagues you invited have each paid ${kes(REFERRAL_QUALIFYING_KES)}, you get free access to Paeds Resus PALS coursework and simulations. When 5 have, you get NRP as well.`,
    ...(input.creditPerColleagueKes > 0 ? [`You also get ${kes(input.creditPerColleagueKes)} off your own balance for each of those colleagues, up to ${kes(REFERRAL_CREDIT_CAP_KES)}. It is credit, not cash.`] : []),
  ];
  const text = [`Hello ${input.firstName},`, opening, next, points.map((p) => `- ${p}`).join("\n"), `Your link: ${input.linkMine}`, `Your Code Ready page: ${input.teamPage}`, "Thank you for being one of the first to train with us.", "Job Karue, Paeds Resus"].join("\n\n");
  const html = [
    `<p>Hello ${escapeHtml(input.firstName)},</p>`,
    `<p>${escapeHtml(opening)}</p>`,
    `<p>${escapeHtml(next)}</p>`,
    `<ul>${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`,
    `<p>Your link: <a href="${escapeHtml(input.linkMine)}">${escapeHtml(input.linkMine)}</a></p>`,
    `<p><a href="${escapeHtml(input.teamPage)}">Open Code Ready</a></p>`,
    "<p>Thank you for being one of the first to train with us.</p>",
    "<p>Job Karue, Paeds Resus</p>",
  ].join("\n");
  return { subject, text, html };
}

/** Credited learners who have not had the note: user id and what they finished. */
export async function pendingGrandfatherNotes(db: Db): Promise<{ userId: number; finished: "bls" | "acls" }[]> {
  const rows = await db.execute(sql`SELECT p.userId AS userId, MAX(CASE WHEN p.reference LIKE 'grandfather:%:acls:%' THEN 1 ELSE 0 END) AS isAcls
    FROM codeReadyPaymentEntries p
    WHERE p.reference LIKE 'grandfather:%'
      AND NOT EXISTS (SELECT 1 FROM codeReadyEvents e WHERE e.userId = p.userId AND e.kind = 'grandfather_note_sent')
    GROUP BY p.userId LIMIT 2000`);
  return ((rows as any)[0] as any[]).map((r) => ({ userId: Number(r.userId), finished: Number(r.isAcls) ? ("acls" as const) : ("bls" as const) }));
}

export async function sendGrandfatherNote(db: Db, userId: number, finished: "bls" | "acls", adminUserId: number) {
  if (process.env.CODE_READY_TEAMS_ENABLED !== "true") throw new CodeReadyError("bad_request", "Turn Code Ready teams on first, or the link in the note will not open.");
  const claim = await db.transaction(async (tx: Db) => {
    const [sent] = await tx.select({ id: codeReadyEvents.id }).from(codeReadyEvents).where(sql`${codeReadyEvents.userId} = ${userId} AND ${codeReadyEvents.kind} = 'grandfather_note_sent'`).limit(1);
    if (sent) throw new CodeReadyError("bad_request", "This learner has already had the welcome note.");
    const [u] = await tx.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    if (!u?.email) throw new CodeReadyError("bad_request", "This learner has no email address.");
    const res = await tx.insert(codeReadyEvents).values({ teamId: null, userId, kind: "grandfather_note_sent", detail: `By admin ${adminUserId}` });
    return { u, eventId: Number((res as any)[0]?.insertId) };
  });
  const note = buildGrandfatherNote({
    firstName: String(claim.u.name ?? "").trim().split(/\s+/)[0] || "there",
    finished,
    linkMine: `${base()}/code-ready?ref=${referralCodeForUser(userId)}`,
    teamPage: `${base()}/code-ready/team`,
    creditPerColleagueKes: referralCreditKes(),
  });
  const result = await sendEmail({ to: claim.u.email, subject: note.subject, htmlBody: note.html, textBody: note.text });
  if (!result.success) {
    await db.update(codeReadyEvents).set({ kind: "grandfather_note_failed", detail: result.error.slice(0, 500) }).where(eq(codeReadyEvents.id, claim.eventId));
    throw new CodeReadyError("bad_request", `The email did not send: ${result.error}`);
  }
  return { ok: true as const };
}

/** One at a time; a failure for one never stops the rest. */
export async function sendGrandfatherNotes(db: Db, adminUserId: number) {
  const todo = await pendingGrandfatherNotes(db);
  let sent = 0;
  const failed: { userId: number; reason: string }[] = [];
  for (const t of todo) {
    try {
      await sendGrandfatherNote(db, t.userId, t.finished, adminUserId);
      sent += 1;
    } catch (e) {
      failed.push({ userId: t.userId, reason: e instanceof Error ? e.message : "Unknown error" });
    }
  }
  return { sent, failed };
}
