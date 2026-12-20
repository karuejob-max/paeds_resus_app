import { parseBlsChallengeToken, parseChallengeToken } from "./challenge-token";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const time = (seconds: number) => `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;

/** What a chat app shows under a "Run my code" link, before anyone taps it. Only the signed score and time appear; the diagnosis never does. */
export function challengePreview(token: string): { title: string; description: string } | null {
  const claim = parseChallengeToken(token);
  if (!claim) return null;
  return {
    title: `Can you beat ${claim.score}%? Run my code`,
    description: `A colleague ran this code in ${time(claim.seconds)} and scored ${claim.score}%. Same emergency, no signup, about two minutes. Paeds Resus: practical life-support training for Kenyan hospitals.`,
  };
}

/** The same for a BLS "Beat my score" link. The situation name is not shown: the setup is part of what a colleague is asked to work out. */
export function blsChallengePreview(token: string): { title: string; description: string } | null {
  const claim = parseBlsChallengeToken(token);
  if (!claim) return null;
  return {
    title: `Can you beat ${claim.score}%? BLS challenge`,
    description: `A colleague scored ${claim.score}% on this life-saving situation. Same emergency, no signup, about two minutes. Paeds Resus: practical life-support training for Kenyan hospitals.`,
  };
}

/** Rewrites the link-preview tags of the app shell for one challenge link. Keeps the site image so the preview still shows who we are. */
export function withChallengeMeta(html: string, preview: { title: string; description: string }, url: string): string {
  const t = esc(preview.title); const d = esc(preview.description);
  const setMeta = (src: string, attr: "property" | "name", key: string, value: string) =>
    src.replace(new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`, "i"), `$1${value}$2`);
  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${t}</title>`);
  out = setMeta(out, "name", "description", d);
  out = setMeta(out, "property", "og:title", t);
  out = setMeta(out, "property", "og:description", d);
  out = setMeta(out, "property", "og:url", esc(url));
  out = setMeta(out, "name", "twitter:title", t);
  out = setMeta(out, "name", "twitter:description", d);
  return out.replace(/<meta name="robots" content="[^"]*"\s*\/?>/i, '<meta name="robots" content="noindex, follow" />');
}
