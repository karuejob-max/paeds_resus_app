import mysql from "mysql2/promise";

const connection = await mysql.createConnection({
  uri: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA } : undefined,
});

try {
  const [columns] = await connection.query(`
    SELECT TABLE_NAME AS tableName, COLUMN_TYPE AS columnType
      FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND ((table_name IN ('globalEntitlements','globalEntitlementRedemptions') AND column_name = 'programType')
         OR (table_name = 'codeReadySponsorships' AND column_name IN ('entitlementId','sponsoredKes')))
     ORDER BY tableName, column_name
  `);
  const [tables] = await connection.query(`
    SELECT COUNT(*) AS count
      FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = 'codeReadySponsorships'
  `);
  const enumRows = columns.filter((row) => row.tableName === "globalEntitlements" || row.tableName === "globalEntitlementRedemptions");
  const ok = Number(tables[0]?.count ?? 0) === 1 && enumRows.length === 2 && enumRows.every((row) => String(row.columnType).includes("'code_ready'"));
  console.log(JSON.stringify({ migration: "0243", status: ok ? "verified" : "failed", readOnly: true, sponsorshipTable: Number(tables[0]?.count ?? 0) === 1, enumSupport: enumRows.map((row) => ({ table: row.tableName, supportsCodeReady: String(row.columnType).includes("'code_ready'") })), columns }, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await connection.end();
}
