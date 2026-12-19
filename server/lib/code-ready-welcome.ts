import { and, eq } from "drizzle-orm";
import { codeReadyEnrollments, codeReadyEvents, users } from "../../drizzle/schema";
import { CODE_READY_TOTAL_KES, moveLegacyLearner } from "@shared/code-ready-pricing";
import { sendEmail } from "../email";
import { ENV } from "../_core/env";
import { CodeReadyError } from "./code-ready-teams";
import { cardPrices } from "./code-ready-rate";

/**
 * The welcome note to a learner moved from NERP or IERP, in the wording the owner approved on 16 Dec 2026, plus the eCard choice added that evening.
 * Sent only when an admin presses the button for that learner, once, and only while learners can actually open
 * the team page the note links to.
 */
type Db = any;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

export function buildWelcomeNote(input: {
  /** Today's card prices, from cardPrices(). */
  addOns: { label: string; usd: number; kes: number }[]; firstName: string; programme: "nerp" | "ierp"; paidKes: number; keepsAclsCard: boolean; cardBought: boolean; link: string }) {
  const { balanceKes } = moveLegacyLearner({ paidKes: input.paidKes, keepsAclsCard: input.keepsAclsCard });
  const toGo = balanceKes > 0 ? `${kes(balanceKes)} to go.` : "Nothing more to pay.";
  const card = input.cardBought
    ? balanceKes > 0 ? `${kes(balanceKes)} to go.` : "Nothing more to pay."
    : input.keepsAclsCard
      ? `Your AHA ACLS card stays included: ${toGo} If you would rather not take the card, you can drop it and pay ${kes(CODE_READY_TOTAL_KES)} in total. Anything already paid above that stays as credit, not cash back.`
      : `You chose not to take the AHA ACLS card: ${toGo}`;
  const points = [`What you paid counts: ${kes(input.paidKes)} is on your account.`, "Nothing you had open has closed.", card];
  const opening = `Your ${input.programme.toUpperCase()} place is now part of Code Ready from Paeds Resus.`;
  const promise = "Code Ready is more than a certificate. It is you and your team staying ready to save lives: adults and children, together. We walk with your team through the hard moments of a code, help you learn from every one, and keep you ready for the next.";
  const eCards = input.addOns.map((c) => `${c.label.replace(" card", " eCard")}: USD ${c.usd} (about ${kes(c.kes)} today)`);
  const choice = "You choose. Stay with Paeds Resus certificates, or add any AHA eCard now or later. When 2 colleagues join you, you get free access to Paeds Resus PALS coursework and simulations; when 5 join, NRP as well. A colleague counts once they have paid KES 3,000.";
  const cardsIntro = "AHA eCard add-ons, priced in US dollars:";
  const subject = "You're in Code Ready, and nothing you paid is lost";
  const text = [`Hello ${input.firstName},`, opening, points.map((p) => `- ${p}`).join("\n"), choice, [cardsIntro, ...eCards.map((c) => `- ${c}`)].join("\n"), promise, `Start or join your team: ${input.link}`, "Job Karue, Paeds Resus"].join("\n\n");
  const html = [
    `<p>Hello ${escapeHtml(input.firstName)},</p>`,
    `<p>${escapeHtml(opening)}</p>`,
    `<ul>${points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`,
    `<p>${escapeHtml(choice)}</p>`,
    `<p>${escapeHtml(cardsIntro)}</p>`,
    `<ul>${eCards.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>`,
    `<p>${escapeHtml(promise)}</p>`,
    `<p><a href="${escapeHtml(input.link)}">Start or join your team</a></p>`,
    "<p>Job Karue, Paeds Resus</p>",
  ].join("\n");
  return { subject, text, html };
}

export async function sendWelcomeNote(db: Db, userId: number, adminUserId: number) {
  if (process.env.CODE_READY_TEAMS_ENABLED !== "true") {
    throw new CodeReadyError("bad_request", "Turn Code Ready teams on first, or the link in the note will not open for the learner.");
  }
  // Claim before sending, with the enrolment row locked, so two presses cannot send two notes.
  const claim = await db.transaction(async (tx: Db) => {
    const [e] = await tx.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1).for("update");
    if (!e?.movedAt) throw new CodeReadyError("bad_request", "Move this learner first.");
    const [sent] = await tx.select({ id: codeReadyEvents.id }).from(codeReadyEvents).where(and(eq(codeReadyEvents.userId, userId), eq(codeReadyEvents.kind, "welcome_sent"))).limit(1);
    if (sent) throw new CodeReadyError("bad_request", "Their welcome note has already been sent.");
    const [u] = await tx.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    if (!u?.email) throw new CodeReadyError("bad_request", "This learner has no email address.");
    const res = await tx.insert(codeReadyEvents).values({ teamId: null, userId, kind: "welcome_sent", detail: `By admin ${adminUserId}` });
    return { e, u, eventId: Number((res as any)[0]?.insertId) };
  });
  const note = buildWelcomeNote({
    addOns: (await cardPrices(db)).cards,
    firstName: String(claim.u.name ?? "").trim().split(/\s+/)[0] || "there",
    programme: claim.e.movedFrom === "ierp" ? "ierp" : "nerp",
    paidKes: claim.e.paidKes,
    keepsAclsCard: claim.e.keepsAclsCard ?? true,
    cardBought: !!claim.e.aclsCardBoughtAt,
    link: `${(ENV.appBaseUrl || "https://www.paedsresus.com").replace(/\/$/, "")}/code-ready/team`,
  });
  const result = await sendEmail({ to: claim.u.email, subject: note.subject, htmlBody: note.html, textBody: note.text });
  if (!result.success) {
    // Release the claim so it can be tried again.
    await db.update(codeReadyEvents).set({ kind: "welcome_failed", detail: result.error.slice(0, 500) }).where(eq(codeReadyEvents.id, claim.eventId));
    throw new CodeReadyError("bad_request", `The email did not send: ${result.error}`);
  }
  return { ok: true as const };
}
