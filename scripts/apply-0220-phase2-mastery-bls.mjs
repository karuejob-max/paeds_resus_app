import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

// BLS Phase 2 goes live: phase2MasteryCompletions.programType must accept 'bls'. Idempotent.
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  const [tables] = await connection.query("SHOW TABLES LIKE ?", ["phase2MasteryCompletions"]);
  if (tables.length === 0) {
    console.log("[0220] phase2MasteryCompletions is not present; run db:apply-0183 first.");
  } else {
    const [cols] = await connection.query("SHOW COLUMNS FROM phase2MasteryCompletions LIKE 'programType'");
    const type = String(cols[0]?.Type ?? "");
    if (type.includes("'bls'")) {
      console.log("[0220] programType already accepts 'bls'; nothing to do.");
    } else {
      await connection.query("ALTER TABLE phase2MasteryCompletions MODIFY COLUMN programType ENUM('bls','acls','pals','nrp','heartsaver') NOT NULL");
      console.log("[0220] programType now accepts 'bls'.");
    }
  }
} finally {
  await connection.end();
}
