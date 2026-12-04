/** Startup repair for BLS practical skills assessments. Additive and idempotent. */
export const BLS_SKILLS_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS bls_skills_assessments (
    id INT NOT NULL AUTO_INCREMENT, enrollment_id INT NOT NULL, assessor_id INT NOT NULL, checklist_version VARCHAR(16) NOT NULL,
    marks TEXT NOT NULL, passed TINYINT(1) NOT NULL, notes VARCHAR(1000) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY bls_skills_enrollment (enrollment_id, passed)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];
