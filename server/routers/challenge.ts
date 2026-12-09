import { z } from "zod";
import { router, publicProcedure } from "../_core/trpc";
import { parseChallengeToken } from "../lib/challenge-token";
import { ADULT_ACLS_SCENARIOS } from "../../shared/adult-acls-simulation-world";

/** Public: a colleague opening a "Run my code" link needs no account. Returns only the signed score and time. */
export const challengeRouter = router({
  verify: publicProcedure.input(z.object({ token: z.string().max(200) })).query(({ input }) => {
    const claim = parseChallengeToken(input.token);
    if (!claim) return null;
    const scenario = ADULT_ACLS_SCENARIOS.find((s) => s.id === claim.scenarioId);
    return { scenarioId: claim.scenarioId, title: scenario?.title ?? "Adult ACLS case", score: claim.score, seconds: claim.seconds };
  }),
});
