/**
 * Empties the local staging database and rebuilds its tables the way production got them:
 *   1. the Drizzle journal SQL files (drizzle/meta/_journal.json),
 *   2. every scripts/apply-NNNN-*.mjs in number order,
 *   3. whatever drizzle/schema.ts has that steps 1-2 did not produce.
 * Failures in 1-2 are reported, not hidden. Writes <report path> as JSON.
 *
 *   node scripts/staging/build-database.mjs <report.json>
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { assertStagingDatabaseUrl } from "./guard.mjs";

const { database } = assertStagingDatabaseUrl(process.env.DATABASE_URL);
const root = process.cwd(); // the checkout being tested, which may not contain these staging scripts
const require = createRequire(path.join(root, "package.json"));
const mysql = require("mysql2/promise");
const reportPath = process.argv[2];

const admin = new URL(process.env.DATABASE_URL);
const connect = (extra) =>
  mysql.createConnection({
    host: admin.hostname.replace(/^\[|\]$/g, ""),
    port: Number(admin.port || 3306),
    user: decodeURIComponent(admin.username),
    password: decodeURIComponent(admin.password),
    multipleStatements: true,
    ...extra,
  });

{
  const db = await connect();
  await db.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await db.query(`CREATE DATABASE \`${database}\``);
  await db.end();
}

const failures = [];
const firstLine = (text) => String(text).split("\n").find((l) => l.trim())?.trim().slice(0, 300) ?? "";

const journal = JSON.parse(readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8"));
console.log(`Replaying ${journal.entries.length} journal SQL files...`);
{
  const db = await connect({ database });
  for (const { tag } of journal.entries) {
    const chunks = readFileSync(path.join(root, `drizzle/${tag}.sql`), "utf8").split("--> statement-breakpoint");
    for (const sql of chunks.filter((c) => c.trim())) {
      try {
        await db.query(sql);
      } catch (error) {
        failures.push({ step: `${tag}.sql`, error: firstLine(error.message) });
      }
    }
  }
  await db.end();
}

const scripts = readdirSync(path.join(root, "scripts"))
  .filter((f) => /^apply-\d{4}-.*\.mjs$/.test(f))
  .sort();
console.log(`Replaying ${scripts.length} apply scripts...`);
// One-off data resets: nothing to reset in an empty database, and this one never exits by itself.
const DATA_ONLY = new Set(["apply-0100-bls-first-aid-progress-reset.mjs"]);
for (const script of scripts) {
  if (DATA_ONLY.has(script)) continue;
  // Some apply scripts import TypeScript server code, so run them all through tsx.
  const result = spawnSync(process.execPath, ["--import", "tsx", path.join("scripts", script)], {
    cwd: root,
    env: process.env,
    encoding: "utf8",
    timeout: 90_000,
  });
  if (result.status !== 0) {
    const output = `${result.stderr}\n${result.stdout}`;
    const reason = output.split("\n").find((l) => /error|ER_|denied|missing/i.test(l)) ?? firstLine(output);
    failures.push({ step: script, error: result.status === null ? "timed out after 90s" : reason.trim().slice(0, 300) });
  }
}

// drizzle-kit push crashes while reading a MariaDB database, so compare against the schema ourselves.
// `drizzle-kit export` prints the SQL for drizzle/schema.ts without touching any database.
console.log("Checking the result against drizzle/schema.ts...");
const kit = path.join(path.dirname(require.resolve("drizzle-kit")), "bin.cjs");
const exported = execFileSync(process.execPath, [kit, "export"], {
  cwd: root,
  env: process.env,
  encoding: "utf8",
  maxBuffer: 50 * 1024 * 1024,
  timeout: 300_000,
});
const statements = exported
  .slice(exported.indexOf("CREATE "))
  .split(/;\s*\r?\n/)
  .map((s) => s.trim().replace(/;$/, ""))
  .filter(Boolean);

const addedFromSchema = { tables: [], columns: [], enums: [], indexes: [] };
const gapFailures = [];
const db = await connect({ database });
await db.query("SET FOREIGN_KEY_CHECKS = 0");
const rows = async (sql) => (await db.query(sql, [database]))[0];
const tables = new Set((await rows("SELECT LOWER(TABLE_NAME) AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?")).map((r) => r.t));
const columns = new Map(
  (await rows("SELECT LOWER(CONCAT(TABLE_NAME, '.', COLUMN_NAME)) AS c, COLUMN_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?")).map((r) => [r.c, r.type]),
);
const indexes = new Set((await rows("SELECT LOWER(CONCAT(TABLE_NAME, '.', INDEX_NAME)) AS i FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ?")).map((r) => r.i));
const enumValues = (type) => [...type.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]);
const attempt = async (sql, list, label) => {
  try {
    await db.query(sql);
    list.push(label);
  } catch (error) {
    gapFailures.push({ step: label, error: firstLine(error.message) });
  }
};

const newTables = new Set();
for (const sql of statements) {
  const create = sql.match(/^CREATE TABLE `([^`]+)`/);
  if (!create) continue;
  const table = create[1];
  if (!tables.has(table.toLowerCase())) {
    newTables.add(table);
    await attempt(sql, addedFromSchema.tables, table);
    continue;
  }
  for (const line of sql.split("\n").slice(1, -1).map((l) => l.trim().replace(/,$/, ""))) {
    const column = line.match(/^`([^`]+)` (.*)$/);
    if (column) {
      const [, name, definition] = column;
      const have = columns.get(`${table}.${name}`.toLowerCase());
      if (have === undefined) {
        await attempt(`ALTER TABLE \`${table}\` ADD COLUMN ${line}`, addedFromSchema.columns, `${table}.${name}`);
      } else if (definition.startsWith("enum(")) {
        const want = enumValues(definition.slice(0, definition.indexOf(")") + 1));
        const extra = enumValues(have).filter((v) => !want.includes(v));
        if (want.some((v) => !enumValues(have).includes(v))) {
          // Keep values only the migrations know about, so nothing already stored becomes invalid.
          const all = [...want, ...extra].map((v) => `'${v}'`).join(",");
          const changed = definition.replace(/^enum\([^)]*\)/, `enum(${all})`);
          await attempt(`ALTER TABLE \`${table}\` MODIFY COLUMN \`${name}\` ${changed}`, addedFromSchema.enums, `${table}.${name}`);
        }
      }
      continue;
    }
    const unique = line.match(/^CONSTRAINT `([^`]+)` UNIQUE/);
    if (unique && !indexes.has(`${table}.${unique[1]}`.toLowerCase())) {
      await attempt(`ALTER TABLE \`${table}\` ADD ${line}`, addedFromSchema.indexes, `${table}.${unique[1]}`);
    }
  }
}
for (const sql of statements) {
  const index = sql.match(/^CREATE (?:UNIQUE )?INDEX `([^`]+)` ON `([^`]+)`/);
  if (index && !indexes.has(`${index[2]}.${index[1]}`.toLowerCase())) {
    await attempt(sql, addedFromSchema.indexes, `${index[2]}.${index[1]}`);
  } else if (/^ALTER TABLE `([^`]+)` ADD CONSTRAINT .* FOREIGN KEY/.test(sql) && newTables.has(sql.match(/`([^`]+)`/)[1])) {
    await attempt(sql, addedFromSchema.indexes, sql.match(/CONSTRAINT `([^`]+)`/)[1]);
  }
}
const [[{ tableCount }]] = await db.query("SELECT COUNT(*) AS tableCount FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [database]);
await db.end();

const report = { builtAt: new Date().toISOString(), tableCount, replayFailures: failures, addedFromSchema, gapFailures };
if (reportPath) writeFileSync(reportPath, JSON.stringify(report, null, 2));
const n = addedFromSchema;
console.log(`\nTables: ${tableCount}. Replay failures: ${failures.length}. Filled from schema.ts: ${n.tables.length} tables, ${n.columns.length} columns, ${n.enums.length} enums, ${n.indexes.length} indexes.`);
for (const step of new Set(failures.map((f) => f.step))) {
  const mine = failures.filter((f) => f.step === step);
  console.log(`  replay failed: ${step}: ${mine[0].error}${mine.length > 1 ? ` (and ${mine.length - 1} more)` : ""}`);
}
for (const f of gapFailures) console.log(`  COULD NOT FILL ${f.step}: ${f.error}`);
if (gapFailures.length) {
  console.error("Some of drizzle/schema.ts is missing from this database. Do not trust test results until this is fixed.");
  process.exit(1);
}
