/** Startup repair for ACLS content review and learner flags. Additive and idempotent. */
export const ACLS_REVIEW_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS acls_content_reviews (
    id INT NOT NULL AUTO_INCREMENT, item_id VARCHAR(120) NOT NULL, content_hash VARCHAR(16) NOT NULL, status VARCHAR(20) NOT NULL,
    note TEXT NULL, reviewer_id INT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY acls_content_reviews_item_idx (item_id, id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS acls_content_flags (
    id INT NOT NULL AUTO_INCREMENT, item_id VARCHAR(120) NOT NULL, user_id INT NOT NULL, message TEXT NOT NULL, ticket_id INT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'open', resolution_note TEXT NULL, resolved_by INT NULL, resolved_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY acls_content_flags_item_idx (item_id, status), KEY acls_content_flags_user_idx (user_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS acls_angoff_ratings (
    id INT NOT NULL AUTO_INCREMENT, item_id VARCHAR(120) NOT NULL, reviewer_id INT NOT NULL, p TINYINT UNSIGNED NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY acls_angoff_item_reviewer (item_id, reviewer_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
