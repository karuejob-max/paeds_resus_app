import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BriefcaseBusiness, ClipboardCheck, TrendingUp } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "wouter";
import { ProviderProfileForm } from "@/components/ProviderProfileForm";
import { ProfessionalIdentityCard } from "@/components/ProfessionalIdentityCard";
import { IerpInternProfileCard } from "@/components/IerpInternProfileCard";
import { ProviderCredentialsCard } from "@/components/ProviderCredentialsCard";

/** A profile section that can be folded away, so rarely changed parts do not push the important ones down. Opens itself when the link points at it. */
function ProfileSection({ id, title, description, defaultOpen = false, children }: { id: string; title: string; description: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    const openIfTargeted = () => {
      if (window.location.hash === `#${id}`) {
        setOpen(true);
        window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 50);
      }
    };
    openIfTargeted();
    window.addEventListener("hashchange", openIfTargeted);
    return () => window.removeEventListener("hashchange", openIfTargeted);
  }, [id]);
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-28 rounded-xl border bg-background">
      <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(o => !o)} className="flex w-full items-start justify-between gap-3 p-4 text-left">
        <span className="min-w-0"><span id={`${id}-heading`} className="block text-xl font-semibold text-foreground">{title}</span><span className="mt-1 block text-sm text-muted-foreground">{description}</span></span>
        <ChevronDown className={`mt-1 h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open ? <div id={`${id}-body`} className="border-t p-4">{children}</div> : null}
    </section>
  );
}

export default function ProviderProfile() {
  const { user, loading } = useAuth({ redirectOnUnauthenticated: true });
  const profileQuery = trpc.provider.getProfile.useQuery();
  const internProfileQuery = trpc.ierp.getMyInternProfile.useQuery(undefined, { retry: false });
  const workspaceQuery = trpc.institutionAccountability.getMyWorkspace.useQuery(undefined, {
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600" />
          <p className="text-muted-foreground">Loading professional profile…</p>
        </div>
      </div>
    );
  }

  const profile = profileQuery.data;
  const roleText = [
    (user as { providerType?: string | null } | null)?.providerType,
    (user as { cadre?: string | null } | null)?.cadre,
    (user as { cadreOther?: string | null } | null)?.cadreOther,
  ].filter(Boolean).join(" ").toLowerCase();
  const hasInternContext = /\bintern\b|\bnoi\b|\bcoi\b|\bmoi\b/.test(roleText) || Boolean(internProfileQuery.data);
  const readiness = profile?.professionalReadiness;
  const licenseStatus = readiness?.licenseRequired
    ? readiness.licenseStatus === "missing"
      ? "Required evidence missing"
      : readiness.licenseStatus === "expired"
        ? "Licence expired"
        : readiness.licenseStatus === "verified"
          ? "Licence verified"
          : "Licence awaiting review"
    : "Set your professional role to see whether a licence applies";
  const reviewInstitutions = (workspaceQuery.data?.institutions ?? []).filter(institution =>
    (workspaceQuery.data?.accountabilityInstitutionIds ?? []).includes(institution.id)
  );
  const facilityHistory = profile?.facilityHistory ?? [];
  const assignedInstitutionRoles = profile?.assignedInstitutionRoles ?? [];
  const workplaceCards = facilityHistory.length
    ? facilityHistory.map(institution => ({
        institutionId: institution.institutionId,
        institutionName: institution.institutionName,
        departments: institution.departments,
        membershipStatus: institution.membershipStatus,
      }))
    : reviewInstitutions.map(institution => ({
        institutionId: institution.id,
        institutionName: institution.companyName || "Institution",
        departments: [] as string[],
        membershipStatus: null,
      }));
  const jumpLinks = [
    { id: "professional-credentials", label: "Licences & evidence" },
    { id: "workplaces", label: "Workplaces" },
    { id: "identity", label: "Identity" },
    { id: "details", label: "Details" },
    { id: "intern-registration", label: "IERP" },
    { id: "records", label: "Records" },
    { id: "progress", label: "Progress" },
  ];

  return (
    <div className="min-h-screen bg-muted/30 p-4 md:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {profileQuery.isLoading ? <p className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">Loading your professional profile details…</p> : null}
        {profileQuery.isError ? <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Some profile details could not be loaded. You can still review and update your professional credentials below.</p> : null}
        <div>
          <h1 className="text-3xl font-bold text-foreground">Professional profile</h1>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
            Keep your professional identity, licence evidence, and provider information accurate in one place. Account security and workplace access remain separate so one field is not mistaken for another.
          </p>
          {profileQuery.isLoading || workspaceQuery.isLoading ? (
            <p className="mt-2 text-sm text-muted-foreground">Checking workplace department…</p>
          ) : profile?.department ? (
            <p className="mt-2 text-sm font-medium text-primary">Current workplace department: {profile.department}{" "}<Link href="/workplaces" className="underline">Change</Link></p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No workplace department set yet. <Link href="/workplaces" className="text-primary underline">Set it in Workplaces & access</Link>.</p>
          )}
        </div>

        <nav aria-label="Profile sections" className="sticky top-[4.5rem] z-20 -mx-1 overflow-x-auto rounded-xl border bg-background/95 p-1 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/80">
          <div className="flex min-w-max gap-1">
            {jumpLinks.map(link => (
              <a key={link.id} href={`#${link.id}`} className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline focus-visible:ring-2 focus-visible:ring-ring">
                {link.label}
              </a>
            ))}
          </div>
        </nav>

        <Card className="border-slate-200 bg-background shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><BriefcaseBusiness className="h-5 w-5 text-primary" /> Your profile at a glance</CardTitle>
            <CardDescription>Identity, required evidence, and workplace access are separate records. Completing this page does not grant clinical duties or institutional permissions.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border bg-muted/20 p-3"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Profile details</p><p className="mt-1 text-sm font-semibold">{profile?.profileCompletionPercentage ?? 0}% complete</p></div>
            <div className="rounded-lg border bg-muted/20 p-3"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Required evidence</p><p className="mt-1 text-sm font-semibold">{licenseStatus}</p></div>
            <div className="rounded-lg border bg-muted/20 p-3"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Workplace access</p><p className="mt-1 text-sm font-semibold">{profileQuery.isLoading || workspaceQuery.isLoading ? "Checking…" : profile?.department ? `Department: ${profile.department}` : "Not configured"}</p></div>
          </CardContent>
        </Card>

        <ProfileSection id="professional-credentials" title="Licences and professional evidence" description="Add or renew your nursing licence and your BLS/ACLS (Life Support) certificates. Uploaded evidence is private and reviewed only by authorised reviewers." defaultOpen>
          <div id="licence" className="scroll-mt-24"><ProviderCredentialsCard /></div>
        </ProfileSection>

        <ProfileSection id="workplaces" title="Workplace access" description="Institutions and departments you belong to.">
          <Card className="border-indigo-200 bg-indigo-50/60 dark:border-indigo-900/50 dark:bg-indigo-950/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-indigo-950 dark:text-indigo-100">
                <ClipboardCheck className="h-5 w-5 text-indigo-700" />
                Institutional administration
              </CardTitle>
              <CardDescription>
                Your institutional responsibilities and review queues are shown below. These badges describe assigned platform roles; they do not replace acceptance or competency evidence.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {workplaceCards.map(institution => (
                <div key={institution.institutionId} className="flex flex-col gap-3 rounded-lg border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">{institution.institutionName}</p>
                    <p className="text-xs text-muted-foreground">{institution.departments?.length ? `Department: ${institution.departments.join(", ")}` : "No department recorded yet"}{institution.membershipStatus ? ` · membership ${institution.membershipStatus}` : ""}</p>
                  </div>
                  <Link href={`/workplaces?institutionId=${institution.institutionId}`}>
                    <Button type="button" variant="outline" size="sm">Manage workplace</Button>
                  </Link>
                </div>
              ))}
              {profileQuery.isLoading || workspaceQuery.isLoading ? <p className="text-sm text-muted-foreground">Checking institution and department links…</p> : null}
              {!profileQuery.isLoading && !workspaceQuery.isLoading && !facilityHistory.length && !reviewInstitutions.length ? <p className="text-sm text-muted-foreground">No institution or department is linked to this account yet.</p> : null}
              {assignedInstitutionRoles.length ? (
                <div className="border-t pt-4">
                  <p className="text-sm font-semibold">Assigned platform roles</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {assignedInstitutionRoles.map((role, index) => (
                      <div key={`${role.institutionId}-${role.roleKey}-${role.department ?? "all"}-${index}`} className="rounded-lg border bg-background p-3">
                        <p className="text-sm font-medium">{role.roleLabel}</p>
                        <p className="text-xs text-muted-foreground">{role.institutionName}{role.department ? ` · ${role.department}` : ""} · {role.status.replaceAll("_", " ")}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </ProfileSection>

        <ProfileSection id="identity" title="Professional identity" description="Set the role and professional area that describe you. These help route learning and workplace workflows but do not grant permissions.">
          <ProfessionalIdentityCard />
        </ProfileSection>

        <ProfileSection id="details" title="Professional details" description="Experience, languages and a short summary. Optional: it only affects the completion percentage. Where a verified licence exists, experience comes from its first issue date.">
          <ProviderProfileForm experienceOverride={readiness?.experienceYears ?? null} />
        </ProfileSection>

        {hasInternContext ? (
          <ProfileSection id="intern-registration" title="Intern registration" description="Separate from your licence and certificates. Needed only for the Intern Emergency Readiness Program.">
            <IerpInternProfileCard />
          </ProfileSection>
        ) : (
          <Card id="intern-registration" className="scroll-mt-28 border-indigo-200 bg-indigo-50/40 dark:border-indigo-900/50 dark:bg-indigo-950/20">
            <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <div><p className="font-semibold text-indigo-950 dark:text-indigo-100">Already in the intern programme?</p><p className="mt-1 text-sm text-indigo-900/80 dark:text-indigo-100/80">IERP is closed to new sign-ups. Open this only if you joined it and still need to send deployment evidence.</p></div>
              <Link href="/programs/ierp/enroll"><Button type="button" variant="outline">Open intern registration</Button></Link>
            </CardContent>
          </Card>
        )}

        <Card id="records" className="scroll-mt-28 border-blue-200 bg-blue-50/60 dark:border-blue-900/50 dark:bg-blue-950/20">
          <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-blue-950 dark:text-blue-100">Professional records</h2>
                <p className="mt-1 text-sm text-blue-900/80 dark:text-blue-100/80">
                Certificates, CPD, life-support evidence, and Fellowship records are organised in one Records destination. Regulatory evidence is managed above when an action is needed.
              </p>
            </div>
            <Link href="/my-progress?section=records"><Button type="button" variant="outline">Open Certificates &amp; Records</Button></Link>
          </CardContent>
        </Card>

        <Card id="progress" className="scroll-mt-28">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><TrendingUp className="h-5 w-5 text-primary" /> Professional progress</CardTitle>
            <CardDescription>
              Performance analytics are separate from professional identity. They are personal insight, not a public ranking or proof of competency.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/my-progress?section=overview">
              <Button type="button" variant="outline">Open Professional progress</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
