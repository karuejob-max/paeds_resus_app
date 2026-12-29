export type CommunityProfileSource = "participant_profile" | "provider_profile" | "approved_membership" | "institution_account" | "account";

export type CommunityRegistrationPrefill = {
  fullName: string;
  email: string;
  phone: string;
  cadre: string;
  cadreOther: string;
  county: string;
  country: string;
  institution: string;
  affiliationStatus: "not_provided" | "not_affiliated" | "self_declared";
  kmhflFacilityId: number | null;
  facilityId: number | null;
  facilityCode: string;
  profileVersion: number;
  sources: Partial<Record<"fullName" | "email" | "phone" | "cadre" | "cadreOther" | "county" | "country" | "institution" | "affiliation", CommunityProfileSource>>;
};

type SourceRecord = {
  source: CommunityProfileSource;
  cadre?: string | null;
  cadreOther?: string | null;
  county?: string | null;
  country?: string | null;
  institution?: string | null;
  affiliationStatus?: CommunityRegistrationPrefill["affiliationStatus"] | null;
  kmhflFacilityId?: number | null;
  facilityId?: number | null;
  facilityCode?: string | null;
};

type ResolverInput = {
  account: { name?: string | null; email?: string | null; phone?: string | null; cadre?: string | null; cadreOther?: string | null };
  participant?: { cadre?: string | null; cadreOther?: string | null; county?: string | null; affiliationLabel?: string | null; affiliationStatus?: CommunityRegistrationPrefill["affiliationStatus"] | null; kmhflFacilityId?: number | null; profileVersion?: number | null } | null;
  provider?: SourceRecord | null;
  membership?: SourceRecord | null;
  institution?: SourceRecord | null;
};

function value(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

function first<T>(records: SourceRecord[], field: keyof SourceRecord): { value: T | null; source?: CommunityProfileSource } {
  for (const record of records) {
    const candidate = record[field] as T | null | undefined;
    if (typeof candidate === "string" ? value(candidate) : candidate !== null && candidate !== undefined) {
      return { value: (typeof candidate === "string" ? value(candidate) : candidate) as T, source: record.source };
    }
  }
  return { value: null };
}

const staffRoleToCadre: Record<string, { cadre: string; cadreOther?: string }> = {
  doctor: { cadre: "MO" },
  nurse: { cadre: "RN" },
  paramedic: { cadre: "Other Staff", cadreOther: "Paramedic" },
  midwife: { cadre: "Other Staff", cadreOther: "Midwife" },
  lab_tech: { cadre: "Other Staff", cadreOther: "Laboratory technologist" },
  respiratory_therapist: { cadre: "Other Staff", cadreOther: "Respiratory therapist" },
  support_staff: { cadre: "Other Staff", cadreOther: "Support staff" },
  other: { cadre: "Other Staff" },
};

export function staffRoleCadre(staffRole?: string | null): { cadre?: string; cadreOther?: string } {
  return staffRole ? staffRoleToCadre[staffRole] ?? { cadre: "Other Staff", cadreOther: staffRole } : {};
}

export function resolveCommunityRegistrationPrefill(input: ResolverInput): CommunityRegistrationPrefill {
  const profile = input.participant;
  const sourceRecords = [input.provider, input.membership, input.institution].filter(Boolean) as SourceRecord[];
  const sources: CommunityRegistrationPrefill["sources"] = {};
  const institution = first<string>(sourceRecords, "institution");
  const county = first<string>(sourceRecords, "county");
  const country = first<string>(sourceRecords, "country");
  const affiliationStatus = first<CommunityRegistrationPrefill["affiliationStatus"]>(sourceRecords, "affiliationStatus");
  const kmhflFacilityId = first<number>(sourceRecords, "kmhflFacilityId");
  const facilityId = first<number>(sourceRecords, "facilityId");
  const facilityCode = first<string>(sourceRecords, "facilityCode");

  const cadre = value(profile?.cadre) || value(input.account.cadre) || value(input.provider?.cadre) || value(input.membership?.cadre);
  const cadreSource: CommunityProfileSource | undefined = value(profile?.cadre)
    ? "participant_profile"
    : value(input.account.cadre)
      ? "account"
      : input.provider?.cadre
        ? "provider_profile"
        : input.membership?.cadre
          ? "approved_membership"
          : undefined;
  if (cadreSource) sources.cadre = cadreSource;

  const cadreOther = value(profile?.cadreOther) || value(input.account.cadreOther) || value(input.provider?.cadreOther) || value(input.membership?.cadreOther);
  if (cadreOther) sources.cadreOther = value(profile?.cadreOther) ? "participant_profile" : value(input.account.cadreOther) ? "account" : input.provider?.cadreOther ? "provider_profile" : "approved_membership";

  const resolvedInstitution = value(profile?.affiliationLabel) || institution.value || "";
  if (resolvedInstitution) sources.institution = value(profile?.affiliationLabel) ? "participant_profile" : institution.source;
  const resolvedCounty = value(profile?.county) || county.value || "";
  if (resolvedCounty) sources.county = value(profile?.county) ? "participant_profile" : county.source;
  const resolvedAffiliation = profile?.affiliationStatus ?? affiliationStatus.value ?? (resolvedInstitution ? "self_declared" : "not_provided");
  if (resolvedAffiliation) sources.affiliation = profile?.affiliationStatus ? "participant_profile" : affiliationStatus.source;

  return {
    fullName: value(input.account.name),
    email: value(input.account.email),
    phone: value(input.account.phone),
    cadre,
    cadreOther,
    county: resolvedCounty,
    country: value(profile?.county) || resolvedCounty ? "Kenya" : country.value || "Kenya",
    institution: resolvedInstitution,
    affiliationStatus: resolvedAffiliation,
    kmhflFacilityId: profile?.kmhflFacilityId ?? kmhflFacilityId.value,
    facilityId: facilityId.value,
    facilityCode: facilityCode.value ?? "",
    profileVersion: profile?.profileVersion ?? 0,
    sources,
  };
}
