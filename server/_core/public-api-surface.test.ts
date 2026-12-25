import { describe, expect, it, vi } from "vitest";

/**
 * Public API surface guard. Every tRPC procedure that an anonymous caller can reach (i.e. does not
 * reject with UNAUTHORIZED/FORBIDDEN) must be listed here on purpose. If this test fails you added a
 * public endpoint: make it protectedProcedure/adminProcedure, or, if it is genuinely meant to be public
 * (course catalogue, certificate verification, public forms), add it to the list and say why in the PR.
 * Evaluated with NODE_ENV=production so aspirational/mock routers are excluded, as they are live.
 */
const ALLOWED_PUBLIC = new Set<string>([
  "adminIssues.reportClientCrash",
  "aiAssistant.getAssistantStatus",
  "aiAssistant.getFAQ",
  "auth.loginWithPassword",
  "auth.logout",
  "auth.me",
  "challenge.verify",
  "challenge.verifyBls",
  "challenge.recordBlsAttempt",
  "challenge.recordAclsAttempt",
  "codeReady.cardPrices",
  "codeReady.pagesOpen",
  "codeReady.oldProgrammes",
  "codeReady.inviter",
  "codeReady.publicReadiness",
  "community.listProgrammes",
  "community.listSessions",
  "community.registerGuest",
  "community.verifyEmail", // single-use, expiring email verification for community admission
  "community.recordInterest", // post-registration Code Ready conversion signal; accepts only the returned registration id
  "auth.register",
  "auth.requestPasswordReset",
  "auth.resetPassword",
  "certificates.verify",
  "certificates.verifyByCode",
  "courses.getClinicalContentVersion",
  "courses.listAhaHubPrograms",
  "courses.listAhaPrograms",
  "courses.listAll",
  "cpd.currentEvent",
  "cprClock.calculateDefibrillatorEnergy",
  "cprClock.calculateMedicationDose",
  "cprClock.getMedications",
  "cprClock.getProtocol",
  "cprSession.joinSession",
  "resusPass.check",
  "diagnosis.getConditions",
  "diagnosis.getSymptoms",
  "emergencyProtocols.getAllProtocols",
  "emergencyProtocols.getDecisionPoint",
  "emergencyProtocols.getNextStep",
  "emergencyProtocols.getProtocol",
  "emergencyProtocols.getProtocolByCategory",
  "enrollment.verifyMpesaPayment",
  "events.trackButtonClick",
  "events.trackEvent",
  "events.trackFormSubmission",
  "events.trackPageView",
  "fellowshipPathways.getAllConditions",
  "fellowshipPathways.getAllPathways",
  "fellowshipPathways.getCompleteMapping",
  "fellowshipPathways.getConditionStatistics",
  "fellowshipPathways.getConditionsForPathway",
  "fellowshipPathways.getPathwayDepthThreshold",
  "fellowshipPathways.getPathwaysForCondition",
  "fpkb.getPatternDetail",
  "fpkb.listFailureModes",
  "fpkb.listPatterns",
  "fpkb.listSuccessFactors",
  "institution.searchKmhflFacilities",
  "institution.submitLeadInquiry",
  "institutionRecovery.submit",
  "interventions.getPatientInterventions",
  "interventions.logIntervention",
  "interventions.logOutcome",
  "learning.getAhaCourseAnchor",
  "learning.getCourseDetails",
  "learning.getCourses",
  "learning.getIntubationSampleCourseMeta",
  "learning.getModuleContent",
  "learning.getSepticShockCourseMeta",
  "legal.getDocumentVersions",
  "legal.submitDataRequest",
  "microCourses.getCourseDetails",
  "microCourses.listCourses",
  "microCourses.verifyCertificate",
  "patients.addPatient",
  "patients.getPatient",
  "patients.updateVitals",
  "performance.recordApiTime",
  "performance.recordError",
  "performance.recordPageLoadTime",
  "pricing.bundle",
  "pricing.current",
  "professionalProgress.verifyReport",
  "safeTruthV1.acknowledgeDisclaimer",
  "safeTruthV1.getGeoLabels",
  "safeTruthV1.submit",
  "securityIntegration.validatePassword",
  "system.health",
] as string[]);

describe("public API surface", () => {
  it("exposes only the allow-listed anonymous procedures in production mode", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    const { appRouter } = await import("../routers");
    const caller = (appRouter as any).createCaller({ user: null, req: { headers: {}, protocol: "https", get: () => "" }, res: {} });
    const reachable: string[] = [];
    for (const path of Object.keys((appRouter as any)._def.procedures)) {
      let fn: any = caller;
      for (const part of path.split(".")) fn = fn?.[part];
      if (typeof fn !== "function") continue;
      try {
        await Promise.race([fn(), new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000))]);
        reachable.push(path);
      } catch (error: any) {
        const code = error?.code ?? error?.shape?.data?.code ?? "";
        const message = String(error?.message ?? "");
        if (code === "UNAUTHORIZED" || code === "FORBIDDEN" || /unauthorized|please login|admin/i.test(message)) continue;
        reachable.push(path);
      }
    }
    vi.unstubAllEnvs();
    const unexpected = reachable.filter(path => !ALLOWED_PUBLIC.has(path)).sort();
    expect(unexpected, `New anonymous-reachable procedures: ${unexpected.join(", ")}`).toEqual([]);
  }, 120_000);
});
