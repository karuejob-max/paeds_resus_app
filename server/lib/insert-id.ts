/**
 * The id of the row a Drizzle (mysql2) insert just created.
 *
 * `await db.insert(...).values(...)` resolves to `[ResultSetHeader, fields]`, so reading `.insertId`
 * straight off the result gives undefined. 35 call sites did exactly that (found 2026-12-11 when no
 * institution could save a learning target); this accepts the array, the header itself, or a mock.
 * Returns 0 when there is no id.
 */
export function insertIdOf(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  const id = Number((header as { insertId?: number | string | bigint } | null | undefined)?.insertId);
  return Number.isFinite(id) && id > 0 ? id : 0;
}
