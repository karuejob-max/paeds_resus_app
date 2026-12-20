import { ADULT_ACLS_SCENARIOS } from "@shared/adult-acls-simulation-world";
import { BLS_SCENARIOS } from "@shared/bls-simulation-world";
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
    lines: ["What do you do first? Can you beat it?", "Same emergency. No signup. Two minutes."],
    footer: "Play it at paedsresus.com",
  };
}

export function challengeMessage(score: number, url: string, team = false): string {
  return team
    ? `I ran this code and scored ${score}% while getting our team Code Ready. Same emergency, no signup, about two minutes. Beat my score, then join me. ${url}`
    : `I ran this code and scored ${score}%. Same emergency, no signup, about two minutes. Can you beat me? ${url}`;
}

/** The BLS riddle: the situation as it is first told to the learner (never the answer), and the score they really earned. */
export function blsChallengeCard(input: { scenarioId: string; score: number }): ShareCardContent {
  const def = BLS_SCENARIOS.find((s) => s.id === input.scenarioId);
  return {
    eyebrow: "Beat my score",
    headline: def?.subtitle ?? "Someone needs your help right now.",
    stat: { value: `${input.score}%`, label: "on a BLS situation" },
    lines: ["What do you do first? Can you beat it?", "Same emergency. No signup. Two minutes."],
    footer: "Play it at paedsresus.com",
  };
}

export function blsChallengeMessage(score: number, url: string, team = false): string {
  return team
    ? `I scored ${score}% on a BLS emergency while getting our team Code Ready. Same emergency, no signup, about two minutes. Beat my score, then join me. ${url}`
    : `I scored ${score}% on a BLS emergency. Same emergency, no signup, about two minutes. Can you beat me? ${url}`;
}

/** What a visitor is told after a BLS challenge: always true to the two numbers. */
export function compareBlsChallenge(mine: number, theirs: number): string {
  if (mine > theirs) return `You beat the challenge: ${mine}% to ${theirs}%.`;
  if (mine === theirs) return `You matched the challenge: ${mine}% each.`;
  return `The challenge was ${theirs}% and you scored ${mine}%. One more go?`;
}
