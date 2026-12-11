import { sql } from "drizzle-orm";

/**
 * One-off, idempotent text fix (2026-12-11): the maternity preset was spelled "Gyenocology".
 * Rewrites the stored label in every department-like text column. Lookups already accept both
 * spellings (shared/clinical-departments.ts aliases), so this only changes what people read.
 */
const WRONG = "Obstetrics and Gyenocology";
const RIGHT = "Obstetrics and Gynaecology";

export async function fixGynaecologySpelling(db: any): Promise<number> {
  let changed = 0;
  try {
    const [cols] = await db.execute(sql`
      SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND DATA_TYPE IN ('varchar','text') AND (LOWER(COLUMN_NAME) LIKE '%department%' OR COLUMN_NAME IN ('name','departmentName','label'))
    `);
    for (const row of (cols as Array<{ t: string; c: string }>) ?? []) {
      if (!/^[A-Za-z0-9_]+$/.test(row.t) || !/^[A-Za-z0-9_]+$/.test(row.c)) continue;
      if (row.c !== "departmentName" && row.c !== "name" && row.c !== "label" && !/department/i.test(row.c)) continue;
      if ((row.c === "name" || row.c === "label") && !/department/i.test(row.t)) continue;
      try {
        const [result] = await db.execute(sql.raw(
          `UPDATE \`${row.t}\` SET \`${row.c}\` = REPLACE(\`${row.c}\`, '${WRONG}', '${RIGHT}') WHERE \`${row.c}\` LIKE '%${WRONG}%'`,
        ));
        changed += Number((result as any)?.affectedRows ?? 0);
      } catch (error) {
        console.warn(`[department-spelling] skipped ${row.t}.${row.c}:`, error instanceof Error ? error.message.slice(0, 120) : error);
      }
    }
  } catch (error) {
    console.error("[department-spelling] failed", error);
  }
  return changed;
}
