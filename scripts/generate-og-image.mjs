/**
 * Generates the 1200×630 link-preview cards in client/public: the site card and one each for nurses (NERP) and interns (IERP).
 * Brand rule: the icon only (brand-mark.png), never on a white box.
 * Run: node scripts/generate-og-image.mjs   (CHROMIUM_PATH overrides the browser)
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client/public");
const mark = (await readFile(path.join(publicDir, "brand-mark.png"))).toString("base64");

const cards = [
  { file: "og-image.png", label: "Hospital Preparedness", lines: ["Prepared people.", "Prepared teams.", "Prepared hospitals."] },
  { file: "og-nerp.png", label: "NERP for Nurses", lines: ["Nurses: BLS and ACLS.", "From KES 2,500", "by M-Pesa."] },
  { file: "og-ierp.png", label: "IERP for Interns", lines: ["Interns: BLS and ACLS.", "KES 15,000 in instalments,", "from KES 2,500 by M-Pesa."] },
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const card of cards) {
  await page.setContent(`<style>
    body{margin:0;width:1200px;height:630px;background:#1b3d3d;color:#fff;font-family:Inter,Arial,sans-serif;position:relative}
    body>*{position:absolute;left:84px;white-space:nowrap}
    img{top:76px;width:92px;height:92px}
    .label{left:200px;top:104px;font-size:30px;font-weight:700}
    .head{top:224px;font-size:66px;font-weight:800;line-height:1.05}
    .foot{top:512px;font-size:29px;opacity:.9}</style>
    <img src="data:image/png;base64,${mark}">
    <div class="label">Paeds Resus · ${card.label}</div>
    <div class="head">${card.lines.join("<br>")}</div>
    <div class="foot">paedsresus.com · Kenya</div>`);
  await page.screenshot({ path: path.join(publicDir, card.file) });
  console.log(`Wrote ${card.file}`);
}
await browser.close();
