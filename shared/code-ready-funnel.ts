import { CODE_READY_FIRST_PAYMENT_KES, CODE_READY_TOTAL_KES } from "./code-ready-pricing";
import { TEAM_HANDS_ON_MIN_PAID_IN_FULL } from "./code-ready-teams";

/**
 * Code Ready funnel: pure shaping of rows the server has read. Two lanes, each nested so a drop between steps is
 * real: the money lane (account to KES 7,000) and the team lane (among people who paid the first step).
 * Counts come from the payment ledger and team tables, which are exact; nothing here estimates page views.
 */

export type FunnelLearner = {
  userId: number;
  name: string;
  createdAtMs: number;
  /** New account in the window, or moved from NERP or IERP. */
  cohort: "new" | "moved" | "other";
  source: "direct" | "nerp" | "ierp" | "admin" | "none";
  referred: boolean;
  paidKes: number;
  /** What they really paid: the ledger without colleague credit. */
  cashKes: number;
  startedPayment: boolean;
  lastPaymentAtMs: number | null;
  firstPaidAtMs: number | null;
  teamId: number | null;
  everInTeam: boolean;
};
export type FunnelTeam = { id: number; name: string; members: number; dayRequested: boolean };
export type FunnelMpesa = { total: number; completed: number; failed: number; pending: number; topFailures: { reason: string; n: number }[] };

export type FunnelStep = { key: string; label: string; count: number; pctOfFirst: number; lost: number };
export type StuckGroup = { key: string; label: string; hint: string; count: number; people: { userId: number; name: string; paidKes: number; daysIdle: number | null; note?: string }[] };

const DAY = 86_400_000;
const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

function lane(rows: { key: string; label: string; count: number }[]): FunnelStep[] {
  const first = rows[0]?.count ?? 0;
  return rows.map((r, i) => ({ ...r, pctOfFirst: pct(r.count, first), lost: i === 0 ? 0 : Math.max(0, rows[i - 1].count - r.count) }));
}

export function buildFunnel(input: { nowMs: number; sinceMs: number; learners: FunnelLearner[]; teams: FunnelTeam[]; signedOffUserIds: Set<number>; mpesa: FunnelMpesa }) {
  const { nowMs, learners, teams, signedOffUserIds } = input;
  const fresh = learners.filter((l) => l.cohort === "new");
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const paidAtLeast = (rows: FunnelLearner[], kes: number) => rows.filter((l) => l.paidKes >= kes);

  const money = lane([
    { key: "accounts", label: "New accounts", count: fresh.length },
    { key: "started", label: "Started a payment", count: fresh.filter((l) => l.startedPayment || l.paidKes > 0).length },
    { key: "paid_1000", label: `Paid KES ${CODE_READY_FIRST_PAYMENT_KES.toLocaleString("en-KE")}`, count: paidAtLeast(fresh, CODE_READY_FIRST_PAYMENT_KES).length },
    { key: "paid_3000", label: "Paid KES 3,000 (BLS)", count: paidAtLeast(fresh, 3_000).length },
    { key: "paid_5000", label: "Paid KES 5,000", count: paidAtLeast(fresh, 5_000).length },
    { key: "paid_7000", label: `Paid KES ${CODE_READY_TOTAL_KES.toLocaleString("en-KE")} in full`, count: paidAtLeast(fresh, CODE_READY_TOTAL_KES).length },
  ]);

  const paidFirst = paidAtLeast(fresh, CODE_READY_FIRST_PAYMENT_KES);
  const inTeam = paidFirst.filter((l) => l.everInTeam);
  const withColleague = inTeam.filter((l) => l.teamId !== null && (teamById.get(l.teamId)?.members ?? 0) >= 2);
  const dayRequested = withColleague.filter((l) => l.teamId !== null && teamById.get(l.teamId)?.dayRequested);
  const signedOff = dayRequested.filter((l) => signedOffUserIds.has(l.userId));
  const team = lane([
    { key: "paid_1000", label: "Paid the first step", count: paidFirst.length },
    { key: "in_team", label: "In a team", count: inTeam.length },
    { key: "colleague", label: "Team has 2 or more", count: withColleague.length },
    { key: "day_requested", label: "Hands-on day requested", count: dayRequested.length },
    { key: "signed_off", label: "Signed off", count: signedOff.length },
  ]);

  const group = (rows: FunnelLearner[]) => ({ people: rows.length, paid1000: paidAtLeast(rows, CODE_READY_FIRST_PAYMENT_KES).length, full: paidAtLeast(rows, CODE_READY_TOTAL_KES).length, collectedKes: rows.reduce((s, l) => s + l.cashKes, 0) });
  const bySource = {
    direct: group(learners.filter((l) => l.source === "direct" && l.cohort !== "moved")),
    nerp: group(learners.filter((l) => l.source === "nerp")),
    ierp: group(learners.filter((l) => l.source === "ierp")),
    throughALink: group(learners.filter((l) => l.referred)),
  };

  const idle = (l: FunnelLearner) => (l.lastPaymentAtMs ? Math.floor((nowMs - l.lastPaymentAtMs) / DAY) : null);
  const person = (l: FunnelLearner, note?: string) => ({ userId: l.userId, name: l.name, paidKes: l.paidKes, daysIdle: idle(l), note });
  const take = (rows: FunnelLearner[], note?: (l: FunnelLearner) => string) => rows.slice(0, 15).map((l) => person(l, note?.(l)));

  const everyone = learners.filter((l) => l.cohort !== "other" || l.paidKes > 0 || l.startedPayment);
  const stalled = everyone.filter((l) => l.startedPayment && l.paidKes === 0);
  const noTeam = everyone.filter((l) => l.paidKes >= CODE_READY_FIRST_PAYMENT_KES && !l.teamId);
  const idleMidway = everyone.filter((l) => l.paidKes >= CODE_READY_FIRST_PAYMENT_KES && l.paidKes < CODE_READY_TOTAL_KES && l.lastPaymentAtMs !== null && nowMs - l.lastPaymentAtMs > 7 * DAY);
  const strandedFull = everyone.filter((l) => {
    if (l.paidKes < CODE_READY_TOTAL_KES || !l.teamId) return false;
    const fullInTeam = learners.filter((m) => m.teamId === l.teamId && m.paidKes >= CODE_READY_TOTAL_KES).length;
    return fullInTeam < TEAM_HANDS_ON_MIN_PAID_IN_FULL;
  });
  const stuck: StuckGroup[] = [
    { key: "payment_not_completed", label: "Tried to pay but nothing arrived", hint: "Call or message: usually a wrong PIN, no balance or a timed-out prompt.", count: stalled.length, people: take(stalled) },
    { key: "no_team", label: "Paid the first step but have no team", hint: "Offer an open team or ask them to share their link.", count: noTeam.length, people: take(noTeam) },
    { key: "idle_midway", label: "Part-paid, nothing for 7 days or more", hint: "A gentle reminder of the next step usually works.", count: idleMidway.length, people: take(idleMidway) },
    {
      key: "stranded_full",
      label: "Paid in full but their team cannot book the hands-on day yet",
      hint: `A team needs ${TEAM_HANDS_ON_MIN_PAID_IN_FULL} paid in full. Nudge teammates, or place them in another team.`,
      count: strandedFull.length,
      people: take(strandedFull, (l) => {
        const t = l.teamId ? teamById.get(l.teamId) : undefined;
        const full = learners.filter((m) => m.teamId === l.teamId && m.paidKes >= CODE_READY_TOTAL_KES).length;
        return `${t?.name ?? "Team"}: ${full} of ${TEAM_HANDS_ON_MIN_PAID_IN_FULL} paid in full`;
      }),
    },
  ];

  const trendDays = 14;
  const trend = Array.from({ length: trendDays }, (_, i) => {
    const dayStart = Math.floor(nowMs / DAY) * DAY - (trendDays - 1 - i) * DAY;
    return { dayMs: dayStart, firstPayments: learners.filter((l) => l.firstPaidAtMs !== null && l.firstPaidAtMs >= dayStart && l.firstPaidAtMs < dayStart + DAY).length };
  });

  return {
    sinceMs: input.sinceMs,
    money,
    team,
    bySource,
    stuck,
    mpesa: input.mpesa,
    trend,
    movedLearners: learners.filter((l) => l.cohort === "moved").length,
    collectedKes: learners.reduce((s, l) => s + l.cashKes, 0),
    creditedKes: learners.reduce((s, l) => s + Math.max(0, l.paidKes - l.cashKes), 0),
  };
}
export type FunnelReport = ReturnType<typeof buildFunnel>;
