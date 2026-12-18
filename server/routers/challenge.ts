import { z } from "zod";
import { router, publicProcedure } from "../_core/trpc";
import { parseBlsChallengeToken, parseChallengeToken } from "../lib/challenge-token";
import { getDb } from "../db";
import { sharerIsOnCodeReady } from "../lib/challenge-sharer";
import { BLS_SCENARIOS } from "../../shared/bls-simulation-world";
import { ADULT_ACLS_SCENARIOS } from "../../shared/adult-acls-simulation-world";

/** Public: a colleague opening a "Run my code" link needs no account. Returns only the signed score and time. */
export const challengeRouter = router({
  verify: publicProcedure.input(z.object({ token: z.string().max(200) })).query(({ input }) => {
    const claim = parseChallengeToken(input.token);
    if (!claim) return null;
    const scenario = ADULT_ACLS_SCENARIOS.find((s) => s.id === claim.scenarioId);
    return { scenarioId: claim.scenarioId, title: scenario?.title ?? "Adult ACLS case", score: claim.score, seconds: claim.seconds };
  }),
  /** Public: a colleague opening a BLS "Beat my score" link needs no account. Returns only the signed situation and score. */
  verifyBls: publicProcedure.input(z.object({ token: z.string().max(200), ref: z.string().max(20).optional() })).query(async ({ input }) => {
    const claim = parseBlsChallengeToken(input.token);
    if (!claim) return null;
    // A yes or no only, so the page can talk about teams when it is true. Nothing about who the sharer is.
    const sharerOnCodeReady = await sharerIsOnCodeReady(await getDb(), input.ref);
    return { scenarioId: claim.scenarioId, title: BLS_SCENARIOS.find((s) => s.id === claim.scenarioId)?.title ?? "BLS situation", score: claim.score, sharerOnCodeReady };
  }),
});
