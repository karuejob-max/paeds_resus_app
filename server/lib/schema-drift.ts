import { getTableConfig, MySqlTable } from "drizzle-orm/mysql-core";
import { is, sql } from "drizzle-orm";
import * as schema from "../../drizzle/schema";

/**
 * Schema drift guard.
 *
 * Production has repeatedly fallen behind the Drizzle schema because migrations
 * are applied by hand (for example codeSignalEvents review columns left Code
 * Signal returning HTTP 500). On startup we compare every Drizzle table with the
 * live database, repair ADDITIVE gaps that are provably safe (a missing nullable
 * column, or a NOT NULL column with a simple literal default), and report the rest.
 * It never drops, renames, retypes or deletes anything.
 */

export type ExpectedColumn = {
  table: string;
  column: string;
  sqlType: string;
  notNull: boolean;
  /** SQL literal for a simple default, or null when there is none / it is not a simple literal. */
  defaultLiteral: string | null;
  hasComplexDefault: boolean;
  autoIncrement: boolean;
  primary: boolean;
};

export type DriftReport = {
  checkedAt: string;
  missingTables: string[];
  missingColumns: Array<{ table: string; column: string }>;
  repaired: Array<{ table: string; column: string }>;
  needsManualMigration: Array<{ table: string; column: string; reason: string }>;
  error?: string;
};

function sqlLiteral(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "string") return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
  return null;
}

export function collectExpectedColumns(source: Record<string, unknown> = schema): ExpectedColumn[] {
  const out: ExpectedColumn[] = [];
  for (const value of Object.values(source)) {
    if (!is(value as object, MySqlTable)) continue;
    const config = getTableConfig(value as MySqlTable);
    for (const col of config.columns as any[]) {
      const hasDefault = Boolean(col.hasDefault);
      const literal = hasDefault ? sqlLiteral(col.default) : null;
      out.push({
        table: config.name,
        column: col.name,
        sqlType: col.getSQLType(),
        notNull: Boolean(col.notNull),
        defaultLiteral: literal,
        hasComplexDefault: hasDefault && literal === null,
        autoIncrement: Boolean(col.autoIncrement),
        primary: Boolean(col.primary),
      });
    }
  }
  return out;
}

export function diffSchema(expected: ExpectedColumn[], live: Array<{ table: string; column: string }>) {
  const liveTables = new Set(live.map(r => r.table));
  const liveCols = new Set(live.map(r => `${r.table}.${r.column}`));
  const missingTables = new Set<string>();
  const missing: ExpectedColumn[] = [];
  for (const col of expected) {
    if (!liveTables.has(col.table)) {
      missingTables.add(col.table);
      continue;
    }
    if (!liveCols.has(`${col.table}.${col.column}`)) missing.push(col);
  }
  return { missingTables: Array.from(missingTables).sort(), missing };
}

/** Returns the ALTER statement for a safe additive column, or the reason it needs a human. */
export function planColumnRepair(col: ExpectedColumn): { sql: string } | { reason: string } {
  if (col.primary || col.autoIncrement) return { reason: "primary/auto-increment column" };
  if (col.hasComplexDefault) return { reason: "default is a SQL expression" };
  if (!col.notNull) return { sql: `ALTER TABLE \`${col.table}\` ADD COLUMN \`${col.column}\` ${col.sqlType} NULL` };
  if (col.defaultLiteral !== null)
    return { sql: `ALTER TABLE \`${col.table}\` ADD COLUMN \`${col.column}\` ${col.sqlType} NOT NULL DEFAULT ${col.defaultLiteral}` };
  return { reason: "NOT NULL without a default cannot be added to a table that has rows" };
}

let lastReport: DriftReport | null = null;
export function getLastSchemaDriftReport(): DriftReport | null {
  return lastReport;
}

export async function runSchemaDriftCheck(db: any, options: { repair?: boolean } = {}): Promise<DriftReport> {
  const report: DriftReport = { checkedAt: new Date().toISOString(), missingTables: [], missingColumns: [], repaired: [], needsManualMigration: [] };
  try {
    const result: any = await db.execute(sql`
      SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
    `);
    const rows: any[] = Array.isArray(result?.[0]) ? result[0] : Array.isArray(result) ? result : [];
    const live = rows.map(r => ({ table: String(r.t ?? r.TABLE_NAME), column: String(r.c ?? r.COLUMN_NAME) }));
    if (!live.length) throw new Error("information_schema returned no columns");
    const { missingTables, missing } = diffSchema(collectExpectedColumns(), live);
    report.missingTables = missingTables;
    report.missingColumns = missing.map(m => ({ table: m.table, column: m.column }));
    for (const col of missing) {
      const plan = planColumnRepair(col);
      if ("reason" in plan) {
        report.needsManualMigration.push({ table: col.table, column: col.column, reason: plan.reason });
        continue;
      }
      if (options.repair === false) continue;
      try {
        await db.execute(sql.raw(plan.sql));
        report.repaired.push({ table: col.table, column: col.column });
        console.warn(`[SchemaDrift] repaired missing column ${col.table}.${col.column}`);
      } catch (error) {
        report.needsManualMigration.push({ table: col.table, column: col.column, reason: error instanceof Error ? error.message.slice(0, 160) : "ALTER failed" });
      }
    }
    if (missingTables.length) console.error(`[SchemaDrift] tables missing in the database (run their db:apply script): ${missingTables.join(", ")}`);
    if (report.needsManualMigration.length) console.error(`[SchemaDrift] columns needing a manual migration: ${report.needsManualMigration.map(m => `${m.table}.${m.column}`).join(", ")}`);
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error);
    console.error("[SchemaDrift] check failed:", report.error);
  }
  lastReport = report;
  return report;
}
