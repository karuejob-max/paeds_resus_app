/**
 * Draws a shareable achievement card to a PNG with the browser canvas. Everything on the card comes from the caller:
 * nothing is invented, so a card can only show what the learner actually did.
 */
export type ShareCardContent = {
  eyebrow: string;
  headline: string;
  lines: readonly string[];
  footer: string;
};

const W = 1080;
const H = 1080;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) { out.push(line); line = w; } else line = test;
  }
  if (line) out.push(line);
  return out;
}

export function renderShareCard(content: ShareCardContent): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0f172a"); g.addColorStop(1, "#1e3a8a");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(120, 130, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 40px sans-serif"; ctx.fillText("Paeds Resus", 180, 145);
  ctx.fillStyle = "#93c5fd"; ctx.font = "600 34px sans-serif"; ctx.fillText(content.eyebrow.toUpperCase(), 90, 290);
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 78px sans-serif";
  let y = 390;
  for (const l of wrap(ctx, content.headline, W - 180)) { ctx.fillText(l, 90, y); y += 92; }
  ctx.font = "44px sans-serif"; ctx.fillStyle = "#e2e8f0"; y += 30;
  for (const line of content.lines) for (const l of wrap(ctx, line, W - 180)) { ctx.fillText(l, 90, y); y += 60; }
  ctx.fillStyle = "#93c5fd"; ctx.font = "34px sans-serif"; ctx.fillText(content.footer, 90, H - 90);
  return canvas;
}

export async function shareCardBlob(content: ShareCardContent): Promise<Blob | null> {
  const canvas = renderShareCard(content);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}
