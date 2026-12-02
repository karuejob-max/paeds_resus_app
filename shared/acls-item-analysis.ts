/** Classical item analysis for ACLS quiz items. Evidence for reviewers, never an automatic change to scoring. */
export type ItemTally = { itemId: string; attempts: number; correct: number };
export type ItemFlag = "check_key" | "too_hard" | "too_easy" | "low_data";
export type ItemStat = ItemTally & { pCorrect: number; flag: ItemFlag | null };

export const MIN_ATTEMPTS_FOR_FLAG = 15;

export function analyseItems(tallies: readonly ItemTally[]): ItemStat[] {
  return tallies.map((t) => {
    const p = t.attempts > 0 ? t.correct / t.attempts : 0;
    const flag: ItemFlag | null = t.attempts < MIN_ATTEMPTS_FOR_FLAG ? "low_data" : p < 0.2 ? "check_key" : p < 0.4 ? "too_hard" : p > 0.97 ? "too_easy" : null;
    return { ...t, pCorrect: Math.round(p * 1000) / 1000, flag };
  }).sort((a, b) => (a.flag === "low_data" ? 1 : 0) - (b.flag === "low_data" ? 1 : 0) || a.pCorrect - b.pCorrect);
}

export const FLAG_TEXT: Record<ItemFlag, string> = {
  check_key: "Very few learners get this right. Check the answer key and wording first.",
  too_hard: "Hard item. Confirm it is fair and taught before this point.",
  too_easy: "Almost everyone gets this right. It adds little evidence of competence.",
  low_data: "Not enough responses yet.",
};
