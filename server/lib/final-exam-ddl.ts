/** Startup repair for the final exam record table. Additive and idempotent; no Drizzle schema entry needed. */
export const FINAL_EXAM_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS final_exam_records (
    id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    program_type VARCHAR(8) NOT NULL,
    score INT NOT NULL,
    passed TINYINT(1) NOT NULL DEFAULT 0,
    source VARCHAR(16) NOT NULL DEFAULT 'uploaded',
    certificate_key TEXT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'submitted',
    entered_by_user_id INT NULL,
    reviewed_by_user_id INT NULL,
    reviewed_at TIMESTAMP NULL,
    rejection_reason TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY final_exam_user_program_uq (user_id, program_type),
    KEY final_exam_status_idx (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
