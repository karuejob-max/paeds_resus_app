import { describe, expect, it } from "vitest";
import { resolveCommunityRegistrationPrefill } from "./community-registration-profile";

describe("resolveCommunityRegistrationPrefill", () => {
  it("preserves participant-profile values over provider and institutional sources", () => {
    const result = resolveCommunityRegistrationPrefill({
      account: { name: "A User", email: "a@example.com", phone: "0700", cadre: "RN" },
      participant: {
        cadre: "MOI",
        cadreOther: "Emergency medicine intern",
        county: "Nairobi",
        affiliationLabel: "Saved hospital",
        affiliationStatus: "self_declared",
        kmhflFacilityId: 12,
        profileVersion: 3,
      },
      provider: { source: "provider_profile", institution: "Provider hospital", county: "Kiambu", facilityId: 77 },
      institution: { source: "institution_account", institution: "Institution hospital", county: "Mombasa", kmhflFacilityId: 99 },
    });
    expect(result.cadre).toBe("MOI");
    expect(result.cadreOther).toBe("Emergency medicine intern");
    expect(result.county).toBe("Nairobi");
    expect(result.institution).toBe("Saved hospital");
    expect(result.kmhflFacilityId).toBe(12);
    expect(result.sources).toMatchObject({ cadre: "participant_profile", county: "participant_profile", institution: "participant_profile" });
  });

  it("uses an explicitly linked provider facility before an institution fallback", () => {
    const result = resolveCommunityRegistrationPrefill({
      account: { name: "Provider", email: "provider@example.com" },
      provider: { source: "provider_profile", institution: "Provider facility", county: "Nakuru", country: "Kenya", facilityId: 41, facilityCode: "MFL-41", affiliationStatus: "self_declared" },
      institution: { source: "institution_account", institution: "Other institution", county: "Kisumu", affiliationStatus: "self_declared" },
    });
    expect(result.institution).toBe("Provider facility");
    expect(result.county).toBe("Nakuru");
    expect(result.facilityId).toBe(41);
    expect(result.facilityCode).toBe("MFL-41");
    expect(result.sources.institution).toBe("provider_profile");
  });

  it("uses approved membership and maps only broad staff roles", () => {
    const result = resolveCommunityRegistrationPrefill({
      account: { name: "Staff", email: "staff@example.com" },
      membership: { source: "approved_membership", cadre: "RN", institution: "Linked facility", county: "Bomet", country: "Kenya", affiliationStatus: "self_declared", facilityId: 5 },
    });
    expect(result.cadre).toBe("RN");
    expect(result.institution).toBe("Linked facility");
    expect(result.affiliationStatus).toBe("self_declared");
  });

  it("does not infer membership from an unlinked account or a matching facility name", () => {
    const result = resolveCommunityRegistrationPrefill({
      account: { name: "Guest account", email: "guest@example.com" },
      institution: null,
      provider: null,
      membership: null,
    });
    expect(result.institution).toBe("");
    expect(result.facilityId).toBeNull();
    expect(result.affiliationStatus).toBe("not_provided");
  });

  it("supports international accounts without inventing a Kenya county", () => {
    const result = resolveCommunityRegistrationPrefill({
      account: { name: "International user", email: "intl@example.com", phone: "+1" },
      provider: { source: "provider_profile", institution: "Global hospital", country: "United States", affiliationStatus: "self_declared" },
    });
    expect(result.country).toBe("United States");
    expect(result.county).toBe("");
    expect(result.institution).toBe("Global hospital");
  });
});
