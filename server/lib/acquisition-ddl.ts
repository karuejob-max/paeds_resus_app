/** First-touch acquisition per user. Additive and idempotent. */
export const ACQUISITION_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS user_acquisition (
    user_id INT NOT NULL, source VARCHAR(64) NOT NULL, medium VARCHAR(64) NOT NULL, campaign VARCHAR(80) NOT NULL DEFAULT '',
    ref VARCHAR(32) NOT NULL DEFAULT '', landing VARCHAR(120) NOT NULL DEFAULT '', referrer_host VARCHAR(120) NOT NULL DEFAULT '',
    first_seen_at TIMESTAMP NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id), KEY acq_source (source, medium), KEY acq_campaign (campaign)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
