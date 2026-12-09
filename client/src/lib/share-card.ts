/**
 * Draws a shareable achievement card to a PNG with the browser canvas. Everything on the card comes from the caller:
 * nothing is invented, so a card can only show what the learner actually did.
 */
export type ShareCardContent = {
  eyebrow: string;
  headline: string;
  lines: readonly string[];
  footer: string;
  /** One big number the learner earned, e.g. { value: "97%", label: "in 2m 10s" }. */
  stat?: { value: string; label: string };
};

const W = 1080;
const H = 1080;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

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

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + r, r, Math.PI / 2, (3 * Math.PI) / 2); ctx.closePath();
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

/** A monitor-style heartbeat trace with a faint grid, drawn behind the text. */
function heartbeat(ctx: CanvasRenderingContext2D, baseY: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(153,246,228,0.07)"; ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 54) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 54) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  const k = 0.5;
  const beat = (x: number) => [[x, 0], [x + 40, 0], [x + 60, -18], [x + 80, 0], [x + 100, 0], [x + 118, 24], [x + 140, -120], [x + 166, 70], [x + 186, 0], [x + 230, 0], [x + 258, -26], [x + 290, 0], [x + 340, 0]].map(([px, py]) => [px, baseY + py * k]);
  const pts: number[][] = [];
  for (let x = -40; x < W; x += 340) pts.push(...beat(x));
  const trace = () => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); };
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.shadowColor = "rgba(249,115,22,0.95)"; ctx.shadowBlur = 24; ctx.strokeStyle = "rgba(249,115,22,0.6)"; ctx.lineWidth = 6; trace(); ctx.stroke();
  ctx.shadowBlur = 0; ctx.strokeStyle = "rgba(255,237,213,0.95)"; ctx.lineWidth = 3; trace(); ctx.stroke();
  ctx.restore();
}

let markPromise: Promise<HTMLImageElement | null> | null = null;
function loadMark(): Promise<HTMLImageElement | null> {
  markPromise ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = "/brand-mark.png";
  });
  return markPromise;
}

export async function renderShareCard(content: ShareCardContent): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#031c21"); bg.addColorStop(0.55, "#06505c"); bg.addColorStop(1, "#021519");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  glow(ctx, W - 100, 160, 640, "rgba(45,212,191,0.34)");
  glow(ctx, 40, H - 60, 600, "rgba(249,115,22,0.32)");
  heartbeat(ctx, 545);

  // Brand: the real Paeds Resus mark, so people learn to recognise it. Falls back to the wordmark alone if the image cannot load.
  const mark = await loadMark();
  if (mark) {
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    ctx.drawImage(mark, 82, 62, 112, 112); ctx.restore();
  }
  ctx.fillStyle = "#ffffff"; ctx.font = `800 46px ${FONT}`; ctx.fillText("Paeds Resus", mark ? 214 : 90, 134);

  // Eyebrow pill
  ctx.font = `700 28px ${FONT}`;
  const eyebrow = content.eyebrow.toUpperCase();
  const ew = ctx.measureText(eyebrow).width + 56;
  pill(ctx, 90, 214, ew, 58); ctx.fillStyle = "rgba(153,246,228,0.12)"; ctx.fill();
  ctx.strokeStyle = "rgba(153,246,228,0.55)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#99f6e4"; ctx.fillText(eyebrow, 118, 253);

  // Headline
  ctx.fillStyle = "#ffffff"; ctx.font = `800 72px ${FONT}`;
  let y = 372;
  for (const l of wrap(ctx, content.headline, W - 180).slice(0, 3)) { ctx.fillText(l, 90, y); y += 84; }

  // The big number
  if (content.stat) {
    y += 8;
    ctx.font = `900 210px ${FONT}`;
    const g = ctx.createLinearGradient(90, y, 90, y + 200);
    g.addColorStop(0, "#fed7aa"); g.addColorStop(1, "#f97316");
    ctx.fillStyle = g; ctx.shadowColor = "rgba(249,115,22,0.55)"; ctx.shadowBlur = 40;
    y += 190; ctx.fillText(content.stat.value, 84, y);
    ctx.shadowBlur = 0;
    ctx.font = `600 38px ${FONT}`; ctx.fillStyle = "#fed7aa";
    y += 52; ctx.fillText(content.stat.label, 92, y);
    y += 24;
  }

  ctx.font = `500 40px ${FONT}`; ctx.fillStyle = "#e2e8f0"; y += 44;
  for (const line of content.lines) for (const l of wrap(ctx, line, W - 180)) { ctx.fillText(l, 90, y); y += 54; }

  // Footer pill
  ctx.font = `700 34px ${FONT}`;
  const fw = ctx.measureText(content.footer).width + 72;
  pill(ctx, 90, H - 130, fw, 70); ctx.fillStyle = "#ffffff"; ctx.fill();
  ctx.fillStyle = "#053b43"; ctx.fillText(content.footer, 126, H - 83);
  return canvas;
}

export async function shareCardBlob(content: ShareCardContent): Promise<Blob | null> {
  const canvas = await renderShareCard(content);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}
