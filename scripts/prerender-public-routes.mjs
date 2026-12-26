import { fileURLToPath } from "node:url";
import { mkdir, writeFile, copyFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const routes = [
  "/",
  "/for-institutions",
  "/for-providers",
  "/hospital-preparedness",
  "/resources/hospital-preparedness-kenya",
  "/resources/nurses-emergency-readiness-kenya",
  "/resources/intern-emergency-readiness-kenya",
  "/resources/icpd-cpd-tracking-hospitals-kenya",
  "/resources/near-miss-reporting-without-blame",
  "/resources/emergency-roles-unit-team-leader",
  "/institutional",
  "/about",
  "/resources",
  "/resources/bls-certification-cost-kenya",
  "/resources/acls-course-cost-kenya",
  "/resources/hospital-emergency-readiness-checklist",
  "/resources/paediatric-shock-recognition-first-actions",
  "/training",
  "/training/bls",
  "/training/acls",
  "/training/pals",
  "/training/nrp",
  "/verify",
  "/aha-courses",
  "/fellowship",
  "/for-parents",
  "/code-ready",
];
const port = 4173;
const server = spawn(
  "pnpm",
  ["exec", "vite", "preview", "--host", "127.0.0.1", "--port", String(port)],
  {
    cwd: root,
    stdio: "ignore",
    detached: true,
  }
);

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await fetch(`http://127.0.0.1:${port}/`);
      return;
    } catch {
      await new Promise(resolvePromise => setTimeout(resolvePromise, 250));
    }
  }
  throw new Error("Vite preview server did not start in time");
}

try {
  await waitForServer();
  // The "/" prerender overwrites dist/public/index.html with the home page. Keep the untouched app shell so every other
  // route can start from a neutral page instead of flashing the home page until the app has loaded.
  const shellPath = resolve(root, "dist/public/app-shell.html");
  await copyFile(resolve(root, "dist/public/index.html"), shellPath);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  async function prerender(page, route) {
    // These routes have optional live queries with built-in static fallbacks.
    // Do not hold the production build hostage to those requests.
    const waitUntil =
      route === "/for-providers" ||
      route === "/hospital-preparedness" ||
      route.startsWith("/resources/")
        ? "domcontentloaded"
        : "networkidle";
    await page.goto(`http://127.0.0.1:${port}${route}`, {
      waitUntil,
    });
    const target = resolve(
      root,
      "dist/public",
      route === "/" ? "index.html" : `${route.slice(1)}/index.html`
    );
    await mkdir(resolve(target, ".."), { recursive: true });
    await writeFile(target, await page.content(), "utf8");
    console.log(`Prerendered ${route}`);
  }
  // "/" goes first and alone, exactly as before: every later route starts from the page it leaves behind.
  // The other routes are independent, so a few tabs render them side by side. This keeps Render builds short,
  // because build minutes are billed (see docs/RENDER_BUILD_BUDGET.md).
  const [firstRoute, ...otherRoutes] = routes;
  const firstPage = await context.newPage();
  await prerender(firstPage, firstRoute);
  await firstPage.close();
  const queue = [...otherRoutes];
  const tabs = Math.max(1, Number(process.env.PRERENDER_CONCURRENCY) || 4);
  await Promise.all(
    Array.from({ length: Math.min(tabs, queue.length) }, async () => {
      const page = await context.newPage();
      for (let route = queue.shift(); route; route = queue.shift()) {
        await prerender(page, route);
      }
      await page.close();
    })
  );
  await browser.close();
} finally {
  if (server.pid) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      // The preview process may already have exited after the last page render.
    }
  }
}
