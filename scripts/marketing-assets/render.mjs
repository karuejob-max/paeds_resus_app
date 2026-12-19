// Renders the share image and WhatsApp posters from HTML. Run: node scripts/marketing-assets/render.mjs [outDir]
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import { mkdir, readFile } from "node:fs/promises";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const out = resolve(process.argv[2] ?? `${root}/dist/marketing`);
await mkdir(out, { recursive: true });
const logo = `data:image/png;base64,${(await readFile(`${root}/client/public/paeds-resus-logo-brand.png`)).toString("base64")}`;
const TEAL = process.env.BRAND_TEAL ?? "#1b3d3d", ORANGE = process.env.BRAND_ORANGE ?? "#c2410c";

const page = (w, h, body) => `<html><body style="margin:0;width:${w}px;height:${h}px;font-family:Inter,sans-serif;background:${TEAL};color:#fff;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;padding:${Math.round(w * 0.07)}px">${body}</body></html>`;
const brand = `<div style="display:flex;align-items:center;gap:16px"><img src="${logo}" style="height:64px;background:#fff;border-radius:12px;padding:6px"/><span style="font-size:30px;font-weight:700">Paeds Resus · Hospital Preparedness</span></div>`;
const foot = (line) => `<div style="font-size:28px;opacity:.9">${line}</div>`;
const pill = (t) => `<span style="display:inline-block;background:${ORANGE};padding:10px 22px;border-radius:999px;font-weight:700;font-size:28px">${t}</span>`;
const h = (t, size = 84) => `<div style="font-size:${size}px;font-weight:800;line-height:1.05">${t}</div>`;
const p = (t, size = 34) => `<div style="font-size:${size}px;line-height:1.35;opacity:.92">${t}</div>`;

const assets = [
  ["share-image", 1200, 630, page(1200, 630, `${brand}<div>${h("Prepared people.<br/>Prepared teams.<br/>Prepared hospitals.", 66)}</div>${foot("paedsresus.com · Kenya")}`)],
  ["poster-nurses", 1080, 1350, page(1080, 1350, `${brand}<div>${pill("The Backbone Offer · NERP")}<div style="height:28px"></div>${h("Specially for<br/>Kenya's nurses.")}<div style="height:24px"></div>${p("Emergency readiness with AHA ACLS and Paeds Resus BLS certification. KES 15,000 in total, payable in instalments from KES 2,500.")}<div style="height:20px"></div>${p("Start by uploading your nursing licence. An expired one is accepted.", 30)}</div>${foot("paedsresus.com/programs/nerp-acls<br/>0706 781 260 | 0710 606 854")}`)],
  ["poster-interns", 1080, 1350, page(1080, 1350, `${brand}<div>${pill("The Backbone Offer · IERP")}<div style="height:28px"></div>${h("Walk into your first<br/>emergency prepared.")}<div style="height:24px"></div>${p("Coursework, role-based team simulations and practical progression during internship. KES 15,000, payable in instalments from KES 2,500.")}</div>${foot("paedsresus.com/programs/ierp<br/>0706 781 260 | 0710 606 854")}`)],
  ["poster-hospitals", 1080, 1350, page(1080, 1350, `${brand}<div>${pill("For hospitals")}<div style="height:28px"></div>${h("Where is your<br/>weakest link?")}<div style="height:24px"></div>${p("People. Teams. Systems. Habits. A prepared hospital has all four. In 20 minutes we can show you where to start: ILSP, IERS with ResusGPS, Care Signal and Code Signal, and the ICPD Portal.")}</div>${foot("paedsresus.com/hospital-preparedness<br/>0706 781 260 | 0710 606 854")}`)],
];
const exe = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe, args: ["--no-sandbox"] } : {});
for (const [name, w, hh, html] of assets) {
  const pg = await browser.newPage({ viewport: { width: w, height: hh } });
  await pg.setContent(html, { waitUntil: "load" });
  await pg.screenshot({ path: `${out}/${name}.png` });
  console.log("wrote", `${out}/${name}.png`);
}
await browser.close();
