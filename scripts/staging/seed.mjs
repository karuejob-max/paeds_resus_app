/**
 * Made-up data for local staging: a hospital, departments and test users.
 * Reuses the maintained QA fixture (scripts/seed-qa-institution.ts) and adds what it lacks.
 * Run from the checkout under test with STAGING_PASSWORD set:
 *   node --import tsx <path to>/scripts/staging/seed.mjs
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { assertStagingDatabaseUrl } from "./guard.mjs";

assertStagingDatabaseUrl(process.env.DATABASE_URL);
const password = process.env.STAGING_PASSWORD;
if (!password) throw new Error("STAGING_PASSWORD is not set.");

const root = process.cwd();
const require = createRequire(path.join(root, "package.json"));
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

const ADMIN = "admin@staging.test";
const SECOND_ADMIN = "admin2@staging.test";

const db = await mysql.createConnection(process.env.DATABASE_URL);
const one = async (sql, params) => (await db.query(sql, params))[0][0];
const insert = async (table, row) => {
  const keys = Object.keys(row);
  const [result] = await db.query(
    `INSERT INTO \`${table}\` (${keys.map((k) => `\`${k}\``).join(",")}) VALUES (${keys.map(() => "?").join(",")})`,
    Object.values(row),
  );
  return result.insertId;
};

const passwordHash = await bcrypt.hash(password, 10);
const addUser = (email, name, extra = {}) =>
  insert("users", { openId: `email:${email}`, email, name, passwordHash, loginMethod: "email", userType: "individual", ...extra });

// The IERS and CPD Portal products come from the migrations; without them nothing institutional works.
for (const productKey of ["iers", "cpd_portal"]) {
  if (!(await one("SELECT id FROM institutionalProducts WHERE productKey = ?", [productKey]))) {
    throw new Error(`Product "${productKey}" is missing after the migration replay (apply-0100).`);
  }
}

await addUser(ADMIN, "Staging Admin");
await addUser(SECOND_ADMIN, "Staging Second Admin");
await addUser("platform@staging.test", "Staging Platform Admin", { role: "admin" });

const qa = spawnSync(process.execPath, ["--import", "tsx", "scripts/seed-qa-institution.ts"], {
  cwd: root,
  encoding: "utf8",
  timeout: 180_000,
  env: {
    ...process.env,
    QA_PRIMARY_ADMIN_EMAIL: ADMIN,
    QA_SECOND_ADMIN_EMAIL: SECOND_ADMIN,
    QA_TEST_PASSWORD: password,
  },
});
if (qa.status !== 0) throw new Error(`seed-qa-institution.ts failed:\n${qa.stderr || qa.stdout || qa.error}`);

const hospital = await one("SELECT id FROM institutionalAccounts WHERE companyName = ?", ["Paeds Resus QA Test Institution"]);
const admin = await one("SELECT id FROM users WHERE email = ?", [ADMIN]);
const now = new Date();

// The QA fixture switches on IERS only.
const cpd = await one("SELECT id FROM institutionalProducts WHERE productKey = 'cpd_portal'");
const subscriptionId = await insert("institutionProductSubscriptions", {
  institutionalAccountId: hospital.id,
  productId: cpd.id,
  subscriptionStatus: "active",
  source: "pilot",
  startsAt: now,
  notes: "Local staging only.",
});
const [capabilities] = await db.query(
  "SELECT capabilityKey FROM institutionalProductCapabilities WHERE productId = ? AND status = 'active'",
  [cpd.id],
);
for (const { capabilityKey } of capabilities) {
  await insert("institutionProductEntitlements", {
    institutionalAccountId: hospital.id,
    productId: cpd.id,
    capabilityKey,
    subscriptionId,
    entitlementStatus: "active",
    startsAt: now,
  });
}

// Two more wards, so that moving or removing someone in one ward can be checked against another.
for (const [departmentName, key] of [["Paediatric Ward", "paeds"], ["Newborn Unit", "newborn"]]) {
  const departmentId = await insert("facility_departments", { institution_id: hospital.id, department_name: departmentName, confirmed_at: now });
  for (const n of [1, 2]) {
    const email = `${key}.nurse${n}@staging.test`;
    const name = `Test ${departmentName} Nurse ${n}`;
    const userId = await addUser(email, name, { providerType: "nurse" });
    const staffMemberId = await insert("institutionalStaffMembers", {
      institutionalAccountId: hospital.id,
      userId,
      staffName: name,
      staffEmail: email,
      staffRole: "nurse",
      department: departmentName,
      facilityDepartmentId: departmentId,
      facilityLinkStatus: "linked",
    });
    await insert("institutionMemberships", {
      institutionalAccountId: hospital.id,
      userId,
      invitedEmail: email,
      staffMemberId,
      membershipStatus: "active",
      acceptedAt: now,
    });
  }
}

// Accept the current legal documents so the consent screen does not block every first sign-in.
const legal = await import(pathToFileURL(path.join(root, "shared/legal-versions.ts")).href);
const versions = legal.LEGAL_DOCUMENT_VERSIONS ?? legal.default.LEGAL_DOCUMENT_VERSIONS;
await db.query(
  "UPDATE users SET termsAcceptedAt = ?, termsVersion = ?, privacyAcceptedAt = ?, privacyVersion = ?",
  [now, versions.termsOfUse, now, versions.privacyPolicy],
);

const [users] = await db.query("SELECT email, name FROM users ORDER BY email");
console.log(`\nSeeded "Paeds Resus QA Test Institution" (made up), IERS and CPD Portal on, ${admin ? users.length : 0} test users:`);
for (const u of users) console.log(`  ${u.email.padEnd(44)} ${u.name}`);
await db.end();
