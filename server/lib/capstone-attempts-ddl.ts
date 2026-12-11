/** Startup repair for capstone simulation step tracking. Additive and idempotent. */
export const CAPSTONE_ATTEMPTS_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS capstone_step_attempts (
    id BIGINT NOT NULL AUTO_INCREMENT, user_id INT NOT NULL, enrollment_id INT NOT NULL, program_type VARCHAR(16) NOT NULL,
    phase VARCHAR(64) NOT NULL, score INT NOT NULL, passed TINYINT(1) NOT NULL DEFAULT 0,
    user_order_json TEXT NULL, missing_critical_json TEXT NULL, misplaced_json TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY capstone_step_attempts_phase_idx (program_type, phase, created_at), KEY capstone_step_attempts_user_idx (user_id, enrollment_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
