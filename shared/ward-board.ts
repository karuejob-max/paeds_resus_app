/**
 * The ward board: how a Code Ready team is doing across the Life Support simulations, as one picture.
 * Pure rules (no database, no clock) so the server and the page tell the same story and the rules are easy to test.
 *
 * Team first, not a league table: the headline is what the TEAM has cleared and what nobody on it has cleared yet,
 * because a team is only as ready as its weakest situation. Teammates see first names only.
 *
 * Adding another Life Support simulation (PALS, NRP, ...) is one entry in `boardTracks`: nothing else changes.
 */
export const BOARD_PASS_MARK = 70;
/** A run counts as "played this week" for this long. */
export const BOARD_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type BoardTrack = {
  /** `ahaPracticeLabAttempts.trackId` */
  trackId: string;
  programme: string;
  label: string;
  /** Only runs on this scenario version count; older versions scored different situations. Omit to count all. */
  currentVersion?: string;
  /** Where a teammate goes to play one of this track's situations. */
  playPath: (scenarioId: string) => string;
  scenarios: readonly { id: string; title: string }[];
};

export type BoardMember = { userId: number; firstName: string; isYou: boolean };
export type BoardAttempt = {
  userId: number;
  trackId: string;
  scenarioId: string;
  score: number;
  passed: boolean;
  criticalFailure: boolean;
  scenarioVersion?: string | null;
  createdAtMs: number;
};

export type BoardCell = { userId: number; bestScore: number | null; cleared: boolean };
export type BoardSituation = {
  id: string;
  title: string;
  playPath: string;
  cells: BoardCell[];
  clearedBy: number;
  teamBest: { score: number; firstName: string } | null;
  /** Nobody on the team has cleared it. */
  needsHand: boolean;
};
export type BoardTrackView = { trackId: string; programme: string; label: string; situations: BoardSituation[]; cleared: number; total: number };
export type BoardMemberRow = { userId: number; firstName: string; isYou: boolean; cleared: number; total: number; runsThisWeek: number; lastPlayedMs: number | null };
export type NextForTeam = { trackId: string; scenarioId: string; title: string; playPath: string; reason: string };

export type WardBoard = {
  tracks: BoardTrackView[];
  members: BoardMemberRow[];
  team: { cleared: number; total: number; percent: number; needsHand: number; runsThisWeek: number };
  next: NextForTeam | null;
};

/** "Cleared" is the same rule the Phase 2 gate uses: 70 or more, no critical failure, current version. */
export function isClearedAttempt(a: BoardAttempt, track: Pick<BoardTrack, "currentVersion">): boolean {
  if (a.score < BOARD_PASS_MARK || a.criticalFailure) return false;
  if (track.currentVersion && a.scenarioVersion && a.scenarioVersion !== track.currentVersion) return false;
  return true;
}

export function buildWardBoard(input: { tracks: readonly BoardTrack[]; members: readonly BoardMember[]; attempts: readonly BoardAttempt[]; nowMs: number }): WardBoard {
  const { tracks, members, attempts, nowMs } = input;
  const memberIds = new Set(members.map((m) => m.userId));
  const trackById = new Map(tracks.map((t) => [t.trackId, t] as const));
  const mine = attempts.filter((a) => memberIds.has(a.userId) && trackById.has(a.trackId));

  const trackViews: BoardTrackView[] = tracks.map((track) => {
    const situations: BoardSituation[] = track.scenarios.map((s) => {
      const runs = mine.filter((a) => a.trackId === track.trackId && a.scenarioId === s.id && (!track.currentVersion || !a.scenarioVersion || a.scenarioVersion === track.currentVersion));
      const cells: BoardCell[] = members.map((m) => {
        const own = runs.filter((a) => a.userId === m.userId);
        return { userId: m.userId, bestScore: own.length ? Math.max(...own.map((a) => a.score)) : null, cleared: own.some((a) => isClearedAttempt(a, track)) };
      });
      const best = cells.filter((c) => c.bestScore !== null).sort((a, b) => (b.bestScore as number) - (a.bestScore as number))[0];
      const clearedBy = cells.filter((c) => c.cleared).length;
      return {
        id: s.id,
        title: s.title,
        playPath: track.playPath(s.id),
        cells,
        clearedBy,
        teamBest: best ? { score: best.bestScore as number, firstName: members.find((m) => m.userId === best.userId)?.firstName ?? "Teammate" } : null,
        needsHand: clearedBy === 0,
      };
    });
    return { trackId: track.trackId, programme: track.programme, label: track.label, situations, cleared: situations.filter((s) => s.clearedBy > 0).length, total: situations.length };
  });

  const memberRows: BoardMemberRow[] = members.map((m) => {
    let cleared = 0;
    let total = 0;
    for (const t of trackViews) for (const s of t.situations) {
      total += 1;
      if (s.cells.find((c) => c.userId === m.userId)?.cleared) cleared += 1;
    }
    const own = mine.filter((a) => a.userId === m.userId);
    return {
      userId: m.userId, firstName: m.firstName, isYou: m.isYou, cleared, total,
      runsThisWeek: own.filter((a) => nowMs - a.createdAtMs <= BOARD_WEEK_MS && nowMs >= a.createdAtMs).length,
      lastPlayedMs: own.length ? Math.max(...own.map((a) => a.createdAtMs)) : null,
    };
  }).sort((a, b) => b.cleared - a.cleared || (b.lastPlayedMs ?? 0) - (a.lastPlayedMs ?? 0) || a.firstName.localeCompare(b.firstName));

  const total = trackViews.reduce((n, t) => n + t.total, 0);
  const cleared = trackViews.reduce((n, t) => n + t.cleared, 0);
  const needsHand = total - cleared;
  const runsThisWeek = memberRows.reduce((n, m) => n + m.runsThisWeek, 0);

  return {
    tracks: trackViews,
    members: memberRows,
    team: { cleared, total, percent: total ? Math.round((cleared / total) * 100) : 0, needsHand, runsThisWeek },
    next: pickNext(trackViews),
  };
}

/** The situation the team should play next: one nobody has cleared, in the order of the tracks, so foundations come first. */
function pickNext(tracks: readonly BoardTrackView[]): NextForTeam | null {
  for (const t of tracks) {
    const s = t.situations.find((x) => x.needsHand);
    if (s) {
      const tried = s.cells.some((c) => c.bestScore !== null);
      return { trackId: t.trackId, scenarioId: s.id, title: s.title, playPath: s.playPath, reason: tried ? "Someone has tried it, but nobody on the team has cleared it yet." : "Nobody on the team has played it yet." };
    }
  }
  return null;
}

/** One plain line for the top of the board. Only says what is true. */
export function boardHeadline(board: Pick<WardBoard, "team">, teamName: string): string {
  const { cleared, total, needsHand, runsThisWeek } = board.team;
  if (!total) return `${teamName} has no simulations to clear yet.`;
  if (cleared === total) return `${teamName} has cleared every situation. Keep each other sharp: play again and beat your own scores.`;
  if (cleared === 0) return `${teamName} has not cleared a situation yet. The first one is the hardest to start.`;
  return `${teamName} has cleared ${cleared} of ${total} situations. ${needsHand} ${needsHand === 1 ? "is" : "are"} still waiting for someone on the team${runsThisWeek ? `, and the team played ${runsThisWeek} ${runsThisWeek === 1 ? "run" : "runs"} this week` : ""}.`;
}
