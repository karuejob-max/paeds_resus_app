/**
 * "Brian just cleared Choking. Your turn?" Pure rules for who is told, and what they are told, when someone on a Code Ready
 * team clears a situation for the first time. Nobody is told twice about the same situation, a teammate who has already
 * cleared it is not nagged, and nobody gets more than a few of these an hour.
 */
export const TEAMMATE_NOTE_TYPE = "teammate_cleared";
export const TEAMMATE_NOTES_MAX_PER_HOUR = 3;

export type TeammateInput = { userId: number; alreadyCleared: boolean; alreadyToldAbout: boolean; notesLastHour: number };
export type TeammateNote = { userId: number; title: string; body: string; actionUrl: string; dedupeKey: string };

export function planTeammateNotes(input: {
  clearerUserId: number;
  clearerFirstName: string;
  trackId: string;
  scenarioId: string;
  situationTitle: string;
  score: number;
  playPath: string;
  teammates: readonly TeammateInput[];
}): TeammateNote[] {
  const who = input.clearerFirstName.trim() || "A teammate";
  return input.teammates
    .filter((t) => t.userId !== input.clearerUserId && !t.alreadyCleared && !t.alreadyToldAbout && t.notesLastHour < TEAMMATE_NOTES_MAX_PER_HOUR)
    .map((t) => ({
      userId: t.userId,
      title: `${who} cleared a situation on your team`,
      body: `${who} just cleared "${input.situationTitle}" with ${input.score}%. You have not cleared it yet. Your turn?`,
      actionUrl: input.playPath,
      dedupeKey: `${TEAMMATE_NOTE_TYPE}:${t.userId}:${input.clearerUserId}:${input.trackId}:${input.scenarioId}`,
    }));
}
