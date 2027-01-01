import mysql from "mysql2/promise";

const connection = await mysql.createConnection({
  uri: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA } : undefined,
});

try {
  await connection.query(`
    ALTER TABLE globalEntitlements
      MODIFY COLUMN programType ENUM('ierp','nerp','paeds_resus_ils','self_pay','code_ready','bls','acls','pals','heartsaver','nrp','instructor') NOT NULL
  `);
  await connection.query(`
    ALTER TABLE globalEntitlementRedemptions
      MODIFY COLUMN programType ENUM('ierp','nerp','paeds_resus_ils','self_pay','code_ready','bls','acls','pals','heartsaver','nrp','instructor') NOT NULL
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS codeReadySponsorships (
      id INT NOT NULL AUTO_INCREMENT,
      entitlementId INT NOT NULL,
      enrollmentId INT NOT NULL,
      userId INT NOT NULL,
      originalAmountKes INT NOT NULL,
      sponsoredKes INT NOT NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY code_ready_sponsorships_entitlement_uq (entitlementId),
      KEY code_ready_sponsorships_user_idx (userId, createdAt),
      KEY code_ready_sponsorships_enrollment_idx (enrollmentId, createdAt)
    ) ENGINE=InnoDB
  `);
  console.log("[0243] Code Ready sponsorship entitlement migration completed.");
} finally {
  await connection.end();
}
