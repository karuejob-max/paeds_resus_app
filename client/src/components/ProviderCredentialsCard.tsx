import { useEffect, useMemo, useState, type FormEvent } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Download, FileLock2, Upload } from "lucide-react";
import { toast } from "sonner";
import { SearchableDropdown } from "./CadreProgressiveSelector";
import { LIFE_SUPPORT_COURSES, findCourse, suggestedExpiry } from "@shared/life-support-courses";
import { ahaExpiryFromIssue, isAhaCredentialType } from "@shared/aha-ecard";
import {
  getDefaultLicensingBody,
  getCountryName,
  PROFESSIONAL_COUNTRIES,
} from "@shared/professional-licensing";

type ExternalCredentialType = "external_aha_bls" | "external_aha_acls" | "external_aha_pals" | "external_aha_nrp" | "external_aha_other";

type CredentialType = "regulatory_license" | ExternalCredentialType;

function asDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(new Error("Could not read the evidence file."));
    reader.readAsDataURL(file);
  });
}

/** Phone photos are often 6-12 MB. Shrink big images in the browser so they fit the 5 MB limit; PDFs and small files pass through. */
async function shrinkImageIfLarge(file: File): Promise<File> {
  if (!/^image\/(jpeg|png)$/.test(file.type) || file.size <= 1.5 * 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob: Blob | null = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

function dateLabel(value: string | Date | null | undefined): string {
  if (!value) return "Not recorded";
  return new Date(value).toLocaleDateString();
}

function statusLabel(value: string): string {
  return value.replaceAll("_", " ");
}

function credentialLabel(value: string): string {
  if (value === "paeds_resus_bls_provider" || value === "paeds_resus_bls_cognitive" || value === "paeds_resus_bls_simulation") return "Paeds Resus BLS Provider";
  if (value.startsWith("paeds_resus_")) return `Paeds Resus ${value.replace("paeds_resus_", "").replaceAll("_", " ").replace(/\b\w/g, char => char.toUpperCase())}`;
  return value.replaceAll("_", " ").replace(/\b\w/g, char => char.toUpperCase());
}

const LICENSED_IDENTITIES = new Set(["nurse", "doctor", "pharmacist", "paramedic", "lab_tech", "respiratory_therapist", "midwife"]);
const KENYA_CADRE_SUGGESTIONS = ["KRCHN", "KRN", "KRM", "KRPCCN", "Clinical Officer", "Medical Officer", "Pharmacist", "Pharmaceutical Technologist", "Laboratory Technologist"];
const DAY_MS = 24 * 60 * 60 * 1000;

type SubmittedRow = {
  id: number;
  credentialType: string;
  displayStatus: string;
  issuedAt: string | Date | null;
  expiresAt: string | Date | null;
  reviewReason?: string | null;
  createdAt?: string | Date | null;
};

/** One plain sentence about where the learner's licence stands and what to do next. */
function LicenceStatusBanner({ licence, renewalPending }: { licence: SubmittedRow | undefined; renewalPending?: SubmittedRow }) {
  if (licence && renewalPending && licence.displayStatus !== "pending") {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-blue-300 bg-blue-50 p-4 text-sm">
        <Clock className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
        <div>
          <p className="font-semibold">Your renewal is waiting for review</p>
          <p className="mt-1 text-muted-foreground">Submitted {dateLabel(renewalPending.createdAt)}. Your current licence stays valid until {dateLabel(licence.expiresAt)}. You will be notified when the renewal is decided.</p>
        </div>
      </div>
    );
  }
  if (!licence) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <p className="font-semibold">You have not added your professional licence yet</p>
          <p className="mt-1 text-muted-foreground">Add it once and we will track the renewal date for you. It unlocks emergency-response roles and shows you as duty-ready.</p>
        </div>
      </div>
    );
  }
  const expires = licence.expiresAt ? new Date(licence.expiresAt) : null;
  const daysLeft = expires ? Math.ceil((expires.getTime() - Date.now()) / DAY_MS) : null;
  switch (licence.displayStatus) {
    case "pending":
      return (
        <div className="flex items-start gap-3 rounded-lg border border-blue-300 bg-blue-50 p-4 text-sm">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
          <div>
            <p className="font-semibold">Your licence is waiting for review</p>
            <p className="mt-1 text-muted-foreground">Submitted {dateLabel(licence.createdAt)}. You do not need to do anything else. You will get a notification and an email when it is decided.</p>
          </div>
        </div>
      );
    case "rejected":
      return (
        <div className="flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          <div>
            <p className="font-semibold">Your licence was not accepted</p>
            <p className="mt-1">{licence.reviewReason ? `Reviewer's note: ${licence.reviewReason}` : "Open the form below and submit it again."}</p>
            <p className="mt-1 text-muted-foreground">Correct that and submit it again below.</p>
          </div>
        </div>
      );
    case "revoked":
      return (
        <div className="flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          <div>
            <p className="font-semibold">Your licence was withdrawn</p>
            <p className="mt-1">{licence.reviewReason ? `Reason: ${licence.reviewReason}` : "Submit your current licence below."}</p>
          </div>
        </div>
      );
    case "expired":
      return (
        <div className="flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          <div>
            <p className="font-semibold">Your licence expired on {dateLabel(licence.expiresAt)}</p>
            <p className="mt-1 text-muted-foreground">Submit your renewed licence below. Until it is verified you cannot take clinical emergency-response duties.</p>
          </div>
        </div>
      );
    case "expiring":
      return (
        <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Your licence expires in {daysLeft} {daysLeft === 1 ? "day" : "days"} ({dateLabel(licence.expiresAt)})</p>
            <p className="mt-1 text-muted-foreground">Add your renewed licence now. The current one stays valid while the new one is reviewed.</p>
          </div>
        </div>
      );
    default:
      return (
        <div className="flex items-start gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <div>
            <p className="font-semibold">Your licence is verified</p>
            <p className="mt-1 text-muted-foreground">Valid until {dateLabel(licence.expiresAt)}. We will remind you before it expires.</p>
          </div>
        </div>
      );
  }
}

export function ProviderCredentialsCard() {
  const utils = trpc.useUtils();
  const credentialsQuery = trpc.institutionAccountability.getMyCredentials.useQuery();
  const { data: user } = trpc.auth.me.useQuery();
  const [credentialType, setCredentialType] = useState<CredentialType>("regulatory_license");
  const [issuer, setIssuer] = useState("");
  const [courseCode, setCourseCode] = useState("BLS");
  const [courseName, setCourseName] = useState("");
  const [expiryTouched, setExpiryTouched] = useState(false);
  const [issuerTouched, setIssuerTouched] = useState(false);
  const [editIssuer, setEditIssuer] = useState(false);
  const [countryCode, setCountryCode] = useState("KE");
  const [jurisdiction, setJurisdiction] = useState("Kenya");
  const [cadre, setCadre] = useState("");
  const [credentialNumber, setCredentialNumber] = useState("");
  const [issuedAt, setIssuedAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState<boolean | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const expiredSubmitted = Boolean(expiresAt && new Date(`${expiresAt}T23:59:59`) < new Date());
  // Where to send the person once their licence is in (for example back to the NERP payment). Same-site paths only.
  const returnTo = useMemo(() => {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("returnTo");
    return raw && /^\/(?!\/)[A-Za-z0-9/_\-?=&%.]*$/.test(raw) ? raw : null;
  }, []);

  const submitCredential = trpc.institutionAccountability.submitCredential.useMutation({
    onSuccess: async () => {
      toast.success(expiredSubmitted ? "Received. This licence has expired, so please renew it soon. You can carry on meanwhile." : "Submitted. You will be notified when it has been reviewed.");
      setMessage("");
      setEvidenceFile(null);
      setCredentialNumber("");
      setIssuedAt("");
      setExpiresAt("");
      setShowForm(false);
      setJustSubmitted(true);
      await credentialsQuery.refetch();
    },
    onError: error => setMessage(error.message),
  });

  const providerType = (user as { providerType?: string | null } | null | undefined)?.providerType ?? null;
  const isNurseProfile = useMemo(() => {
    const profileCadre = (user as { cadre?: string | null } | null | undefined)?.cadre ?? "";
    const registeredNurseCadres = new Set(["MSN", "HND", "BSN", "BSM", "KRCHN", "KRNM", "KRN", "KRM", "KECHN", "Other RN", "Other Diploma RN", "Other Certificate RN"]);
    return providerType === "nurse" || registeredNurseCadres.has(profileCadre);
  }, [providerType, user]);
  const hasLicensedIdentity = isNurseProfile || (providerType != null && LICENSED_IDENTITIES.has(providerType));

  const countryOptions = useMemo(() => PROFESSIONAL_COUNTRIES.map(country => ({ value: country.code, label: country.name })), []);
  const isRegulatory = credentialType === "regulatory_license";
  const isAhaType = !isRegulatory && isAhaCredentialType(findCourse(courseCode)?.credentialType);
  // The date first licensed never changes at renewal: carry it over from the licence already on record (still editable).
  const knownFirstLicensed = useMemo(() => {
    const dates = (credentialsQuery.data ?? []).filter(row => row.credentialType === "regulatory_license" && row.issuedAt).map(row => new Date(row.issuedAt as string | Date).toISOString().slice(0, 10)).sort();
    return dates[0] ?? "";
  }, [credentialsQuery.data]);
  useEffect(() => { if (isRegulatory && !issuedAt && knownFirstLicensed) setIssuedAt(knownFirstLicensed); }, [isRegulatory, issuedAt, knownFirstLicensed]);
  const selectedCountryName = getCountryName(countryCode);

  useEffect(() => {
    if (!isRegulatory || !countryCode || issuerTouched) return;
    setIssuer(getDefaultLicensingBody({ countryCode, countryName: selectedCountryName, isNurse: isNurseProfile, providerType }));
    setJurisdiction(selectedCountryName ?? "");
  }, [countryCode, isNurseProfile, isRegulatory, issuerTouched, providerType, selectedCountryName]);

  useEffect(() => {
    if (cadre) return;
    const profileCadre = (user as { cadre?: string | null } | null | undefined)?.cadre?.trim();
    if (profileCadre) setCadre(profileCadre);
  }, [cadre, user]);

  const submitted = useMemo(
    () => (credentialsQuery.data ?? []).filter(row => row.sourceType !== "paeds_resus" && row.displayStatus !== "superseded"),
    [credentialsQuery.data],
  );
  const derived = useMemo(() => (credentialsQuery.data ?? []).filter(row => row.sourceType === "paeds_resus"), [credentialsQuery.data]);
  const regulatoryRows = submitted.filter(row => row.credentialType === "regulatory_license");
  const renewalPending = regulatoryRows.find(row => row.displayStatus === "pending");
  // The licence in force wins over a renewal waiting for review; otherwise the newest record.
  const licence = regulatoryRows.find(row => ["current", "expiring", "expired"].includes(row.displayStatus)) ?? regulatoryRows[0];
  const derivedSummary = useMemo(() => {
    const grouped = new Map<string, (typeof derived)[number]>();
    for (const row of derived) {
      const key = row.credentialType.startsWith("paeds_resus_bls_") ? "paeds_resus_bls" : row.credentialType;
      const existing = grouped.get(key);
      const preferred = row.credentialType.endsWith("_provider") || !existing || existing.credentialType.endsWith("_cognitive") || existing.credentialType.endsWith("_simulation");
      if (preferred) grouped.set(key, row);
    }
    return Array.from(grouped.values());
  }, [derived]);

  // Open the form straight away when there is something to do; keep it tucked away when the licence is fine.
  const needsLicence = !licence || (["rejected", "revoked", "expired"].includes(licence.displayStatus) && !renewalPending);
  const identityBlocked = isRegulatory && !hasLicensedIdentity && providerType == null;
  useEffect(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("add") === "life-support") {
      chooseCourse("BLS");
      setShowForm(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const formOpen = !identityBlocked && (showForm ?? (needsLicence && credentialType === "regulatory_license"));

  function chooseCourse(code: string) {
    const course = findCourse(code);
    setCourseCode(code);
    // The licence's "date first licensed" must never leak into a certificate's issue date.
    const issued = issuedAt && issuedAt === knownFirstLicensed ? "" : issuedAt;
    if (issued !== issuedAt) setIssuedAt(issued);
    if (course) {
      setCredentialType(course.credentialType);
      setIssuer(course.issuer);
      setIssuerTouched(false);
      setExpiryTouched(false);
      setExpiresAt(suggestedExpiry(course, issued) ?? "");
    }
  }

  function changeIssueDate(value: string) {
    setIssuedAt(value);
    if (isAhaType && /^\d{4}-\d{2}-\d{2}$/.test(value)) setExpiresAt(ahaExpiryFromIssue(value));
    else if (!isRegulatory && !expiryTouched) setExpiresAt(suggestedExpiry(findCourse(courseCode), value) ?? "");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const missing = [
      isRegulatory && !countryCode && "country",
      !issuer.trim() && (isRegulatory ? "licensing body" : "issuing organisation"),
      !isRegulatory && courseCode === "OTHER" && !courseName.trim() && "course name",
      isRegulatory && !cadre.trim() && "cadre (for example KRCHN)",
      isRegulatory && !credentialNumber.trim() && "licence number",
      !issuedAt && !(isRegulatory && knownFirstLicensed) && (isRegulatory ? "date first licensed" : "issue date"),
      !expiresAt && "valid-until date",
      !evidenceFile && (isRegulatory ? "photo or PDF of the licence" : "photo or PDF of the certificate"),
    ].filter(Boolean) as string[];
    if (missing.length) {
      setMessage(`Still needed: ${missing.join(", ")}.`);
      return;
    }
    if (issuedAt >= expiresAt) {
      setMessage("The valid-until date must be after the date first licensed.");
      return;
    }
    if (new Date(`${issuedAt}T00:00:00`) > new Date()) {
      setMessage("The date first licensed cannot be in the future.");
      return;
    }
    // An expired licence is still accepted: it shows the person is a nurse. They are reminded to renew. Certificates must be current.
    if (!isRegulatory && expiresAt && new Date(`${expiresAt}T23:59:59`) < new Date()) {
      setMessage("That licence has already expired. Submit the renewed licence instead.");
      return;
    }
    const uploadFile = evidenceFile ? await shrinkImageIfLarge(evidenceFile) : null;
    if (uploadFile) {
      if (!["application/pdf", "image/jpeg", "image/png"].includes(uploadFile.type)) {
        setMessage("Use a PDF, JPG or PNG file. Photos from your phone camera are fine.");
        return;
      }
      if (uploadFile.size > 5 * 1024 * 1024) {
        setMessage("That file is over 5 MB. Take the photo again at a lower quality or scan it as a PDF.");
        return;
      }
    }
    try {
      const evidenceBase64 = uploadFile ? await asDataUrl(uploadFile) : undefined;
      await submitCredential.mutateAsync({
        credentialType,
        courseCode: isRegulatory ? undefined : courseCode,
        courseName: !isRegulatory && courseCode === "OTHER" ? courseName.trim() : undefined,
        issuer: issuer.trim(),
        jurisdiction: selectedCountryName || jurisdiction || undefined,
        cadre: cadre.trim() || undefined,
        credentialNumber: credentialNumber.trim() || undefined,
        issuedAt: issuedAt || undefined,
        expiresAt: expiresAt || undefined,
        evidenceBase64,
        evidenceFileName: uploadFile?.name,
        evidenceContentType: uploadFile?.type as "application/pdf" | "image/jpeg" | "image/png" | undefined,
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Submission failed. Please try again.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileLock2 className="h-5 w-5 text-primary" /> Your professional licence
        </CardTitle>
        <CardDescription>
          Your licence and certificates are private. Only authorised reviewers can see them. Keeping a verified, current licence on file unlocks emergency-response roles.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {returnTo && (justSubmitted || licence) ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
            <span className="font-medium">{justSubmitted ? "Licence received. You can carry on now." : "Your licence is on file. You can carry on."}</span>
            <a href={returnTo} className="inline-flex min-h-10 items-center rounded-md bg-emerald-700 px-4 font-semibold text-white">Continue to your programme</a>
          </div>
        ) : null}
        {identityBlocked ? null : <LicenceStatusBanner licence={licence} renewalPending={renewalPending} />}

        {identityBlocked ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
            <p className="font-semibold">First tell us your professional role</p>
            <p className="mt-1 text-muted-foreground">We use it to suggest your licensing body and to check that a licence applies to you.</p>
            <a href="#identity" className="mt-2 inline-block font-medium text-primary underline">Set my professional role</a>
          </div>
        ) : null}

        {!formOpen ? (
          <div className="flex flex-wrap gap-2">
            {identityBlocked ? null : (
              <Button type="button" variant="outline" onClick={() => { if (!isRegulatory) { setIssuedAt(""); setExpiresAt(""); } setCredentialType("regulatory_license"); setShowForm(true); }}>
                {licence ? "Renew or replace my licence" : "Add my licence"}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={() => { chooseCourse("BLS"); setShowForm(true); }}>
              Add a life-support certificate
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">{isRegulatory ? "Add your licence" : "Add a life-support certificate"}</h3>
              <Button type="button" size="sm" variant="ghost" onClick={() => { if (!isRegulatory) { setIssuedAt(""); setExpiresAt(""); } setShowForm(false); setMessage(""); setCredentialType("regulatory_license"); }}>
                Cancel
              </Button>
            </div>

            <div className="inline-flex rounded-md border p-0.5 text-sm" role="tablist" aria-label="What are you adding?">
              {identityBlocked ? null : (
                <button type="button" role="tab" aria-selected={isRegulatory} className={`rounded px-3 py-1 ${isRegulatory ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`} onClick={() => { if (!isRegulatory) { setIssuedAt(""); setExpiresAt(""); } setCredentialType("regulatory_license"); }}>Nursing licence</button>
              )}
              <button type="button" role="tab" aria-selected={!isRegulatory} className={`rounded px-3 py-1 ${!isRegulatory ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`} onClick={() => { if (isRegulatory) chooseCourse("BLS"); }}>BLS / ACLS certificate</button>
            </div>

            {!isRegulatory ? (
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Which course?</span>
                <select className="w-full rounded-md border bg-background px-3 py-2" value={courseCode} onChange={event => chooseCourse(event.target.value)}>
                  {LIFE_SUPPORT_COURSES.map(course => (
                    <option key={course.code} value={course.code}>{course.label}</option>
                  ))}
                </select>
                {courseCode === "OTHER" ? (
                  <input className="mt-2 w-full rounded-md border bg-background px-3 py-2" value={courseName} onChange={event => setCourseName(event.target.value)} placeholder="Course name, as printed on the certificate" />
                ) : null}
              </label>
            ) : null}

            <label className="flex min-h-14 cursor-pointer flex-wrap items-center gap-2 rounded-lg border-2 border-dashed border-primary/40 bg-primary/5 p-3 text-sm">
              <Upload className="h-5 w-5 text-primary" />
              <span className="flex-1 font-medium">{evidenceFile ? "Photo added" : `Start here: take or choose a photo of your ${isRegulatory ? "licence" : "certificate"} *`}</span>
              <input className="max-w-[240px] text-xs" type="file" accept="application/pdf,image/jpeg,image/png" onChange={event => setEvidenceFile(event.target.files?.[0] ?? null)} />
              <span className="w-full text-xs text-muted-foreground">{evidenceFile?.name ?? "PDF, JPG or PNG. A clear phone photo is fine; large photos are shrunk for you."}</span>
            </label>

            <div className="grid gap-4 md:grid-cols-2">
              {isRegulatory ? (
                <>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Country where you are licensed *</span>
                    <SearchableDropdown
                      value={countryCode}
                      onChange={value => { setCountryCode(value); setJurisdiction(getCountryName(value) ?? ""); setIssuerTouched(false); }}
                      options={countryOptions}
                      placeholder="Search and select a country"
                      searchPlaceholder="Type a few letters…"
                      emptyText="No country found."
                      selectedStateLabel="Country selected"
                      emptySelectionLabel="No country selected"
                      searchAlwaysVisible
                    />
                  </label>
                  <div className="space-y-1 text-sm">
                    <span className="font-medium">Licensing body</span>
                    {editIssuer ? (
                      <input className="w-full rounded-md border bg-background px-3 py-2" value={issuer} onChange={event => { setIssuer(event.target.value); setIssuerTouched(true); }} />
                    ) : (
                      <p className="rounded-md border bg-muted/30 px-3 py-2">
                        {issuer || "Choose your country first"}{" "}
                        <button type="button" className="ml-1 text-xs font-medium text-primary underline" onClick={() => setEditIssuer(true)}>Change</button>
                      </p>
                    )}
                  </div>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Cadre *</span>
                    <input className="w-full rounded-md border bg-background px-3 py-2" list="licence-cadres" value={cadre} onChange={event => setCadre(event.target.value)} placeholder="Start typing, for example KRCHN" />
                    <datalist id="licence-cadres">
                      {KENYA_CADRE_SUGGESTIONS.map(option => <option key={option} value={option} />)}
                    </datalist>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Licence number *</span>
                    <input className="w-full rounded-md border bg-background px-3 py-2" value={credentialNumber} onChange={event => setCredentialNumber(event.target.value)} placeholder="As printed on your current licence" />
                    <span className="block text-xs text-muted-foreground">Use the number labelled “Licence number”, not your index, registration or degree number.</span>
                  </label>
                </>
              ) : (
                <label className="space-y-1 text-sm md:col-span-2">
                  <span className="font-medium">Issuing organisation *</span>
                  <input className="w-full rounded-md border bg-background px-3 py-2" value={issuer} onChange={event => { setIssuer(event.target.value); setIssuerTouched(true); }} placeholder="e.g., American Heart Association" />
                </label>
              )}
              <label className="space-y-1 text-sm">
                <span className="font-medium">{isRegulatory ? "Date first licensed *" : "Issue date *"}</span>
                <input className="w-full rounded-md border bg-background px-3 py-2" type="date" value={issuedAt} onChange={event => changeIssueDate(event.target.value)} />
                {isRegulatory && knownFirstLicensed && issuedAt === knownFirstLicensed ? <span className="block text-xs text-emerald-800">Kept from your earlier licence: no need to enter it again. Change it only if it is wrong.</span> : null}
                {isRegulatory ? <span className="block text-xs text-muted-foreground">Not the latest renewal. If you cannot find it, use the earliest date on your documents. A reviewer can correct it.</span> : null}
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">{isAhaType ? "Valid until (calculated)" : "Valid until *"}</span>
                {isAhaType ? <span className="block text-xs text-muted-foreground">AHA eCards are valid for 2 years from the issue date, so this is worked out for you and used for your renewal reminders. Check the issue date matches your eCard.</span> : null}
                <input className="w-full rounded-md border bg-background px-3 py-2 read-only:bg-muted/50" type="date" value={expiresAt} readOnly={isAhaType} onChange={event => { if (isAhaType) return; setExpiresAt(event.target.value); setExpiryTouched(true); }} />
                {!isRegulatory && findCourse(courseCode)?.validityMonths ? <span className="block text-xs text-muted-foreground">Filled in from the usual {findCourse(courseCode)!.validityMonths}-month validity. Check it matches your certificate.</span> : !isRegulatory ? <span className="block text-xs text-muted-foreground">Copy the expiry date printed on your certificate.</span> : null}
              </label>
            </div>

            {message ? (
              <p className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {message}
                  {message.toLowerCase().includes("professional identity") ? <> <a href="#identity" className="font-medium underline">Set my professional role</a></> : null}
                </span>
              </p>
            ) : null}
            <Button type="submit" disabled={submitCredential.isPending}>
              {submitCredential.isPending ? "Uploading…" : "Submit for review"}
            </Button>
          </form>
        )}

        {submitted.length ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Your submissions</h3>
              {submitted.some(row => row.evidenceUploaded) || derivedSummary.length > 0 ? (
                <a href="/api/my-credentials.zip" download className="inline-flex items-center gap-1 rounded-md border px-3 py-1 text-xs font-medium hover:bg-muted">
                  <Download className="h-3.5 w-3.5" /> Download all my credentials (ZIP): licences, BLS/ACLS, ETAT, Paeds Resus certificates, AHA prework
                </a>
              ) : null}
            </div>
            {submitted.map(row => (
              <div key={row.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="font-medium">{row.sourceLabel}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.issuer}
                      {row.credentialNumber ? ` · ${row.credentialType === "regulatory_license" ? "Licence no." : "Reference"}: ${row.credentialNumber}` : ""} · Valid until {dateLabel(row.expiresAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {row.evidenceUploaded ? (
                      <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-primary underline" onClick={async () => {
                        try {
                          const file = await utils.institutionAccountability.getMyCredentialEvidenceUrl.fetch({ credentialId: row.id });
                          window.open(file.url, "_blank", "noopener");
                        } catch { setMessage("We could not open that file. Please try again."); }
                      }}><Download className="h-3.5 w-3.5" /> Download</button>
                    ) : null}
                    <span className="rounded-full bg-muted px-2 py-1 text-xs capitalize">{statusLabel(row.displayStatus)}</span>
                  </div>
                </div>
                {row.reviewReason && (row.displayStatus === "rejected" || row.displayStatus === "revoked") ? (
                  <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">Reviewer's note: {row.reviewReason}</p>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {derivedSummary.length ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Paeds Resus certificates you have earned</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {derivedSummary.map(row => (
                <details key={row.id} className="rounded-lg border bg-muted/20 p-3">
                  <summary className="cursor-pointer list-none">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold">{credentialLabel(row.credentialType)}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{row.sourceLabel}</p>
                      </div>
                      <span className="text-xs font-medium text-primary">View details</span>
                    </div>
                    <p className="mt-2 flex items-center gap-1 text-xs capitalize"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {statusLabel(row.displayStatus)}</p>
                  </summary>
                  <div className="mt-3 border-t pt-3 text-xs text-muted-foreground">
                    <p>Issued {dateLabel(row.issuedAt)} · Valid until {dateLabel(row.expiresAt)}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
