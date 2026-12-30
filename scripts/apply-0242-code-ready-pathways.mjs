import mysql from "mysql2/promise";

const connection = await mysql.createConnection({
  uri: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA } : undefined,
});

try {
  const [columns] = await connection.query(
    `SELECT COLUMN_NAME AS name
       FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'codeReadyEnrollments'
        AND column_name = 'pathway'`,
  );

  if (!columns.length) {
    await connection.query(
      `ALTER TABLE codeReadyEnrollments
         ADD COLUMN pathway ENUM('code_ready','bls_only') NOT NULL DEFAULT 'code_ready'
         AFTER source`,
    );
  }

  await connection.query(
    `UPDATE codeReadyEnrollments
        SET pathway = 'code_ready'
      WHERE pathway IS NULL OR pathway = ''`,
  );

  console.log("[0242] Code Ready pathway migration completed.");
} finally {
  await connection.end();
}
