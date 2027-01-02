import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, Clock3, Users } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import CadreProgressiveSelector from "@/components/CadreProgressiveSelector";
import ShareCommunityButton from "@/components/ShareCommunityButton";
import { COMMON_FACILITY_COUNTRIES, KENYA_COUNTIES } from "@shared/kenya-counties";

type CommunityLocationType = "kenya" | "international";
const sessionColorClasses = [
  "border-sky-200 bg-sky-50/70 dark:border-sky-900 dark:bg-sky-950/20",
  "border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/20",
  "border-violet-200 bg-violet-50/70 dark:border-violet-900 dark:bg-violet-950/20",
  "border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/20",
  "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/20",
];
const fmt = (value: Date | string | null | undefined) =>
  value
    ? new Intl.DateTimeFormat("en-KE", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Nairobi",
      }).format(new Date(value))
    : "Time to be confirmed";

export default function CodeReadyCommunity() {
  usePageMeta({
    title: "Free BLS & ACLS readiness sessions — Paeds Resus",
    description:
      "Free Code Ready readiness sessions for healthcare professionals and hospital teams across Kenya.",
    path: "/code-ready-community",
  });
  const sessionQueryFrom = useMemo(() => new Date(), []);
  const sessions = trpc.community.listSessions.useQuery({
    from: sessionQueryFrom,
  });
  const { user, isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const register = trpc.community.registerGuest.useMutation();
  const registerSignedIn = trpc.community.registerForSession.useMutation();
  const registrationProfile = trpc.community.getRegistrationProfile.useQuery(undefined, { enabled: isAuthenticated, retry: false, staleTime: 5 * 60 * 1000 });
  const recordInterest = trpc.community.recordInterest.useMutation();
  const claimRegistration = trpc.community.claimRegistration.useMutation();
  const unclaimedRegistrations = trpc.community.myUnclaimedRegistrations.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const programmeEnrollments = trpc.community.myProgrammeEnrollments.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const cancelProgrammeEnrollment = trpc.community.cancelProgrammeEnrollment.useMutation({ onSuccess: () => void programmeEnrollments.refetch() });
  const recoverConfirmationId = trpc.community.recoverConfirmationId.useMutation();
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const value = Number(new URLSearchParams(window.location.search).get("sessionId"));
    return Number.isInteger(value) && value > 0 ? value : null;
  });
  const [done, setDone] = useState<number | null>(null);
  const [joinUrl, setJoinUrl] = useState<string | null>(null);
  const [claimId, setClaimId] = useState("");
  const [claimEvidence, setClaimEvidence] = useState<"email" | "phone">("email");
  const [facilityQuery, setFacilityQuery] = useState("");
  const [editDetails, setEditDetails] = useState(false);
  const [showLegacyClaim, setShowLegacyClaim] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const formCardRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    cadre: "",
    cadreOther: "",
    subSpecialty: "",
    locationType: "kenya" as CommunityLocationType,
    country: "Kenya",
    county: "",
    institution: "",
    promotionalConsent: false,
    joinAllRemaining: false,
  });
  const selected = useMemo(
    () => sessions.data?.find(row => row.session.id === selectedId),
    [sessions.data, selectedId]
  );
  const facilitySearch = trpc.institution.searchKmhflFacilities.useQuery(
    { query: facilityQuery.trim(), limit: 8 },
    { enabled: facilityQuery.trim().length >= 2, staleTime: 5 * 60 * 1000 }
  );
  useEffect(() => {
    if (!selected) return;
    const timer = window.setTimeout(() => {
      formCardRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [selectedId, selected]);
  useEffect(() => {
    const profile = registrationProfile.data;
    if (!profile) return;
    const isKenya = !profile.country || profile.country === "Kenya";
    setForm(previous => ({ ...previous, fullName: profile.fullName || previous.fullName, email: profile.email || previous.email, phone: profile.phone || previous.phone, cadre: profile.cadre || previous.cadre, cadreOther: profile.cadreOther || previous.cadreOther, county: profile.county || previous.county, institution: profile.institution || previous.institution, country: profile.country || previous.country, locationType: isKenya ? "kenya" : "international" }));
    if (isAuthenticated && (!profile.fullName || !profile.cadre || (isKenya && !profile.county) || (!isKenya && !profile.country))) {
      setEditDetails(true);
      setFormError("Your saved profile is missing a required detail. Complete the highlighted fields once, then register.");
    }
  }, [registrationProfile.data]);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    (setFormError(null), setForm(previous => ({ ...previous, [key]: value })));
  const campaign = () => ({
    campaignSource: new URLSearchParams(window.location.search).get("utm_source") ?? undefined,
    campaignMedium: new URLSearchParams(window.location.search).get("utm_medium") ?? undefined,
    campaignName: new URLSearchParams(window.location.search).get("utm_campaign") ?? undefined,
    campaignContent: new URLSearchParams(window.location.search).get("utm_content") ?? undefined,
    referralCode: new URLSearchParams(window.location.search).get("ref") ?? undefined,
  });
  const submit = () => {
    if (!selected) return;
    const missing: string[] = [];
    if (!form.fullName.trim()) missing.push("full name");
    if (!form.cadre) missing.push("professional cadre");
    if (form.locationType === "kenya" && !form.county) missing.push("county");
    if (form.locationType === "international" && !form.country) missing.push("country");
    if (!isAuthenticated && !form.phone) missing.push("phone / WhatsApp number");
    if (!isAuthenticated && !form.email) missing.push("email address");
    if (missing.length) {
      if (isAuthenticated) setEditDetails(true);
      setFormError(`Please add your ${missing.join(", ")} before registering.`);
      return;
    }
    const common = { sessionId: selected.session.id, fullName: form.fullName, phone: form.phone || undefined, professionalCategory: form.cadre, cadreOther: form.cadreOther || form.subSpecialty || undefined, locationType: form.locationType, country: form.country, county: form.county || undefined, institution: form.institution || undefined, promotionalConsent: form.promotionalConsent, joinAllRemaining: form.joinAllRemaining, ...campaign() };
    if (isAuthenticated) {
      registerSignedIn.mutate({ ...common, confirmation: true }, { onSuccess: result => { setDone(result.registrationId); setJoinUrl(result.joinUrl); } });
      return;
    }
    register.mutate(
      { ...common, email: form.email },
      { onSuccess: result => { setDone(result.registrationId); setJoinUrl(null); } }
    );
  };
  return (
    <main className="min-h-screen bg-slate-50/70 dark:bg-slate-950/30">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <header className="mx-auto max-w-3xl text-center">
          <Badge variant="outline" className="mb-4">
            Code Ready readiness sessions
          </Badge>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
            Build hospital readiness together
          </h1>
          <p className="mt-4 text-base leading-7 text-muted-foreground sm:text-lg">
            Free online readiness sessions for individuals and hospital teams
            across Kenya. Practise BLS and ACLS readiness together on Monday,
            Tuesday, or Wednesday evenings. PALS and NRP are bonus pathways in
            Code Ready; these sessions are not formal certification.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Badge variant="secondary">
              <Clock3 className="mr-1 h-3.5 w-3.5" />
              8:00–9:00 PM EAT
            </Badge>
            <Badge variant="secondary">
              <Users className="mr-1 h-3.5 w-3.5" />
              Free to attend
            </Badge>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            Choose the next session below. On the day, return to this page and use
            <span className="font-medium text-foreground"> Join the session</span>;
            registered participants also receive the joining instructions and reminders.
          </p>
          <div className="mx-auto mt-6 max-w-xl rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-left dark:border-teal-900 dark:bg-teal-950/20" data-testid="community-share-hero">
            <p className="font-semibold text-teal-950 dark:text-teal-100">Bring a colleague into the practice</p>
            <p className="mt-1 text-sm text-teal-900/80 dark:text-teal-100/80">Share this free community simulations page with your ward or hospital team. Registration is separate from paid Code Ready enrolment.</p>
            <div className="mt-3"><ShareCommunityButton compact /></div>
          </div>
        </header>
        <Card className="mx-auto mt-8 max-w-3xl">
          <CardHeader>
              <CardTitle>{isAuthenticated ? "Your Paeds Resus details" : "Connect a previous community registration"}</CardTitle>
            <CardDescription>
              {isAuthenticated ? "We will use the verified details already on your account. Edit them only if something has changed." : "Already have a Paeds Resus account? Sign in and connect your registration so your verified community history can follow your learning journey. Your original registration record is not rewritten."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isAuthenticated ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
                  <div>
                    <p><span className="font-medium">Using your saved account details:</span> {user?.email || user?.phone || user?.name || "your Paeds Resus account"}.</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {[form.fullName, form.cadre, form.county || form.country, form.institution].filter(Boolean).join(" · ") || "Your saved participant profile"}
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={() => setEditDetails(value => !value)}>{editDetails ? "Use saved details" : "Edit my details"}</Button>
                </div>
                {unclaimedRegistrations.data?.length ? (
                  <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                    <p className="text-sm font-medium">Verified registrations ready to connect</p>
                    <div className="mt-2 space-y-2">
                      {unclaimedRegistrations.data.map(row => (
                        <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span>{row.topic || "Community session"} · {fmt(row.startsAt)}</span>
                          <Button type="button" size="sm" variant="outline" disabled={claimRegistration.isPending} onClick={() => claimRegistration.mutate({ registrationId: row.id, evidenceType: "email" }, { onSuccess: () => { void utils.community.myUnclaimedRegistrations.invalidate(); void utils.community.getRegistrationProfile.invalidate(); } })}>Connect</Button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {programmeEnrollments.data?.filter(row => ["active", "paused"].includes(row.status)).map(row => (
                  <div key={row.id} className="rounded-lg border border-emerald-300/50 bg-emerald-50/50 p-3 dark:bg-emerald-950/20">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm"><strong>Series enrolment active:</strong> {row.programmeName}</p>
                      <Button type="button" size="sm" variant="outline" disabled={cancelProgrammeEnrollment.isPending} onClick={() => cancelProgrammeEnrollment.mutate({ enrollmentId: row.id })}>Cancel remaining sessions</Button>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Future reminders will stop after cancellation. Historical registrations and attendance records remain unchanged.</p>
                  </div>
                ))}
                <div className="border-t pt-3">
                  <Button type="button" variant="ghost" className="px-0 text-sm" onClick={() => setShowLegacyClaim(value => !value)}>
                    {showLegacyClaim ? "Hide older-registration tools" : "Connect an older community registration"}
                  </Button>
                  {showLegacyClaim ? (
                    <div className="mt-3 space-y-3 rounded-lg border border-dashed p-3">
                      <p className="text-sm text-muted-foreground">Use this only if you registered before creating or signing in to your Paeds Resus account. It is not needed for a new registration on this page.</p>
                      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                        <Input
                          inputMode="numeric"
                          placeholder="Confirmation ID"
                          value={claimId}
                          onChange={event => setClaimId(event.target.value.replace(/\D/g, ""))}
                          aria-label="Community registration confirmation ID"
                        />
                        <select
                          className="flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm"
                          value={claimEvidence}
                          onChange={event => setClaimEvidence(event.target.value as "email" | "phone")}
                          aria-label="Claim verification method"
                        >
                          <option value="email">Verify by email</option>
                          <option value="phone">Verify by phone</option>
                        </select>
                        <Button
                          disabled={claimRegistration.isPending || !claimId}
                          onClick={() => claimRegistration.mutate({ registrationId: Number(claimId), evidenceType: claimEvidence })}
                        >
                          {claimRegistration.isPending ? "Connecting…" : "Connect registration"}
                        </Button>
                      </div>
                      <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-muted-foreground">Did not receive the old confirmation ID?</p>
                        <Button type="button" variant="outline" disabled={recoverConfirmationId.isPending} onClick={() => recoverConfirmationId.mutate()}>
                          {recoverConfirmationId.isPending ? "Sending…" : "Send my confirmation ID"}
                        </Button>
                      </div>
                      {recoverConfirmationId.isSuccess ? <p className="text-sm text-emerald-700" role="status">If delivery is configured, check this account email and its spam or junk folder.</p> : null}
                      {recoverConfirmationId.error ? <p className="text-sm text-destructive" role="alert">{recoverConfirmationId.error.message}</p> : null}
                    </div>
                  ) : null}
                </div>
                {claimRegistration.isSuccess ? (
                  <p className="text-sm text-emerald-700" role="status">
                    Connected. Your verified community details were added to your participant profile without changing the historical registration.
                  </p>
                ) : null}
                {claimRegistration.error ? (
                  <p className="text-sm text-destructive" role="alert">{claimRegistration.error.message}</p>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">Sign in first, then enter the confirmation ID from your registration email.</p>
                <Button asChild variant="outline">
                  <a href={getLoginUrl(`${window.location.pathname}?claim=1${selectedId ? `&sessionId=${selectedId}` : ""}`)}>Sign in to connect</a>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
        <div className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <Card>
            <CardHeader>
              <CardTitle>Upcoming readiness sessions</CardTitle>
              <CardDescription>
                The next available session is listed first. Select it to see the
                Nairobi time, short session brief, and registration action.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {sessions.isLoading ? (
                <p className="text-sm text-muted-foreground">
                  Loading sessions…
                </p>
              ) : sessions.error ? (
                <p className="text-sm text-destructive">
                  Sessions are temporarily unavailable. Please try again.
                </p>
              ) : sessions.data?.length ? (
                sessions.data.map((row, index) => (
                  <div key={row.session.id} className="space-y-2">
                  <button
                    type="button"
                    aria-pressed={selectedId === row.session.id}
                    onClick={() => {
                      setSelectedId(row.session.id);
                      setDone(null);
                      const params = new URLSearchParams(window.location.search);
                      params.set("sessionId", String(row.session.id));
                      window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
                    }}
                    className={`w-full rounded-xl border p-4 text-left transition ${sessionColorClasses[index % sessionColorClasses.length]} ${selectedId === row.session.id ? "border-primary ring-2 ring-primary/30" : "hover:-translate-y-0.5 hover:shadow-sm"}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">
                          {index === 0 ? <Badge className="mr-2 bg-primary text-primary-foreground">Next session</Badge> : null}
                          {row.session.topic || row.programmeName}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          <CalendarDays className="mr-1 inline h-4 w-4" />
                          {fmt(row.session.startsAt)}
                        </p>
                        {row.session.description ? (
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {row.session.description}
                          </p>
                        ) : null}
                      </div>
                      <Badge
                        variant={
                          selectedId === row.session.id ? "default" : "outline"
                        }
                      >
                        {row.session.meetUrl
                          ? "Link ready"
                          : "Registration open"}
                      </Badge>
                    </div>
                    {selectedId === row.session.id ? (
                      <p
                        className="mt-2 text-xs font-medium text-primary"
                        role="status"
                      >
                        Session selected — your next step is below.
                      </p>
                    ) : null}
                  </button>
                  {index === 0 ? <a className="block px-4 text-sm font-medium text-primary underline" href="/code-ready?source=community-next-session">Explore paid Code Ready for your individual or hospital team</a> : null}
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  No published sessions are currently open.
                </p>
              )}
              {selected ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() =>
                    formCardRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    })
                  }
                >
                  Register for the selected session
                </Button>
              ) : null}
            </CardContent>
          </Card>
          <Card
            ref={formCardRef}
            id="community-registration-form"
            className="scroll-mt-6"
          >
            <CardHeader>
              <CardTitle>
                {done ? "You are registered" : isAuthenticated ? "Join this session" : "Register without an account"}
              </CardTitle>
              <CardDescription>
                {done
                  ? "Keep this confirmation number for your records."
                  : isAuthenticated ? "Tap register to use your saved details. Each session gets its own registration and attendance record; your previous history is not rewritten." : "Your details are used for this session and programme operations. Marketing consent is optional."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {done ? (
                <div className="space-y-4">
                  <div className="rounded-xl bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                    <CheckCircle2 className="mb-2 h-6 w-6" />
                    <p className="font-medium">
                      {isAuthenticated ? "Registration confirmed" : "Registration received — verify your email"}
                    </p>
                    <p className="mt-1 text-sm">Confirmation ID: {done}</p>
                    <p className="mt-2 text-sm">
                      {isAuthenticated ? "Your account is connected to this session registration. Keep the confirmation number for your records." : "Check the email address you entered and use the single-use verification link. Calendar joining instructions and the session link will be provided only after verification and successful delivery checks."}
                    </p>
                    {joinUrl ? <Button asChild className="mt-3"><a href={joinUrl} target="_blank" rel="noreferrer">Join the session</a></Button> : null}
                    {isAuthenticated ? <p className="mt-2 text-xs">Your Calendar invitation is being prepared. A successful Calendar update means Google accepted the attendee update; it does not by itself prove mailbox delivery.</p> : null}
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDone(null);
                      setSelectedId(null);
                      setJoinUrl(null);
                    }}
                  >
                    Register for another session
                  </Button>
                  <Button asChild className="w-full">
                    <a href="/code-ready?source=community">
                      See how Code Ready works
                    </a>
                  </Button>
                  {!isAuthenticated ? (
                    <Button asChild variant="outline" className="w-full">
                      <a href={`/register?next=${encodeURIComponent(`/code-ready-community?claim=1&sessionId=${selectedId ?? ""}`)}`}>
                        Create an account and connect this history
                      </a>
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={recordInterest.isPending}
                    onClick={() =>
                      recordInterest.mutate({
                        registrationId: done,
                        interestStatus: "interested",
                      })
                    }
                  >
                    {recordInterest.isPending
                      ? "Saving…"
                      : "I want to learn more about Code Ready"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Code Ready brings together BLS and ACLS for individual and
                    hospital team readiness, with PALS and NRP as bonus
                    pathways. Claiming this participation later lets Paeds Resus
                    connect your community history to your learning journey.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {!selected ? (
                    <p className="text-sm text-muted-foreground">
                      Choose a session first.
                    </p>
                  ) : (
                    <>
                      <div className="rounded-lg bg-muted p-3 text-sm">
                        <span className="font-medium">Selected:</span>{" "}
                        {selected.session.topic || selected.programmeName} ·{" "}
                        {fmt(selected.session.startsAt)}
                      </div>
                      {isAuthenticated ? <>
                        <p className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-muted-foreground">{editDetails ? "Update anything that has changed, then register. Your updated information will be saved to your account while this session keeps its own historical snapshot." : "We will use the information already saved to your account. You do not need to complete these fields again."}</p>
                        {!editDetails ? <div className="rounded-lg border bg-background p-3 text-sm">
                          <div className="font-medium">Email / Google account for joining</div>
                          <div className="mt-1 break-all text-muted-foreground">{form.email || "No email is saved on this Paeds Resus account"}</div>
                          <div className="mt-1 text-xs text-muted-foreground">This is the account email used for Calendar and Meet joining instructions. It cannot be changed here.</div>
                        </div> : null}
                      </> : null}
                      <div className={`${isAuthenticated && !editDetails ? "hidden" : "grid"} gap-3 sm:grid-cols-2`}>
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label>Full name *</Label>
                          <Input
                            value={form.fullName}
                            onChange={e => set("fullName", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Phone / WhatsApp {isAuthenticated ? "(optional)" : "*"}</Label>
                          <Input
                            value={form.phone}
                            onChange={e => set("phone", e.target.value)}
                            placeholder="+254…"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Email / Google account for joining *</Label>
                            <Input
                              type="email"
                              value={form.email}
                              onChange={e => set("email", e.target.value)}
                              disabled={isAuthenticated}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Professional cadre *</Label>
                          <CadreProgressiveSelector
                            value={form.cadre}
                            onChange={value => set("cadre", value)}
                            cadreOtherValue={form.cadreOther}
                            onCadreOtherChange={value =>
                              set("cadreOther", value)
                            }
                            subSpecialtyValue={form.subSpecialty}
                            onSubSpecialtyChange={value =>
                              set("subSpecialty", value)
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Location *</Label>
                          <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={form.locationType} onChange={e => { const type = e.target.value as CommunityLocationType; set("locationType", type); set("country", type === "kenya" ? "Kenya" : ""); set("county", ""); }}>
                            <option value="kenya">Kenya</option>
                            <option value="international">Outside Kenya</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>{form.locationType === "kenya" ? "County *" : "Country *"}</Label>
                          {form.locationType === "kenya" ? (
                            <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={form.county} onChange={e => set("county", e.target.value)}>
                              <option value="">Select your county</option>
                              {KENYA_COUNTIES.map(county => <option key={county} value={county}>{county}</option>)}
                            </select>
                          ) : (
                            <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={form.country} onChange={e => set("country", e.target.value)}>
                              <option value="">Select your country</option>
                              {COMMON_FACILITY_COUNTRIES.filter(country => country !== "Kenya").map(country => <option key={country} value={country}>{country}</option>)}
                            </select>
                          )}
                        </div>
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label>Institution (optional)</Label>
                          <div className="relative">
                            <Input
                              value={form.institution}
                              onChange={e => {
                                set("institution", e.target.value);
                                setFacilityQuery(e.target.value);
                              }}
                              placeholder="Start typing, e.g. Consolata"
                              autoComplete="organization"
                            />
                            {facilityQuery.trim().length >= 2 &&
                            facilitySearch.data?.length ? (
                              <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border bg-background shadow-lg">
                                <p className="border-b px-3 py-2 text-xs text-muted-foreground">
                                  Choose the matching facility from the Kenya
                                  facility registry
                                </p>
                                {facilitySearch.data.map(facility => (
                                  <button
                                    key={facility.id}
                                    type="button"
                                    className="w-full px-3 py-2 text-left hover:bg-muted"
                                    onClick={() => {
                                      set("institution", facility.name);
                                      setFacilityQuery("");
                                      if (facility.county)
                                        set("county", facility.county);
                                    }}
                                  >
                                    <span className="block text-sm font-medium">
                                      {facility.name}
                                    </span>
                                    <span className="block text-xs text-muted-foreground">
                                      {[facility.county, facility.code]
                                        .filter(Boolean)
                                        .join(" • ")}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Start typing a hospital name. Selecting a registry
                            match also fills its county.
                          </p>
                        </div>
                      </div>
                      <label className="flex gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={form.promotionalConsent}
                          onChange={e =>
                            set("promotionalConsent", e.target.checked)
                          }
                        />
                        I agree to receive optional Paeds Resus programme
                        updates by WhatsApp/email.
                      </label>
                      <label className="flex gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                        <input
                          type="checkbox"
                          checked={form.joinAllRemaining}
                          onChange={e => set("joinAllRemaining", e.target.checked)}
                        />
                        <span>
                          <strong>Join all remaining simulations</strong>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Register me for every future session in this programme and send reminders 24 hours, 1 hour, 30 minutes, and at the start. I can cancel individual sessions or the full series later.
                          </span>
                        </span>
                      </label>
                      {formError ? <p className="text-sm text-destructive" role="alert">{formError}</p> : null}
                      {register.error || registerSignedIn.error ? (
                        <p className="text-sm text-destructive" role="alert">
                          {(register.error ?? registerSignedIn.error)?.message ===
                          "Email verification is not configured."
                            ? "Registration is temporarily unavailable while email delivery is being completed. Please try again shortly."
                            : (register.error ?? registerSignedIn.error)?.message}
                        </p>
                      ) : null}
                      <Button
                        className="w-full"
                        disabled={
                          register.isPending || registerSignedIn.isPending
                        }
                        onClick={submit}
                      >
                        {register.isPending || registerSignedIn.isPending
                          ? "Registering…"
                          : isAuthenticated ? "Register me for this session" : "Reserve my free session"}
                      </Button>
                      <p className="text-xs text-muted-foreground">
                        Registration is not conditional on marketing consent. We
                        do not auto-create an account. Register with the Google
                        account you will use to join the session. Your attendance
                        remains separate from registration and controls any future
                        attendance certificate or CPD record.
                      </p>
                    </>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
        <p className="mx-auto mt-8 max-w-3xl text-center text-xs text-muted-foreground">
          Sessions are educational simulations and do not replace local
          emergency policy, clinical judgement, formal certification, or
          patient-specific advice.
        </p>
      </div>
    </main>
  );
}
