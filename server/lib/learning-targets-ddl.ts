import { sql } from "drizzle-orm";
import { LEARNING_METRIC_KEYS } from "./institution-learning-analytics";

/**
 * Migration 0224 at startup: institutionLearningTargets.metricKey gains "nurse_cpd_points"
 * (CPD points per nurse, e.g. NCK's 20 a year). Widening an ENUM is additive; it runs only
 * when the live column lacks the value, and never stops the server if it fails.
 */
export async function ensureLearningTargetMetricKeys(db: any): Promise<string> {
  try {
    const [rows] = await db.execute(sql`SHOW COLUMNS FROM institutionLearningTargets LIKE 'metricKey'`);
    const type = String((Array.isArray(rows) ? rows[0] : undefined)?.Type ?? "");
    if (!type) return "table not found";
    const missing = LEARNING_METRIC_KEYS.filter(key => !type.includes(`'${key}'`));
    if (missing.length === 0) return "up to date";
    const values = LEARNING_METRIC_KEYS.map(key => `'${key}'`).join(",");
    await db.execute(sql.raw(`ALTER TABLE institutionLearningTargets MODIFY COLUMN metricKey ENUM(${values}) NOT NULL`));
    return `added ${missing.join(", ")}`;
  } catch (error) {
    console.error("[0224] could not widen institutionLearningTargets.metricKey", error);
    return "failed";
  }
}
