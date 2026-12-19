/**
 * One step from a branch name to a running local staging app with made-up data.
 *
 *   pnpm run staging <branch | PR number> [--keep] [--port 3200] [--db-port 3310] [--db-url <local url>]
 *   pnpm run staging --stop-db
 *
 * See docs/LOCAL_STAGING_CHECKLIST.md. Nothing here reads .env or can reach the live database.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { assertStagingDatabaseUrl } from "./guard.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const launcherRepo = path.resolve(here, "../..");

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    keep: { type: "boolean", default: false },
    "stop-db": { type: "boolean", default: false },
    "build-only": { type: "boolean", default: false },
    port: { type: "string", default: "3200" },
    "db-port": { type: "string", default: "3310" },
    "db-url": { type: "string" },
  },
});

const stagingRoot = path.resolve(process.env.STAGING_ROOT || path.join(os.homedir(), "paeds-staging"));
const dbPort = Number(options["db-port"]);
const dataDir = path.join(stagingRoot, "reusable-db");

function stop(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

function findMariaDb() {
  const exe = process.platform === "win32" ? "mariadbd.exe" : "mariadbd";
  const candidates = [process.env.STAGING_MARIADB_HOME];
  for (const parent of [stagingRoot, "C:\\Program Files"]) {
    if (!existsSync(parent)) continue;
    for (const name of readdirSync(parent).sort().reverse()) {
      if (/^mariadb/i.test(name)) candidates.push(path.join(parent, name));
    }
  }
  const home = candidates.find((dir) => dir && existsSync(path.join(dir, "bin", exe)));
  if (!home) {
    stop(`MariaDB was not found. Unzip the Windows "ZIP package" from https://mariadb.org/download/ into ${stagingRoot}, or set STAGING_MARIADB_HOME.`);
  }
  return path.join(home, "bin");
}

const portIsOpen = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });

const sql = (bin, query) =>
  execFileSync(path.join(bin, "mariadb"), ["-uroot", "-h127.0.0.1", `-P${dbPort}`, "--batch", "--skip-column-names", "-e", query], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

// A port on this PC could be a tunnel to somewhere else, so confirm the server is our own.
function assertOurServer(bin) {
  let found;
  try {
    found = sql(bin, "SELECT @@datadir");
  } catch {
    stop(`Something else is listening on port ${dbPort}. Use --db-port with a free port.`);
  }
  if (path.resolve(found.replace(/\\\\/g, "\\")).toLowerCase() !== dataDir.toLowerCase()) {
    stop(`Port ${dbPort} belongs to a different database server (${found}). Use --db-port with a free port.`);
  }
}

async function startDatabase() {
  const bin = findMariaDb();
  if (await portIsOpen(dbPort)) {
    assertOurServer(bin);
    return;
  }
  if (!existsSync(path.join(dataDir, "mysql"))) {
    console.log(`Creating a new local database server in ${dataDir}...`);
    mkdirSync(stagingRoot, { recursive: true });
    execFileSync(path.join(bin, "mariadb-install-db"), [`--datadir=${dataDir}`], { stdio: "ignore" });
  }
  const log = openSync(path.join(stagingRoot, "reusable-db.log"), "a");
  spawn(
    path.join(bin, "mariadbd"),
    // lower-case-table-names=2 keeps table names as written, closer to production than the Windows default.
    ["--no-defaults", `--datadir=${dataDir}`, `--port=${dbPort}`, "--bind-address=127.0.0.1", "--lower-case-table-names=2", "--console"],
    { detached: true, stdio: ["ignore", log, log], windowsHide: true },
  ).unref();
  for (let i = 0; i < 60 && !(await portIsOpen(dbPort)); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await portIsOpen(dbPort))) stop(`The database did not start. See ${path.join(stagingRoot, "reusable-db.log")}`);
  assertOurServer(bin);
  sql(
    bin,
    "CREATE USER IF NOT EXISTS 'staging'@'127.0.0.1' IDENTIFIED BY 'staging_local'; CREATE USER IF NOT EXISTS 'staging'@'localhost' IDENTIFIED BY 'staging_local'; GRANT ALL ON *.* TO 'staging'@'127.0.0.1'; GRANT ALL ON *.* TO 'staging'@'localhost';",
  );
}

if (options["stop-db"]) {
  if (!(await portIsOpen(dbPort))) stop("The staging database is not running.");
  const bin = findMariaDb();
  assertOurServer(bin);
  execFileSync(path.join(bin, "mariadb-admin"), ["-uroot", "-h127.0.0.1", `-P${dbPort}`, "shutdown"]);
  console.log("Staging database stopped.");
  process.exit(0);
}

const target = positionals[0];
if (!target) stop("Usage: pnpm run staging <branch name or PR number> [--keep] [--port 3200]");

const slug = target.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const databaseName = `paeds_staging_${slug.replace(/-/g, "_")}`;
const databaseUrl = options["db-url"] ?? `mysql://staging:staging_local@127.0.0.1:${dbPort}/${databaseName}`;
// Checked before anything else is created or started.
try {
  assertStagingDatabaseUrl(databaseUrl);
} catch (error) {
  stop(error.message);
}

// --- the code under test, in its own folder -------------------------------------------------
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (cwd, ...args) => {
  try {
    return git(cwd, ...args);
  } catch {
    return null;
  }
};

let commit;
if (/^\d+$/.test(target)) {
  if (tryGit(launcherRepo, "fetch", "origin", `pull/${target}/head`) === null) stop(`Could not fetch PR ${target} from origin.`);
  commit = git(launcherRepo, "rev-parse", "FETCH_HEAD");
} else if (tryGit(launcherRepo, "fetch", "origin", target) !== null) {
  commit = git(launcherRepo, "rev-parse", "FETCH_HEAD");
} else {
  commit = tryGit(launcherRepo, "rev-parse", "--verify", `${target}^{commit}`);
  if (!commit) stop(`No branch "${target}" on origin or on this PC.`);
  console.log(`"${target}" is not on origin; using the local copy.`);
}

const worktree = path.join(stagingRoot, "worktrees", slug);
if (existsSync(worktree)) {
  if (git(worktree, "rev-parse", "HEAD") !== commit) {
    // The repo tracks todo.md and TODO.md, which Windows stores as one file and so always shows as edited.
    tryGit(worktree, "checkout", "--", "TODO.md");
    if (tryGit(worktree, "checkout", "--detach", commit) === null) {
      stop(`${worktree} has local edits that block updating it. Save or discard them, then run again.`);
    }
  }
} else {
  git(launcherRepo, "worktree", "add", "--detach", worktree, commit);
}
console.log(`Testing ${target} at ${commit.slice(0, 8)} in ${worktree}`);

const secretFiles = readdirSync(worktree).filter((name) => /^\.env(\.|$)/.test(name) && name !== ".env.example");
if (secretFiles.length) stop(`Remove ${secretFiles.join(", ")} from ${worktree}: staging must not load real keys.`);

console.log("Installing packages...");
const install = spawnSync("pnpm install --frozen-lockfile --reporter=silent", { cwd: worktree, stdio: "inherit", shell: true });
if (install.status !== 0) stop("pnpm install failed.");

// --- environment: nothing from this shell that could reach a real service ---------------------
const passwordFile = path.join(stagingRoot, "staging-password.txt");
if (!existsSync(passwordFile)) writeFileSync(passwordFile, `Staging-${randomBytes(6).toString("hex")}-1\n`);
const password = readFileSync(passwordFile, "utf8").trim();

const KEEP = /^(path|pathext|systemroot|systemdrive|windir|comspec|temp|tmp|userprofile|homedrive|homepath|home|appdata|localappdata|programdata|programfiles.*|number_of_processors|processor_.*|os|lang|term)$/i;
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => KEEP.test(name))),
  DATABASE_URL: databaseUrl,
  JWT_SECRET: "local-staging-secret-0123456789abcdef",
  NODE_ENV: "development",
  PORT: options.port,
  APP_BASE_URL: `http://localhost:${options.port}`,
  AUTO_SEED_FELLOWSHIP_ON_START: "false",
  DISABLE_SCHEDULER: "1",
  STAGING_PASSWORD: password,
};

const runStep = (args) => {
  const result = spawnSync(process.execPath, args, { cwd: worktree, env, stdio: "inherit" });
  if (result.status !== 0) stop(`Failed: node ${args.join(" ")}`);
};

await startDatabase();

const reportPath = path.join(stagingRoot, "reports", `${slug}.json`);
mkdirSync(path.dirname(reportPath), { recursive: true });
const commitFile = path.join(stagingRoot, "reports", `${slug}.commit`);
if (options.keep) {
  const builtFrom = existsSync(commitFile) ? readFileSync(commitFile, "utf8").trim() : null;
  if (!builtFrom) stop(`There is no finished database for "${target}" to keep. Run again without --keep.`);
  if (builtFrom !== commit) {
    console.warn(`WARNING: the kept database was built from ${builtFrom.slice(0, 8)}, the code is now ${commit.slice(0, 8)}. Run without --keep if the schema changed.`);
  }
}
if (!options.keep) {
  rmSync(commitFile, { force: true });
  console.log(`Building a fresh database "${databaseName}" (a few minutes)...`);
  runStep([path.join(here, "build-database.mjs"), reportPath]);
  runStep(["--import", "tsx", path.join(here, "seed.mjs")]);
  writeFileSync(commitFile, `${commit}\n`);
}

console.log(`\nSign in with any address listed by the seed step (for example admin@staging.test). Password: ${password}`);
console.log(`Build report: ${reportPath}`);
if (options["build-only"]) process.exit(0);

if (await portIsOpen(Number(options.port))) stop(`Port ${options.port} is already in use. Run again with --keep --port <free port>.`);
console.log(`Starting the app on http://localhost:${options.port}  (Ctrl+C to stop)\n`);
runStep(["--import", "tsx", "server/_core/index.ts"]);
