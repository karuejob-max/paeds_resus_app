/** Startup repair for the owner-alert tables. Additive and idempotent; no Drizzle schema entry needed. */
export const OWNER_ALERT_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS owner_alert_settings (
    user_id INT NOT NULL, event_key VARCHAR(48) NOT NULL,
    in_app_muted TINYINT(1) NOT NULL DEFAULT 0, email_muted TINYINT(1) NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, event_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS owner_alert_seen (
    id INT NOT NULL AUTO_INCREMENT, dedupe_key VARCHAR(190) NOT NULL, baseline TINYINT(1) NOT NULL DEFAULT 0,
    detail VARCHAR(255) NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY owner_alert_seen_key_uq (dedupe_key), KEY owner_alert_seen_created_idx (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
