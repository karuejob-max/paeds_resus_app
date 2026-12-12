/**
 * Startup DDL for stage-completion emails, Phase 3 day requests and the Paeds Resus Life Support final exam.
 * Additive and idempotent; no Drizzle schema entry needed.
 */
export const LIFE_SUPPORT_MILESTONES_DDL: string[] = [
  // One row per learner, course and stage once it has been congratulated (or deliberately skipped as a baseline).
  `CREATE TABLE IF NOT EXISTS life_support_stage_emails (
    id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    course VARCHAR(8) NOT NULL,
    stage VARCHAR(16) NOT NULL,
    completed_at TIMESTAMP NULL,
    kind VARCHAR(16) NOT NULL,
    sent_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ls_stage_email_uq (user_id, course, stage),
    KEY ls_stage_email_sent_idx (sent_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  // Days a learner ready for Phase 3 says they could attend. Never a booking.
  `CREATE TABLE IF NOT EXISTS phase3_day_requests (
    id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    courses VARCHAR(64) NOT NULL,
    dates_json TEXT NOT NULL,
    time_pref VARCHAR(16) NOT NULL DEFAULT 'any',
    note TEXT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'open',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY phase3_day_request_user_uq (user_id),
    KEY phase3_day_request_status_idx (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  // A learner is told about a matching session once per session.
  `CREATE TABLE IF NOT EXISTS phase3_request_invites (
    id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    schedule_id INT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY phase3_invite_uq (user_id, schedule_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  // Paeds Resus Life Support final exam attempts (BLS, ACLS). The answer key never leaves the server.
  `CREATE TABLE IF NOT EXISTS life_support_exam_attempts (
    id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    course VARCHAR(8) NOT NULL,
    question_ids TEXT NOT NULL,
    answers_json TEXT NULL,
    score INT NULL,
    passed TINYINT(1) NULL,
    started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    submitted_at TIMESTAMP NULL,
    PRIMARY KEY (id),
    KEY ls_exam_user_course_idx (user_id, course)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
