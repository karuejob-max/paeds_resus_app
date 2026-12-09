import { ADULT_ACLS_SCENARIOS } from "@shared/adult-acls-simulation-world";
import type { ShareCardContent } from "./share-card";

export function formatRunTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

/** The riddle: it names the stakes and the numbers the learner really earned, but never the diagnosis, so the only way to find out is to play. */
export function challengeCard(input: { scenarioId: string; score: number; seconds: number }): ShareCardContent {
  const arrest = ADULT_ACLS_SCENARIOS.find((s) => s.id === input.scenarioId)?.initial.phase === "cardiac_arrest";
  return {
    eyebrow: "Run my code",
    headline: arrest ? "Unresponsive. No pulse. Monitor on." : "A patient is getting worse in front of you.",
    stat: { value: `${input.score}%`, label: `in ${formatRunTime(input.seconds)}` },
    lines: ["What do you do first? Can you beat it?", "Same patient. No signup. Two minutes."],
    footer: "Play it at paedsresus.com",
  };
}

export function challengeMessage(score: number, url: string): string {
  return `I ran this code and scored ${score}%. Same patient, no signup, about two minutes. Can you beat me? ${url}`;
}
