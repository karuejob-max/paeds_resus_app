import mysql from "mysql2/promise";

const connection = await mysql.createConnection({
  uri: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA } : undefined,
});

try {
  const [rows] = await connection.query(
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS columnType, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS defaultValue
       FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'codeReadyEnrollments'
        AND column_name = 'pathway'`,
  );
  const column = rows[0];
  const valid = column
    && column.columnType === "enum('code_ready','bls_only')"
    && column.nullable === "NO"
    && column.defaultValue === "code_ready";
  if (!valid) throw new Error(`Unexpected pathway column definition: ${JSON.stringify(column ?? null)}`);

  console.log(JSON.stringify({
    migration: "0242",
    status: "verified",
    readOnly: true,
    verifiedAt: new Date().toISOString(),
    table: "codeReadyEnrollments",
    column,
  }, null, 2));
} finally {
  await connection.end();
}
