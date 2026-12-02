/** Startup repair for ACLS role drills. Additive and idempotent. */
export const ACLS_DRILL_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS acls_role_drills (
    id INT NOT NULL AUTO_INCREMENT, user_id INT NOT NULL, role VARCHAR(40) NOT NULL, seed INT UNSIGNED NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'open', correct INT NULL, total INT NULL, passed TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at TIMESTAMP NULL,
    PRIMARY KEY (id), KEY acls_role_drills_user_idx (user_id, role, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS acls_role_runs (
    id INT NOT NULL AUTO_INCREMENT, user_id INT NOT NULL, role VARCHAR(40) NOT NULL, scenario_id VARCHAR(64) NOT NULL, seed INT UNSIGNED NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'open', answers_json TEXT NULL, correct INT NULL, total INT NULL, passed TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at TIMESTAMP NULL,
    PRIMARY KEY (id), KEY acls_role_runs_user_idx (user_id, role, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS acls_item_responses (
    id BIGINT NOT NULL AUTO_INCREMENT, user_id INT NOT NULL, item_id VARCHAR(100) NOT NULL, correct TINYINT(1) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY acls_item_responses_item_idx (item_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
