/** Code Ready hands-on day rules (stage 5). Pure: no database. */

/** Paid to the instructor for each learner signed off, from the KES 7,000. Recorded only; money is sent by hand. */
export const INSTRUCTOR_PAY_PER_LEARNER_KES = 1_500;
export const MAX_HANDS_ON_VIDEO_BYTES = 25 * 1024 * 1024;
export const HANDS_ON_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export const REVIEW_SAMPLE_SHARE = 0.2;

/**
 * The days to review for one month: a fifth of them, at least one. Picked by a hash of month and day id, so the
 * instructor cannot know in advance and the list does not change each time the page is opened.
 */
export function reviewSample(dayIds: readonly number[], month: string): number[] {
  if (!dayIds.length) return [];
  const hash = (id: number) => {
    let h = 2166136261;
    for (const ch of `${month}:${id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
  };
  const n = Math.max(1, Math.round(dayIds.length * REVIEW_SAMPLE_SHARE));
  return [...dayIds].sort((a, b) => hash(a) - hash(b)).slice(0, n);
}

export type SignOffFacts = {
  paidInFull: boolean;
  blsCourseDone: boolean;
  aclsCourseDone: boolean;
  blsSimulationsDone: boolean;
  aclsSimulationsDone: boolean;
  blsChecklistPassed: boolean;
  aclsChecklistPassed: boolean;
  videoUploaded: boolean;
  /** BLS only learners are signed off for BLS alone. Defaults to Code Ready (BLS and ACLS). */
  track?: "code_ready" | "bls_only";
  /** The training fee that must be in before sign-off. Defaults to KES 7,000. */
  feeKes?: number;
};

/** Everything still missing before this learner can be signed off, in plain words. Empty means ready. */
export function signOffBlocks(f: SignOffFacts): string[] {
  const acls = f.track !== "bls_only";
  return [
    !f.paidInFull && `Has not paid KES ${(f.feeKes ?? 7_000).toLocaleString("en-US")} in full`,
    !f.blsCourseDone && "BLS coursework not finished",
    !f.blsSimulationsDone && "BLS online simulations not finished",
    acls && !f.aclsCourseDone && "ACLS coursework not finished",
    acls && !f.aclsSimulationsDone && "ACLS online simulations not finished",
    !f.blsChecklistPassed && "BLS skills checklist not complete",
    acls && !f.aclsChecklistPassed && "ACLS skills checklist not complete",
    !f.videoUploaded && "No video uploaded",
  ].filter(Boolean) as string[];
}
