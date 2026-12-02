/**
 * Modified-Angoff standard setting for the ACLS quiz items. Each reviewer states the chance that a
 * "just competent" provider answers an item correctly. The cut score is the mean of those chances.
 * Scenario pass marks need a different method (borderline-group or bookmark) and are not covered here.
 */
export type AngoffRating = { itemId: string; reviewerId: number; p: number };
export type AngoffSummary = {
  itemsRated: number; reviewers: number; cutPercent: number | null;
  /** Items where reviewers differ by 30+ points: discuss these before trusting the cut score. */
  disagreements: Array<{ itemId: string; min: number; max: number }>;
};

export const ANGOFF_MIN_REVIEWERS = 2;
export const ANGOFF_DISAGREEMENT_POINTS = 30;

export function angoffSummary(ratings: readonly AngoffRating[], itemFilter?: (itemId: string) => boolean): AngoffSummary {
  const byItem = new Map<string, number[]>();
  for (const r of ratings) {
    if (itemFilter && !itemFilter(r.itemId)) continue;
    if (!Number.isFinite(r.p) || r.p < 0 || r.p > 100) continue;
    const list = byItem.get(r.itemId) ?? []; list.push(r.p); byItem.set(r.itemId, list);
  }
  const means = [...byItem.values()].map((v) => v.reduce((a, b) => a + b, 0) / v.length);
  const reviewers = new Set(ratings.filter((r) => !itemFilter || itemFilter(r.itemId)).map((r) => r.reviewerId)).size;
  const disagreements = [...byItem].flatMap(([itemId, v]) => { const min = Math.min(...v), max = Math.max(...v); return max - min >= ANGOFF_DISAGREEMENT_POINTS ? [{ itemId, min, max }] : []; });
  return { itemsRated: byItem.size, reviewers, cutPercent: means.length ? Math.round(means.reduce((a, b) => a + b, 0) / means.length) : null, disagreements };
}

/** Whole-number correct answers needed from n questions at a cut percentage (never below half, never above n). */
export function cutToCorrect(cutPercent: number, n: number): number {
  return Math.min(n, Math.max(Math.ceil(n / 2), Math.ceil((cutPercent / 100) * n - 1e-9)));
}
