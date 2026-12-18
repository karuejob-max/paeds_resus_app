import { describe, expect, it } from "vitest";
import { createBlsChallengeToken, createChallengeToken } from "./challenge-token";
import { blsChallengePreview, challengePreview, withChallengeMeta } from "./challenge-meta";

const shell = `<head><title>Site</title><meta name="description" content="old" /><meta name="robots" content="index, follow" /><meta property="og:title" content="old" /><meta property="og:description" content="old" /><meta property="og:url" content="https://www.paedsresus.com/" /><meta property="og:image" content="https://www.paedsresus.com/og-image.png" /><meta name="twitter:title" content="old" /><meta name="twitter:description" content="old" /></head>`;

describe("challenge link preview", () => {
  const token = createChallengeToken({ scenarioId: "vf-pulseless-vt", score: 97, seconds: 130 });
  it("shows the signed score and time and never the diagnosis", () => {
    const p = challengePreview(token)!;
    expect(p.title).toBe("Can you beat 97%? Run my code");
    expect(p.description).toContain("2m 10s");
    expect(`${p.title} ${p.description}`.toLowerCase()).not.toMatch(/fibrillation|ventricular|asystole|pea\b/);
  });
  it("gives nothing for a forged token", () => { expect(challengePreview(token.replace(".97.", ".100."))).toBeNull(); });
  it("rewrites the tags, keeps the site image and stops indexing", () => {
    const out = withChallengeMeta(shell, challengePreview(token)!, "https://www.paedsresus.com/challenge/x");
    expect(out).toContain('<title>Can you beat 97%? Run my code</title>');
    expect(out).toContain('og:title" content="Can you beat 97%? Run my code"');
    expect(out).toContain('og:url" content="https://www.paedsresus.com/challenge/x"');
    expect(out).toContain("og-image.png");
    expect(out).toContain("noindex");
    expect(out).not.toContain('content="old"');
  });
});

describe("BLS challenge link preview", () => {
  const token = createBlsChallengeToken({ scenarioId: "adult-choking", score: 88 });
  it("shows the signed score and not the situation", () => {
    const p = blsChallengePreview(token)!;
    expect(p.title).toBe("Can you beat 88%? BLS challenge");
    expect(`${p.title} ${p.description}`.toLowerCase()).not.toMatch(/chok/);
  });
  it("gives nothing for a forged or ACLS token", () => {
    expect(blsChallengePreview(token.replace(".88.", ".100."))).toBeNull();
    expect(blsChallengePreview(createChallengeToken({ scenarioId: "vf-pulseless-vt", score: 97, seconds: 130 }))).toBeNull();
  });
});
