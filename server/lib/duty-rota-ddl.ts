/** Startup repair for migration 0207. Must stay identical to scripts/apply-0207-duty-rota.mjs (checked by a test). */
export const DUTY_ROTA_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS institution_duty_shift_codes (
    id INT NOT NULL AUTO_INCREMENT, institution_id INT NOT NULL, code VARCHAR(16) NOT NULL, label VARCHAR(64) NOT NULL,
    kind ENUM('work','off','leave') NOT NULL, start_time VARCHAR(5) NULL, end_time VARCHAR(5) NULL,
    end_day_offset INT NOT NULL DEFAULT 0, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY institution_duty_shift_codes_uq (institution_id, code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS institution_duty_rotas (
    id INT NOT NULL AUTO_INCREMENT, institution_id INT NOT NULL, department_id INT NOT NULL, month VARCHAR(7) NOT NULL,
    version INT NOT NULL DEFAULT 1, status ENUM('published','superseded') NOT NULL DEFAULT 'published',
    source_filename VARCHAR(255) NULL, people_count INT NOT NULL DEFAULT 0, shift_count INT NOT NULL DEFAULT 0,
    published_by_user_id INT NOT NULL, published_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY institution_duty_rotas_dept_month_idx (institution_id, department_id, month, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS institution_duty_entries (
    id INT NOT NULL AUTO_INCREMENT, rota_id INT NOT NULL, institution_id INT NOT NULL, department_id INT NOT NULL,
    staff_member_id INT NOT NULL, user_id INT NULL, duty_date DATE NOT NULL, shift_code VARCHAR(16) NOT NULL,
    kind ENUM('work','off','leave') NOT NULL, label VARCHAR(64) NOT NULL, start_time VARCHAR(5) NULL, end_time VARCHAR(5) NULL,
    end_day_offset INT NOT NULL DEFAULT 0, period ENUM('morning','evening','night') NULL, raw_name VARCHAR(255) NOT NULL,
    PRIMARY KEY (id), KEY institution_duty_entries_date_idx (institution_id, duty_date),
    KEY institution_duty_entries_user_idx (user_id, duty_date), KEY institution_duty_entries_rota_idx (rota_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS institution_duty_name_aliases (
    id INT NOT NULL AUTO_INCREMENT, institution_id INT NOT NULL, alias_key VARCHAR(255) NOT NULL, staff_member_id INT NOT NULL,
    created_by_user_id INT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY institution_duty_name_aliases_uq (institution_id, alias_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS institution_duty_confirmations (
    id INT NOT NULL AUTO_INCREMENT, entry_id INT NOT NULL, institution_id INT NOT NULL, user_id INT NOT NULL,
    duty_date DATE NOT NULL, confirmed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY institution_duty_confirmations_entry_uq (entry_id),
    KEY institution_duty_confirmations_date_idx (institution_id, duty_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS institution_duty_changes (
    id INT NOT NULL AUTO_INCREMENT, institution_id INT NOT NULL, department_id INT NOT NULL, duty_date DATE NOT NULL,
    shift_code VARCHAR(16) NOT NULL, from_staff_member_id INT NOT NULL, to_staff_member_id INT NOT NULL,
    from_name VARCHAR(255) NOT NULL, to_name VARCHAR(255) NOT NULL, reason VARCHAR(500) NOT NULL,
    changed_by_user_id INT NOT NULL, changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY institution_duty_changes_date_idx (institution_id, duty_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
