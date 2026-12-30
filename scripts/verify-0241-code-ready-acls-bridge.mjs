import mysql from "mysql2/promise";
const connection = await mysql.createConnection({ uri: process.env.DATABASE_URL, ssl: process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA } : undefined });
try {
  const [tables] = await connection.query(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('codeReadyAclsBridges','codeReadyAclsBridgeAttempts')`);
  const [indexes] = await connection.query(`SELECT table_name AS tableName, index_name AS indexName FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name IN ('codeReadyAclsBridges','codeReadyAclsBridgeAttempts') AND index_name IN ('code_ready_acls_bridge_user_uq','code_ready_acls_bridge_enrollment_uq','code_ready_acls_bridge_attempt_uq','code_ready_acls_bridge_attempt_idem_uq')`);
  const requiredUniqueIndexes = [...new Set(indexes.map(i => `${i.tableName}.${i.indexName}`))];
  if (tables.length !== 2 || requiredUniqueIndexes.length !== 4) throw new Error(`Expected 2 tables and 4 required indexes; found ${tables.length} and ${requiredUniqueIndexes.length}`);
  console.log(JSON.stringify({ migration: '0241', status: 'verified', readOnly: true, verifiedAt: new Date().toISOString(), tables: tables.map(t => t.name), requiredUniqueIndexes }, null, 2));
} finally { await connection.end(); }
