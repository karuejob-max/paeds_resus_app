import mysql from "mysql2/promise";

const connection = await mysql.createConnection({ uri: process.env.DATABASE_URL, ssl: process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA } : undefined });
try {
  await connection.query(`CREATE TABLE IF NOT EXISTS codeReadyAclsBridges (
    id INT AUTO_INCREMENT PRIMARY KEY,
    userId INT NOT NULL,
    codeReadyEnrollmentId INT NOT NULL,
    externalEmail VARCHAR(320) NULL,
    videoPreworkCompletedAt TIMESTAMP NULL,
    selfAssessmentStartedAt TIMESTAMP NULL,
    status ENUM('not_started','in_progress','submitted','needs_review','accepted','revision_requested') NOT NULL DEFAULT 'not_started',
    lastSubmittedAt TIMESTAMP NULL,
    reviewedAt TIMESTAMP NULL,
    reviewedByUserId INT NULL,
    reviewerNote TEXT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY code_ready_acls_bridge_user_uq (userId),
    UNIQUE KEY code_ready_acls_bridge_enrollment_uq (codeReadyEnrollmentId)
  ) ENGINE=InnoDB`);
  await connection.query(`CREATE TABLE IF NOT EXISTS codeReadyAclsBridgeAttempts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bridgeId INT NOT NULL,
    userId INT NOT NULL,
    attemptNumber INT NOT NULL,
    score INT NOT NULL,
    passThreshold INT NOT NULL DEFAULT 70,
    weakAreas TEXT NULL,
    scoreEvidenceKey VARCHAR(512) NULL,
    scoreEvidenceFileName VARCHAR(255) NULL,
    completionEvidenceKey VARCHAR(512) NULL,
    completionEvidenceFileName VARCHAR(255) NULL,
    status ENUM('submitted','needs_review','accepted','revision_requested') NOT NULL DEFAULT 'submitted',
    idempotencyKey VARCHAR(128) NOT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY code_ready_acls_bridge_attempt_uq (bridgeId, attemptNumber),
    UNIQUE KEY code_ready_acls_bridge_attempt_idem_uq (idempotencyKey),
    KEY code_ready_acls_bridge_attempt_bridge_idx (bridgeId, createdAt)
  ) ENGINE=InnoDB`);
  console.log('[0241] ACLS Bridge migration completed.');
} finally { await connection.end(); }
