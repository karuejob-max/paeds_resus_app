/** Startup repair for ACLS real-team rooms. Additive and idempotent. */
export const ACLS_TEAM_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS acls_team_rooms (
    id INT NOT NULL AUTO_INCREMENT, code VARCHAR(8) NOT NULL, scenario_id VARCHAR(64) NOT NULL, seed INT UNSIGNED NOT NULL, host_id INT NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'lobby', step INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, finished_at TIMESTAMP NULL,
    PRIMARY KEY (id), UNIQUE KEY acls_team_rooms_code (code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS acls_team_members (
    id INT NOT NULL AUTO_INCREMENT, room_id INT NOT NULL, user_id INT NOT NULL, role VARCHAR(40) NOT NULL,
    joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY acls_team_members_user (room_id, user_id), UNIQUE KEY acls_team_members_role (room_id, role)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS acls_team_answers (
    id INT NOT NULL AUTO_INCREMENT, room_id INT NOT NULL, step INT NOT NULL, user_id INT NOT NULL, choice INT NOT NULL, correct TINYINT(1) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY acls_team_answers_once (room_id, step, user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
