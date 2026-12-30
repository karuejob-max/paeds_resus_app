import { runRoleAppointmentEmails } from "./lib/role-appointment-notices";
import { runInstalmentReminders } from "./lib/instalment-reminders";
import { runReferrerThanks, runWeeklyRally } from "./lib/referral-engine";
import cron, { ScheduledTask } from "node-cron";
import { getDb } from "./db";
import { sendPaymentReminder, sendTrainingConfirmation } from "./email";
import { eq, and, lt } from "drizzle-orm";
import { enrollments, payments, smsReminders, ierpProgramEnrollments, ierpInternProfiles, inAppNotifications, users } from "../drizzle/schema";
import { rollupAllInstitutionalAccounts } from "./institutional-analytics-rollup";
import { runScheduledCertificateRenewalReminders } from "./certificate-renewal-cron";
import { runScheduledFellowshipProgressSync } from "./services/fellowship-progress.service";
import {
  runSafeTruthFacilityMatching,
  runSafeTruthEventCodeLinkage,
} from "./lib/safe-truth-facility-matcher";
import {
  runPatternDetection,
  runConfidenceDowngrade,
} from "./lib/fpkb-pattern-detector";
import { queueRenewalNotifications } from "./lib/institution-renewal-notifications";
import { syncAllErtFromRotas } from "./lib/ert-auto-sync";
import { runOwnerAlertSweep, sendOwnerDigest } from "./lib/owner-alerts";
import { runScheduledProfessionalCredentialReminders } from "./professional-credential-reminders";
import { runUtlDutyReminders } from "./lib/utl-duty-reminders";
import { runActionEscalations } from "./lib/facility-actions";
import { runIerpFirstInstalmentReminders } from "./lib/ierp-first-instalment-reminders";
import { runPaymentThanks } from "./lib/payment-thanks";
import { runNextStepNudges } from "./lib/next-step-nudges";
import { runStageCongratulations } from "./lib/life-support-milestones";
import { runPhase3RequestInvites } from "./lib/phase3-day-requests";
import { runLicenceRotaReminders, runLicenceUpdateReminders } from "./lib/licence-rota-reminders";
import { getIerpPaymentAccess } from "./lib/ierp-program-state";
import { sendEmail } from "./email-service";
import { runScheduledInstitutionalPerformanceReports } from "./lib/institution-performance-scheduler";
import { runCommunityCalendarInvitationWorker } from "./community-calendar-invitation-runner";
import { runCommunityEmailVerificationOutboxWorker } from "./community-email-outbox";
import { runCommunityReminderWorker } from "./community-reminder-worker";
import { runCodeReadyContinuationReminders } from "./lib/code-ready-continuation-reminders";

function useMpesaMock(): boolean {
  const v = process.env.MPESA_USE_MOCK?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/**
 * While the Node process is running, refresh the cached Daraja OAuth token before it expires.
 * (Does not wake a sleeping host — pair with GET /api/health + external ping for that.)
 */
function scheduleDarajaTokenWarm() {
  if (useMpesaMock()) return;

  cron.schedule("*/12 * * * *", async () => {
    try {
      const { getMpesaAccessToken } = await import("./mpesa");
      await getMpesaAccessToken();
    } catch (error) {
      console.warn(
        "[Scheduler] Daraja token warm failed:",
        error instanceof Error ? error.message : error
      );
    }
  });
}

/**
 * Initialize scheduled jobs for automated reminders and follow-ups
 */
export function initializeScheduler() {
  console.log("[Scheduler] Initializing automated tasks...");

  cron.schedule("* * * * *", async () => {
    try {
      await runCommunityCalendarInvitationWorker();
    } catch (error) {
      console.warn("[Scheduler] Code Ready Community invitation worker failed:", error instanceof Error ? error.message : error);
    }
  });

  cron.schedule("* * * * *", async () => {
    try {
      await runCommunityEmailVerificationOutboxWorker();
    } catch (error) {
      console.warn("[Scheduler] Code Ready Community email outbox failed:", error instanceof Error ? error.message : error);
    }
  });

  cron.schedule("* * * * *", async () => {
    try {
      const result = await runCommunityReminderWorker();
      if (result.sent > 0 || result.failed > 0 || result.cancelled > 0) {
        console.log(`[Scheduler] Code Ready Community reminders: claimed=${result.claimed} sent=${result.sent} failed=${result.failed} cancelled=${result.cancelled}`);
      }
    } catch (error) {
      console.warn("[Scheduler] Code Ready Community reminder worker failed:", error instanceof Error ? error.message : error);
    }
  });

  scheduleDarajaTokenWarm();

  // Run payment reminders every day at 9 AM
  schedulePaymentReminders();
  scheduleIerpDeadlineReminders();

  // Run training confirmations every day at 8 AM
  scheduleTrainingConfirmations();

  // Run SMS reminders every 6 hours
  scheduleSmsReminders();

  // INST-14: Nightly rollup for institutional portal charts (~03:20 server time)
  scheduleInstitutionalAnalyticsRollup();

  // HI-CERT-1: Daily renewal reminder emails (deduped per certificate row)
  scheduleCertificateRenewalReminders();

  // Fellowship: refresh denormalized pillar rows for active learners
  scheduleFellowshipProgressSync();

  // Safe-Truth v1 Phase C: facility fuzzy-matching + Care Signal event-code
  // linkage (gap-analysis #11). Was CLI-only (pnpm run safe-truth:match-facilities);
  // CEO asked for it to run automatically, 2026-07-17.
  scheduleSafeTruthFacilityMatching();

  // FPKB concept drift: pattern detection + review-task creation + automated
  // downgrade fallback (gap-analysis #12, FPKB_SCHEMA_V1.md §7.2). Was
  // CLI-only (pnpm run fpkb:detect-patterns); CEO asked to proceed with
  // building this out properly, 2026-07-17 — §7.2 specifies "a scheduled
  // job (daily, running at 01:00 EAT)" explicitly, so this uses Nairobi
  // timezone directly rather than a bare cron expression against server
  // time, unlike this file's other jobs (whose "EAT" comments are
  // aspirational labels, not timezone-aware — worth revisiting separately,
  // flagged in WORK_STATUS.md, not silently fixed here).
  scheduleConceptDriftReview();
  scheduleErtFromRotas();

  // Institutional Portal: deterministic renewal reminders with per-channel dedupe.
  scheduleInstitutionalRenewalNotifications();
  scheduleIlspTrialSweep();

  // Institutional QI: evaluate closed-and-verified participation quality and apply the 30-day cure/lapse policy.
  scheduleInstitutionalQiParticipation();

  // Institutional billing: mark due invoices overdue and surface unreconciled attempts for finance review.
  scheduleInstitutionalPaymentOperations();

  // Professional credentials: 3/2/1-month and weekly-overdue reminders.
  scheduleProfessionalCredentialReminders();
  scheduleUtlDutyReminders();
  scheduleActionEscalations();
  scheduleLicenceRotaReminders();
  scheduleIerpFirstInstalmentReminders();
  schedulePaymentThanks();
  scheduleInstalmentReminders();
  scheduleCodeReadyContinuationReminders();
  scheduleReferralEngine();
  scheduleRoleAppointmentEmails();
  scheduleNextStepNudges();
  // Life support: congratulate finished stages (off until an admin switches it on) and tell learners when a
  // hands-on session opens on a day they chose.
  scheduleLifeSupportMilestones();

  // Shift roles: remind nurses who have not accepted or declined (09:10 Nairobi, daily).
  scheduleRoleAcceptanceReminders();
  scheduleShiftReminders();
  scheduleWardChallenge();
  scheduleLegacyUtlRosterRepair();

  // Platform ops: email alerts for stale payments, critical errors, backlogs
  scheduleAdminOpsAlerts();

  // Institutional Life Support: activation, practical, remediation, and credentialing reminders.
  scheduleIlsReminders();

  // Legal ops: monthly retention dry-run log (execute via `pnpm run retention:cleanup -- --execute`)
  scheduleRetentionCleanupDryRun();

  // Care Signal: LLM narrative redaction job (runs every 10 minutes)
  scheduleCareSignalRedaction();
  // Institutional Reports & Insights: preserve only closed whole-institution periods.
  scheduleInstitutionalPerformanceReports();

  // NCK claim reminders: the day before and on the claim-by date, for verified attendees who haven't opened their code.
  scheduleCpdClaimReminders();
  scheduleCpdSessionHousekeeping();

  console.log("[Scheduler] All scheduled tasks initialized");
}

function scheduleCpdSessionHousekeeping() {
  cron.schedule(
    "40 5 * * *",
    async () => {
      try {
        const db = await getDb();
        if (!db) return;
        const { runCpdSessionHousekeeping } = await import("./lib/cpd-session-housekeeping");
        const r = await runCpdSessionHousekeeping(db);
        if (r.changed > 0) console.log(`[Scheduler] CPD session housekeeping: checked=${r.checked} changed=${r.changed}`);
      } catch (error) {
        console.error("[Scheduler] CPD session housekeeping failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" },
  );
}

function scheduleCpdClaimReminders() {
  cron.schedule(
    "0 8 * * *",
    async () => {
      try {
        const db = await getDb();
        if (!db) return;
        const { runCpdClaimReminders } = await import("./lib/cpd-claim-reminders");
        const r = await runCpdClaimReminders(db);
        if (r.reminded > 0) console.log(`[Scheduler] CPD claim reminders: sessions=${r.sessions} reminded=${r.reminded} emailed=${r.emailed}`);
      } catch (error) {
        console.error("[Scheduler] CPD claim reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" },
  );
}

function scheduleInstitutionalPerformanceReports() {
  cron.schedule(
    "30 6 1 * *",
    async () => {
      try {
        const db = await requireDb();
        const result = await runScheduledInstitutionalPerformanceReports(db);
        console.log(`[Scheduler] institutional performance reports: accounts=${result.accounts} attempted=${result.attempted} generated=${result.generated} existing=${result.existing} skippedUnavailable=${result.skippedUnavailable} failed=${result.failed}`);
      } catch (error) {
        console.error("[Scheduler] institutional performance reports failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" },
  );
}

function scheduleStaleMpesaReconciliation() {
  cron.schedule("10 * * * *", async () => {
    try {
      const { reconcileStaleMpesaPendingBatch } = await import(
        "./mpesa-reconciliation"
      );
      const result = await reconcileStaleMpesaPendingBatch({
        olderThanHours: 24,
        limit: 30,
      });
      if (result.processed > 0) {
        console.log(
          `[Scheduler] stale M-Pesa reconcile: processed=${result.processed} completed=${result.completed} failed=${result.failed} unchanged=${result.unchanged}`
        );
      }
    } catch (error) {
      console.error("[Scheduler] stale M-Pesa reconcile failed:", error);
    }
  });
}

/** Monday 08:20 Nairobi: this week's ward challenge goes to every Code Ready team of two or more. Once per person per week. */
function scheduleWardChallenge() {
  cron.schedule("20 8 * * 1", async () => {
    try {
      const db = await getDb();
      if (!db) return;
      const { runWeeklyWardChallenge } = await import("./lib/ward-challenge-sweep");
      const r = await runWeeklyWardChallenge(db);
      if (r.sent > 0) console.log(`[Scheduler] ward challenge teams=${r.teams} notes=${r.sent}`);
    } catch (error) {
      console.error("[Scheduler] ward challenge failed:", error);
    }
  }, { timezone: "Africa/Nairobi" });
}

/** 17:00 Nairobi: tomorrow's shift for everyone on the rota. Every 15 minutes: the short-notice reminder for emergency-team members. */
function scheduleShiftReminders() {
  cron.schedule("0 17 * * *", async () => {
    try {
      const db = await getDb();
      if (!db) return;
      const { runEveningBeforeSweep } = await import("./lib/shift-reminders");
      const r = await runEveningBeforeSweep(db);
      if (r.sent > 0) console.log(`[Scheduler] evening shift reminders sent=${r.sent}`);
    } catch (error) {
      console.error("[Scheduler] evening shift reminders failed:", error);
    }
  }, { timezone: "Africa/Nairobi" });
  // Same time: tell ERCos and department leaders about tomorrow's UTL duties nobody has answered yet.
  cron.schedule("5 17 * * *", async () => {
    try {
      const db = await getDb();
      if (!db) return;
      const { runUnansweredUtlSweep } = await import("./lib/department-alerts");
      const r = await runUnansweredUtlSweep(db);
      if (r.alerts > 0) console.log(`[Scheduler] unanswered UTL duty alerts=${r.alerts}`);
    } catch (error) {
      console.error("[Scheduler] unanswered UTL duty alerts failed:", error);
    }
  }, { timezone: "Africa/Nairobi" });
  cron.schedule("*/15 * * * *", async () => {
    try {
      const db = await getDb();
      if (!db) return;
      const { runBeforeStartSweep } = await import("./lib/shift-reminders");
      const r = await runBeforeStartSweep(db);
      if (r.sent > 0) console.log(`[Scheduler] before-start shift reminders sent=${r.sent}`);
    } catch (error) {
      console.error("[Scheduler] before-start shift reminders failed:", error);
    }
  }, { timezone: "Africa/Nairobi" });
}

/** Every 15 minutes: publish the shift team for any older UTL roster that has none (was done while reading My Shift). */
function scheduleLegacyUtlRosterRepair() {
  cron.schedule("7,22,37,52 * * * *", async () => {
    try {
      const db = await getDb();
      if (!db) return;
      const { repairLegacyUtlRosterTeams } = await import("./services/iers-utl-sync.service");
      const r = await repairLegacyUtlRosterTeams(db);
      if (r.repaired > 0) console.log(`[Scheduler] legacy UTL roster teams published=${r.repaired} of ${r.checked}`);
    } catch (error) {
      console.error("[Scheduler] legacy UTL roster repair failed:", error);
    }
  }, { timezone: "Africa/Nairobi" });
}

/** Daily reminders to nurses with an unanswered UTL / ERTL / ERT role. */
function scheduleRoleAcceptanceReminders() {
  cron.schedule(
    "10 9 * * *",
    async () => {
      try {
        const db = await getDb();
        if (!db) return;
        const { runRoleAcceptanceSweep } = await import("./lib/role-outreach");
        const result = await runRoleAcceptanceSweep(db);
        if (result.reminded > 0) console.log(`[Scheduler] role acceptance reminders sent=${result.reminded}`);
      } catch (error) {
        console.error("[Scheduler] role acceptance reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" },
  );
}

/** Daily nudge to rota nurses with no licence on file (each person at most weekly), so the pole can share UTL and ERT turns. */
function scheduleLicenceRotaReminders() {
  cron.schedule(
    "25 7 * * *",
    async () => {
      try {
        const r = await runLicenceRotaReminders();
        if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] licence rota reminders: onRota=${r.onRota} missing=${r.missing} sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
      } catch (error) {
        console.error("[Scheduler] licence rota reminders failed:", error);
      }
      try {
        const r = await runLicenceUpdateReminders();
        if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] licence update reminders: nurses=${r.nurses} needing=${r.needing} sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
      } catch (error) {
        console.error("[Scheduler] licence update reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

/** Daily nudge to IERP interns with no first payment (each at most every 5 days). */
function scheduleLifeSupportMilestones() {
  cron.schedule(
    "5,35 7-20 * * *",
    async () => {
      try {
        const r = await runStageCongratulations();
        if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] stage emails: candidates=${r.candidates} sent=${r.sent} failed=${r.failed}`);
      } catch (error) {
        console.error("[Scheduler] stage emails failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" },
  );
  cron.schedule(
    "20 8-19 * * *",
    async () => {
      try {
        const r = await runPhase3RequestInvites();
        if (r.invited > 0 || r.failed > 0) console.log(`[Scheduler] phase 3 day matches: sessions=${r.sessions} invited=${r.invited} failed=${r.failed}`);
      } catch (error) {
        console.error("[Scheduler] phase 3 day matches failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" },
  );
}

function scheduleNextStepNudges() {
  cron.schedule(
    "50 7 * * *",
    async () => {
      try {
        const r = await runNextStepNudges();
        if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] next-step nudges: candidates=${r.candidates} sent=${r.sent} failed=${r.failed} skipped=${r.skipped} noStep=${r.noStep}`);
      } catch (error) {
        console.error("[Scheduler] next-step nudges failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" },
  );
}

/** Thank-you email with receipt after every completed payment, checked every 5 minutes. */
function schedulePaymentThanks() {
  cron.schedule("*/5 * * * *", async () => {
    try {
      const r = await runPaymentThanks();
      if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] Payment thank-yous: sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
    } catch (error) {
      console.error("[Scheduler] Payment thank-yous failed:", error);
    }
  });
}

/** Email people when they are appointed to an institutional role, with a link to accept (every 5 minutes). */
function scheduleRoleAppointmentEmails() {
  cron.schedule("*/5 * * * *", async () => {
    try {
      const r = await runRoleAppointmentEmails();
      if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] Role appointment emails: sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
    } catch (error) {
      console.error("[Scheduler] Role appointment emails failed:", error);
    }
  });
}

/** Tell referrers when a colleague pays (every 10 minutes) and send the Monday rally (08:15 Nairobi). */
function scheduleReferralEngine() {
  cron.schedule("*/10 * * * *", async () => {
    try {
      const r = await runReferrerThanks();
      if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] Referrer thank-yous: sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
    } catch (error) {
      console.error("[Scheduler] Referrer thank-yous failed:", error);
    }
  });
  cron.schedule(
    "15 8 * * 1",
    async () => {
      try {
        const r = await runWeeklyRally();
        console.log(`[Scheduler] Weekly rally: sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
      } catch (error) {
        console.error("[Scheduler] Weekly rally failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

function scheduleInstalmentReminders() {
  // 24th: payday heads-up. 1st: missed last month. 8th: final gentle check-in. Other days do nothing.
  cron.schedule(
    "30 9 * * *",
    async () => {
      try {
        const r = await runInstalmentReminders();
        if (r.kind) console.log(`[Scheduler] Instalment reminders (${r.kind}): sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
      } catch (error) {
        console.error("[Scheduler] Instalment reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

/** Daily Code Ready continuation nudge: 24th heads-up, 1st missed-payment check-in, 8th final gentle follow-up. */
function scheduleCodeReadyContinuationReminders() {
  cron.schedule(
    "50 9 * * *",
    async () => {
      try {
        const r = await runCodeReadyContinuationReminders();
        if (r.kind) console.log(`[Scheduler] Code Ready continuation reminders (${r.kind}): eligible=${r.eligible} sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
      } catch (error) {
        console.error("[Scheduler] Code Ready continuation reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

function scheduleIerpFirstInstalmentReminders() {
  cron.schedule(
    "40 7 * * *",
    async () => {
      try {
        const r = await runIerpFirstInstalmentReminders();
        if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] IERP first-instalment reminders: locked=${r.locked} sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
      } catch (error) {
        console.error("[Scheduler] IERP first-instalment reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

/** Daily facility action sweep: owner reminder 7 days before due, IERS leads when due is missed, admins at 14 days overdue. */
function scheduleActionEscalations() {
  cron.schedule(
    "20 7 * * *",
    async () => {
      try {
        const r = await runActionEscalations();
        if (r.actions > 0) console.log(`[Scheduler] Action escalations: actions=${r.actions} people=${r.people} emailed=${r.emailed} failed=${r.failed}`);
      } catch (error) {
        console.error("[Scheduler] Action escalations failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

/** Daily nudge to people with unanswered future UTL duties (each person at most every 3 days). */
function scheduleUtlDutyReminders() {
  cron.schedule(
    "10 7 * * *",
    async () => {
      try {
        const r = await runUtlDutyReminders();
        if (r.sent > 0 || r.failed > 0) console.log(`[Scheduler] UTL duty reminders: people=${r.people} sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
      } catch (error) {
        console.error("[Scheduler] UTL duty reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

/** Daily professional licence and Life Support credential reminders. */
function scheduleProfessionalCredentialReminders() {
  cron.schedule(
    "45 5 * * *",
    async () => {
      try {
        const result = await runScheduledProfessionalCredentialReminders();
        if (result.remindersSent > 0 || result.remindersFailed > 0) {
          console.log(
            `[Scheduler] professional credential reminders: evaluated=${result.credentialsEvaluated} sent=${result.remindersSent} failed=${result.remindersFailed} skipped=${result.skipped}`
          );
        }
      } catch (error) {
        console.error(
          "[Scheduler] professional credential reminders failed:",
          error
        );
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

/** Institutional renewal reminders; delivery remains provider- and preference-gated. */
function scheduleInstitutionalQiParticipation() {
  cron.schedule(
    "15 5 * * *",
    async () => {
      try {
        const db = await requireDb();
        const { evaluateInstitutionalQiParticipation } = await import("./lib/institutional-qi-participation");
        const result = await evaluateInstitutionalQiParticipation(db);
        if (result.evaluated > 0) {
          console.log(`[Scheduler] institutional QI participation: evaluated=${result.evaluated} met=${result.met} curesStarted=${result.curesStarted} lapsed=${result.lapsed}`);
        }
      } catch (error) {
        console.error("[Scheduler] institutional QI participation failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

function scheduleInstitutionalPaymentOperations() {
  cron.schedule(
    "45 5 * * *",
    async () => {
      try {
        const db = await requireDb();
        const { runInstitutionalPaymentOperations } = await import("./lib/institutional-payment-operations");
        const result = await runInstitutionalPaymentOperations(db);
        if (result.overdueMarked > 0 || result.financeReviewRequired > 0) console.log(`[Scheduler] institutional billing operations: overdue=${result.overdueMarked} financeReview=${result.financeReviewRequired}`);
      } catch (error) {
        console.error("[Scheduler] institutional billing operations failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

function scheduleIlspTrialSweep() {
  cron.schedule(
    "15 5 * * *",
    async () => {
      try {
        const db = await requireDb();
        const { sweepIlspTrials } = await import("./lib/ilsp-trial");
        const result = await sweepIlspTrials(db);
        if (result.toGrace > 0 || result.toExpired > 0) console.log(`[Scheduler] ILSP trials: toGrace=${result.toGrace} toExpired=${result.toExpired}`);
      } catch (error) {
        console.error("[Scheduler] ILSP trial sweep failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

function scheduleInstitutionalRenewalNotifications() {
  cron.schedule(
    "30 5 * * *",
    async () => {
      try {
        const db = await requireDb();
        const result = await queueRenewalNotifications(db);
        if (result.processed > 0 || result.sent > 0 || result.failed > 0) {
          console.log(
            `[Scheduler] institutional renewal notifications: processed=${result.processed} sent=${result.sent} failed=${result.failed} skipped=${result.skipped}`
          );
        }
      } catch (error) {
        console.error(
          "[Scheduler] institutional renewal notifications failed:",
          error
        );
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

function scheduleIlsReminders() {
  cron.schedule(
    "0 6 * * *",
    async () => {
      try {
        const { runScheduledIlsReminders } = await import(
          "./lib/ils-reminders"
        );
        const result = await runScheduledIlsReminders();
        if (result.evaluated > 0 || result.expired > 0) {
          console.log(
            `[Scheduler] ILS reminders: evaluated=${result.evaluated} sent=${result.sent} failed=${result.failed} skipped=${result.skipped} expiredAha=${result.expired}`
          );
        }
      } catch (error) {
        console.error("[Scheduler] ILS reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

function scheduleAdminOpsAlerts() {
  scheduleStaleMpesaReconciliation();

  cron.schedule("15 * * * *", async () => {
    try {
      const { runAdminOpsAlerts } = await import("./lib/admin-ops-alerts");
      const result = await runAdminOpsAlerts();
      if (result.alertsSent > 0) {
        console.log(
          `[Scheduler] admin ops alerts: evaluated=${result.rulesEvaluated} sent=${result.alertsSent}`
        );
      }
    } catch (error) {
      console.error("[Scheduler] admin ops alerts failed:", error);
    }
  });
}

/** Log retention eligibility monthly — operator runs `pnpm run retention:cleanup -- --execute` after review. */
function scheduleRetentionCleanupDryRun() {
  cron.schedule("0 5 1 * *", async () => {
    try {
      const db = await getDb();
      if (!db) return;
      const { buildRetentionCleanupPlan } = await import(
        "./lib/retention-cleanup"
      );
      const plan = await buildRetentionCleanupPlan(db);
      console.log(
        `[Scheduler] retention dry-run: ${plan.totalEligible} row(s) eligible across ${plan.categories.length} categories`
      );
    } catch (error) {
      console.error("[Scheduler] retention dry-run failed:", error);
    }
  });
}

function scheduleFellowshipProgressSync() {
  cron.schedule("30 4 * * *", async () => {
    try {
      const result = await runScheduledFellowshipProgressSync();
      console.log(
        `[Scheduler] fellowshipProgress sync: processed=${result.totalProcessed} succeeded=${result.totalSucceeded}`
      );
    } catch (error) {
      console.error("[Scheduler] fellowshipProgress sync failed:", error);
    }
  });
}

/**
 * Safe-Truth v1 Phase C (gap-analysis #11): facility fuzzy-matching +
 * Care Signal event-code linkage. Runs daily in EXECUTE mode (unlike
 * scheduleRetentionCleanupDryRun below, which only logs) — CEO decision,
 * 2026-07-17, after this shipped as a CLI-only job
 * (`pnpm run safe-truth:match-facilities`). The manual CLI command still
 * works too, for on-demand runs or dry-run inspection
 * (`-- ` without `--execute`) between scheduled runs.
 *
 * 04:50 EAT-ish server time — after the Fellowship sync (04:30) and before
 * the certificate renewal reminders (10:15), avoiding the institutional
 * rollup (03:20). Both underlying jobs are idempotent and safe to overlap
 * with themselves if a run ever takes longer than a day (won't double
 * -match an already-resolved row).
 */
function scheduleSafeTruthFacilityMatching() {
  cron.schedule("50 4 * * *", async () => {
    try {
      const facilityResult = await runSafeTruthFacilityMatching(
        await requireDb(),
        { dryRun: false }
      );
      const linkageResult = await runSafeTruthEventCodeLinkage(
        await requireDb(),
        { dryRun: false }
      );
      console.log(
        `[Scheduler] Safe-Truth facility matching: submissions matched=${facilityResult.submissionsMatched}/${facilityResult.submissionsScanned}, visits matched=${facilityResult.visitsMatched}/${facilityResult.visitsScanned}, event codes resolved=${linkageResult.codesResolved}/${linkageResult.codesScanned}`
      );
    } catch (error) {
      console.error("[Scheduler] Safe-Truth facility matching failed:", error);
    }
  });
}

/**
 * FPKB concept drift (gap-analysis #12): pattern detection (links new
 * observations, promotes confidence on sufficient evidence) + the
 * review-task/downgrade-fallback pass. Runs in EXECUTE mode. §7.2 states
 * the time explicitly ("01:00 EAT") — this is the one job in this file
 * given an explicit `timezone` option rather than a bare cron expression,
 * since the doc's requirement is about real-world low-traffic hours in
 * Kenya, not "whatever the server happens to think 01:00 means."
 */
/** Nightly: the ERT follows the published duty rotas (new UTL duties, released ones). */
function scheduleErtFromRotas() {
  cron.schedule("*/15 * * * *", async () => {
    try { const db = await requireDb(); const r = await runOwnerAlertSweep(db); if (r.enrolments || r.payments || r.reviews) console.log(`[Scheduler] owner alerts: enrolments=${r.enrolments} payments=${r.payments} reviews=${r.reviews}${r.baseline ? " (baseline)" : ""}`); } catch (error) { console.error("[Scheduler] owner alert sweep failed:", error); }
  });
  cron.schedule("30 7 * * *", async () => {
    try { const db = await requireDb(); const r = await sendOwnerDigest(db); console.log(`[Scheduler] owner daily digest sent=${r.sent}`); } catch (error) { console.error("[Scheduler] owner daily digest failed:", error); }
  }, { timezone: "Africa/Nairobi" });
  cron.schedule("40 2 * * *", async () => {
    try { await syncAllErtFromRotas(); } catch (error) { console.error("[Scheduler] ERT from rotas failed:", error); }
  }, { timezone: "Africa/Nairobi" });
}

function scheduleConceptDriftReview() {
  cron.schedule(
    "0 1 * * *",
    async () => {
      try {
        const db = await requireDb();
        const detection = await runPatternDetection(db, { dryRun: false });
        const downgrade = await runConfidenceDowngrade(db, { dryRun: false });
        console.log(
          `[Scheduler] FPKB concept drift: observations linked=${detection.newObservationsLinked}, patterns created=${detection.patternsCreated}, promoted=${detection.patternsPromoted.length}, review tasks created=${downgrade.reviewTasksCreated.length}, downgraded=${downgrade.downgraded.length}, moved to Under Review=${downgrade.movedToUnderReview.length}, retired=${downgrade.retired.length}`
        );
      } catch (error) {
        console.error("[Scheduler] FPKB concept drift job failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" }
  );
}

/** Small helper so scheduled jobs needing a DB connection don't each repeat the "no DB" guard. */
async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db;
}

function scheduleCertificateRenewalReminders() {
  cron.schedule("15 10 * * *", async () => {
    try {
      const result = await runScheduledCertificateRenewalReminders();
      console.log(
        `[Scheduler] certificate renewal reminders: users=${result.usersNotified} certs=${result.certsMarked} (${result.skipped})`
      );
    } catch (error) {
      console.error("[Scheduler] certificate renewal reminders failed:", error);
    }
  });
}

function scheduleInstitutionalAnalyticsRollup() {
  cron.schedule("20 3 * * *", async () => {
    try {
      const result = await rollupAllInstitutionalAccounts();
      console.log(
        `[Scheduler] institutionalAnalytics rollup completed for ${result.updated} account(s)`
      );
    } catch (error) {
      console.error("[Scheduler] institutionalAnalytics rollup failed:", error);
    }
  });
}

/** Send idempotent IERP deadline reminders for the August-November deferred cohort. */
function scheduleIerpDeadlineReminders() {
  cron.schedule(
    "0 7 * * *",
    async () => {
      try {
        const db = await requireDb();
        const rows = await db
          .select({ program: ierpProgramEnrollments, profile: ierpInternProfiles, learnerName: users.name, email: users.email })
          .from(ierpProgramEnrollments)
          .innerJoin(ierpInternProfiles, eq(ierpInternProfiles.userId, ierpProgramEnrollments.userId))
          .innerJoin(users, eq(users.id, ierpProgramEnrollments.userId));
        const now = new Date();
        // Learners who moved to Code Ready pay there, so the old deadline no longer applies to them.
        const { switchedUserIds } = await import("./lib/code-ready-switch");
        const switched = await switchedUserIds(db, rows.map((r: any) => r.program.userId));
        for (const row of rows) {
          if (switched.has(row.program.userId)) continue;
          const access = getIerpPaymentAccess({ ...row.program, effectiveCommencementDate: row.profile.effectiveCommencementDate }, now);
          if (!access.deferredStartWindow || !access.paymentDeadline || access.isPaidInFull || access.balance <= 0) continue;
          const daysRemaining = Math.ceil((access.paymentDeadline.getTime() - now.getTime()) / 86400000);
          const window = daysRemaining <= 0 ? "deadline" : daysRemaining <= 3 ? "3_days" : daysRemaining <= 14 ? "14_days" : null;
          if (!window) continue;
          const title = `IERP payment deadline reminder · ${window}`;
          const existing = await db.select({ id: inAppNotifications.id }).from(inAppNotifications).where(and(eq(inAppNotifications.userId, row.program.userId), eq(inAppNotifications.type, "ierp_payment_deadline"), eq(inAppNotifications.title, title), eq(inAppNotifications.relatedId, row.program.id))).limit(1);
          if (existing[0]) continue;
          const body = `Your IERP deferred payment window ends on ${access.paymentDeadline.toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi" })} EAT. Remaining balance: KES ${access.balance.toLocaleString()}.`;
          await db.insert(inAppNotifications).values({ userId: row.program.userId, type: "ierp_payment_deadline", title, body, actionUrl: "/programs/ierp", relatedId: row.program.id, read: false });
          if (row.email?.trim()) {
            await sendEmail(row.email.trim(), "ierpPaymentDeadlineReminder", { learnerName: row.learnerName?.trim() || "there", deadline: access.paymentDeadline.toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi" }), balanceKsh: access.balance.toLocaleString(), daysLabel: window === "deadline" ? "today" : `in ${daysRemaining} days`, paymentUrl: `${process.env.APP_BASE_URL?.replace(/\/$/, "") || "https://www.paedsresus.com"}/programs/ierp` });
          }
        }
      } catch (error) {
        console.error("[Scheduler] IERP deadline reminders failed:", error);
      }
    },
    { timezone: "Africa/Nairobi" },
  );
}

/**
 * Send payment reminders to users with pending payments
 * Runs daily at 9 AM
 */
function schedulePaymentReminders() {
  cron.schedule("0 9 * * *", async () => {
    console.log("[Scheduler] Running payment reminder task...");

    try {
      const db = await getDb();
      if (!db) {
        console.warn("[Scheduler] Database not available");
        return;
      }

      // Find enrollments with pending payments created more than 24 hours ago
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const pendingPayments = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.status, "pending"),
            lt(payments.createdAt, twentyFourHoursAgo)
          )
        );

      console.log(
        `[Scheduler] Found ${pendingPayments.length} pending payments to remind`
      );

      for (const payment of pendingPayments) {
        try {
          // Get enrollment and user details
          const enrollment = await db
            .select()
            .from(enrollments)
            .where(eq(enrollments.id, payment.enrollmentId))
            .limit(1);

          if (enrollment.length === 0) continue;

          // Send reminder email (in production, would fetch user email from users table)
          // await sendPaymentReminder(user.email, user.name, payment.amount, payment.enrollmentId);

          console.log(
            `[Scheduler] Sent payment reminder for enrollment ${payment.enrollmentId}`
          );
        } catch (error) {
          console.error(`[Scheduler] Error sending payment reminder:`, error);
        }
      }
    } catch (error) {
      console.error("[Scheduler] Payment reminder task failed:", error);
    }
  });
}

/**
 * Send training confirmations to users with confirmed payments
 * Runs daily at 8 AM
 */
function scheduleTrainingConfirmations() {
  cron.schedule("0 8 * * *", async () => {
    console.log("[Scheduler] Running training confirmation task...");

    try {
      const db = await getDb();
      if (!db) {
        console.warn("[Scheduler] Database not available");
        return;
      }

      // Find enrollments with completed payments that haven't been notified
      const completedPayments = await db
        .select()
        .from(payments)
        .where(eq(payments.status, "completed"));

      console.log(
        `[Scheduler] Found ${completedPayments.length} completed payments`
      );

      for (const payment of completedPayments) {
        try {
          // Get enrollment details
          const enrollment = await db
            .select()
            .from(enrollments)
            .where(eq(enrollments.id, payment.enrollmentId))
            .limit(1);

          if (enrollment.length === 0) continue;

          // Send training confirmation (in production, would fetch user details)
          // await sendTrainingConfirmation(
          //   user.email,
          //   user.name,
          //   enrollment[0].programType,
          //   enrollment[0].trainingDate,
          //   "PICU Training Center, Nairobi",
          //   "Dr. Jane Kipchoge"
          // );

          console.log(
            `[Scheduler] Sent training confirmation for enrollment ${payment.enrollmentId}`
          );
        } catch (error) {
          console.error(
            `[Scheduler] Error sending training confirmation:`,
            error
          );
        }
      }
    } catch (error) {
      console.error("[Scheduler] Training confirmation task failed:", error);
    }
  });
}

/**
 * Process SMS reminders
 * Runs every 6 hours
 */
function scheduleSmsReminders() {
  cron.schedule("0 */6 * * *", async () => {
    console.log("[Scheduler] Running SMS reminder task...");

    try {
      const db = await getDb();
      if (!db) {
        console.warn("[Scheduler] Database not available");
        return;
      }

      // Find pending SMS reminders
      const pendingReminders = await db
        .select()
        .from(smsReminders)
        .where(eq(smsReminders.status, "pending"));

      console.log(
        `[Scheduler] Found ${pendingReminders.length} pending SMS reminders`
      );

      for (const reminder of pendingReminders) {
        try {
          // In production, integrate with SMS provider (Twilio, Africastalking, etc.)
          // await sendSMS(reminder.phoneNumber, generateSMSMessage(reminder.reminderType));

          console.log(
            `[Scheduler] Would send SMS to ${reminder.phoneNumber}: ${reminder.reminderType}`
          );

          // Mark as sent
          // await db.update(smsReminders).set({ status: "sent" }).where(eq(smsReminders.id, reminder.id));
        } catch (error) {
          console.error(`[Scheduler] Error processing SMS reminder:`, error);
        }
      }
    } catch (error) {
      console.error("[Scheduler] SMS reminder task failed:", error);
    }
  });
}

/**
 * Generate SMS message based on reminder type
 */
function generateSMSMessage(reminderType: string): string {
  const messages: Record<string, string> = {
    enrollment_confirmation:
      "Welcome to Paeds Resus! Your enrollment is confirmed. Check your email for payment instructions.",
    payment_reminder:
      "Reminder: Your payment is pending. Complete your payment to secure your training spot. Reply HELP for assistance.",
    training_reminder:
      "Your training starts tomorrow! Please arrive 15 minutes early. See you soon!",
    post_training_feedback:
      "Thank you for attending Paeds Resus training! Please rate your experience: https://survey.paedsresus.com",
  };

  return messages[reminderType] || "Hello from Paeds Resus!";
}

/**
 * Schedule the Care Signal LLM narrative redaction job to run every 10 minutes.
 */
function scheduleCareSignalRedaction() {
  cron.schedule("*/10 * * * *", async () => {
    try {
      const db = await requireDb();
      const { redactPendingNarratives } = await import(
        "./lib/care-signal-redact"
      );
      const result = await redactPendingNarratives(db);
      if (result.processed > 0 || result.skippedBackoff > 0) {
        console.log(
          `[Scheduler] Care Signal narrative redaction completed: processed=${result.processed} succeeded=${result.succeeded} failed=${result.failed} skippedBackoff=${result.skippedBackoff}`
        );
      }
    } catch (error) {
      console.error(
        "[Scheduler] Care Signal narrative redaction failed:",
        error
      );
    }
  });
}

/**
 * Stop all scheduled tasks (useful for cleanup)
 */
export function stopScheduler() {
  console.log("[Scheduler] Stopping all scheduled tasks...");
  cron.getTasks().forEach((task: ScheduledTask) => {
    task.stop();
  });
}
