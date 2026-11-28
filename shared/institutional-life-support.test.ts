import { describe, expect, it } from "vitest";
import {
  getIlsIneligibleStaffRoles,
  PAEDS_RESUS_ILS_AHA_ADD_ON_PRICE_KES,
  PAEDS_RESUS_ILS_AHA_FULL_TRAINING_PRICES_KES,
  PAEDS_RESUS_ILS_BASE_PRICE_KES,
  PAEDS_RESUS_ILS_AUTOMATIC_DISCOUNT_PERCENT,
  PAEDS_RESUS_ILS_INSTITUTIONAL_PRICE_KES,
  PAEDS_RESUS_ILS_CREDENTIALING_WINDOW_DAYS,
  getIlsInstitutionalPriceKes,
  getIlsCheckoutPriceKes,
  PAEDS_RESUS_ILS_DELIVERY_MODEL,
  canCancelPendingIlsEnrollment,
  getAhaCredentialingPriceKes,
  getAhaFullTrainingPriceKes,
  getCredentialingDeadline,
  isCredentialingWindowOpen,
  formatIlsCredentialLabel,
} from "./institutional-life-support";

describe("Institutional Life Support business rules", () => {
  const certificateDate = new Date("2026-01-01T00:00:00.000Z");

  it("defines ILS as an institution-paid cohort product", () => {
    expect(PAEDS_RESUS_ILS_DELIVERY_MODEL).toBe("institution_paid_cohort");
  });

  it("keeps the published provider and AHA prices", () => {
    expect(PAEDS_RESUS_ILS_BASE_PRICE_KES).toBe(10_000);
    expect(PAEDS_RESUS_ILS_AUTOMATIC_DISCOUNT_PERCENT).toBe(30);
    expect(PAEDS_RESUS_ILS_INSTITUTIONAL_PRICE_KES).toBe(7_000);
    expect(getIlsInstitutionalPriceKes(3)).toBe(21_000);
    expect(getIlsInstitutionalPriceKes(0)).toBe(0);
    expect(getIlsCheckoutPriceKes(2, "percentage_discount")).toBe(14_000);
    expect(getIlsCheckoutPriceKes(2, "free")).toBe(0);
    expect(PAEDS_RESUS_ILS_AHA_ADD_ON_PRICE_KES).toBe(18_000);
    expect(
      PAEDS_RESUS_ILS_INSTITUTIONAL_PRICE_KES +
        PAEDS_RESUS_ILS_AHA_ADD_ON_PRICE_KES
    ).toBe(25_000);
    expect(PAEDS_RESUS_ILS_AHA_FULL_TRAINING_PRICES_KES).toEqual({
      bls: 10_000,
      acls: 20_000,
    });
  });

  it("opens the add-on window for 90 days from certificate issue", () => {
    expect(getCredentialingDeadline(certificateDate).toISOString()).toBe(
      "2026-04-01T00:00:00.000Z"
    );
    expect(
      isCredentialingWindowOpen(
        certificateDate,
        new Date("2026-03-31T23:59:59.999Z")
      )
    ).toBe(true);
    expect(
      isCredentialingWindowOpen(
        certificateDate,
        new Date("2026-04-01T00:00:00.000Z")
      )
    ).toBe(false);
    expect(PAEDS_RESUS_ILS_CREDENTIALING_WINDOW_DAYS).toBe(90);
  });

  it("allows cancellation only before payment, learning, or practical sign-off", () => {
    const pending = {
      enrollmentStatus: "active" as const,
      paymentStatus: "pending" as const,
      amountPaid: 0,
      cognitiveModulesComplete: false,
      practicalSkillsSignedOff: false,
    };
    expect(canCancelPendingIlsEnrollment(pending)).toBe(true);
    expect(canCancelPendingIlsEnrollment({ ...pending, amountPaid: 1 })).toBe(
      false
    );
    expect(
      canCancelPendingIlsEnrollment({
        ...pending,
        cognitiveModulesComplete: true,
      })
    ).toBe(false);
    expect(
      canCancelPendingIlsEnrollment({
        ...pending,
        enrollmentStatus: "cancelled",
      })
    ).toBe(false);
  });

  it("uses one BLS-and-ACLS add-on before the cutoff and preserves standalone prices", () => {
    expect(
      getAhaCredentialingPriceKes(
        certificateDate,
        new Date("2026-02-01T00:00:00.000Z")
      )
    ).toBe(18_000);
    expect(
      getAhaCredentialingPriceKes(
        certificateDate,
        new Date("2026-04-01T00:00:00.000Z")
      )
    ).toBeNull();
    expect(getAhaFullTrainingPriceKes("bls")).toBe(10_000);
    expect(getAhaFullTrainingPriceKes("acls")).toBe(20_000);
  });

  it("labels the bundle as both AHA credentials and preserves legacy request labels", () => {
    expect(formatIlsCredentialLabel("bls_acls")).toBe("AHA BLS + ACLS");
    expect(formatIlsCredentialLabel("bls")).toBe("AHA BLS");
    expect(formatIlsCredentialLabel("acls")).toBe("AHA ACLS");
  });
});

describe("ILSP roster eligibility", () => {
  it("flags non-clinical roles and accepts clinical cadres", () => {
    expect(getIlsIneligibleStaffRoles(["nurse", "doctor", "midwife", "paramedic", "other"])).toEqual([]);
    expect(getIlsIneligibleStaffRoles(["nurse", "support_staff", "lab_tech", "support_staff", null])).toEqual(["support_staff", "lab_tech"]);
  });
});
