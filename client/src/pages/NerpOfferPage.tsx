import ShareWithColleague from "@/components/ShareWithColleague";
import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { NERP_PATHWAY_ENTRY_PATH } from "@shared/nerp-pathway";
import { ProgramJourneyCard } from "@/components/ProgramJourneyCard";
import { JsonLdScript } from "@/components/JsonLdScript";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { buildBreadcrumbListJsonLd, buildJsonLdGraph, buildOrganizationJsonLd } from "@/lib/seo-schema";

export default function NerpOfferPage() {
  useScrollToTop();
  usePageMeta({
    title: "NERP Kenya — Nursing Emergency Readiness Program | Paeds Resus",
    description:
      "NERP is Paeds Resus's staged nursing emergency-readiness pathway in Kenya: six monthly KES 2,500 payments, BLS-first learning, ACLS progression, and verified professional eligibility.",
    path: "/programs/nerp-acls",
  });
  const jsonLd = buildJsonLdGraph([
    buildOrganizationJsonLd(),
    {
      "@context": "https://schema.org",
      "@type": "Course",
      name: "NERP — Nursing Emergency Readiness Program",
      description:
        "A staged nursing emergency-readiness pathway in Kenya combining BLS-first learning, ACLS progression, evidence, and programme guidance.",
      url: "https://www.paedsresus.com/programs/nerp-acls",
      courseCode: "NERP",
      provider: { "@id": "https://www.paedsresus.com/#organization" },
      inLanguage: "en",
      educationalLevel: "Professional",
      hasCourseInstance: { "@type": "CourseInstance", courseMode: "blended", location: { "@type": "Place", name: "Kenya" } },
      offers: {
        "@type": "Offer",
        price: 15000,
        priceCurrency: "KES",
        url: "https://www.paedsresus.com/programs/nerp-acls",
      },
    },
    buildBreadcrumbListJsonLd([
      { name: "Home", path: "/" },
      { name: "For providers", path: "/for-providers" },
      { name: "NERP", path: "/programs/nerp-acls" },
    ]),
  ]);
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();
  const eligibility = trpc.nerp.getEligibility.useQuery(undefined, { enabled: !!user, retry: false });
  const enrollment = trpc.nerp.getMyEnrollment.useQuery(undefined, {
    enabled: Boolean(user && eligibility.data?.eligible === true),
    retry: false,
  });
  const { data: journey } = trpc.nerp.getJourneyStatus.useQuery(undefined, {
    enabled: Boolean(user),
    retry: false,
  });
  const canStart = eligibility.data?.eligible === true;
  const paymentComplete = enrollment.data?.paymentState?.status === "completed";
  const paymentConfirmed = Boolean(
    enrollment.data?.paymentState &&
      (paymentComplete || enrollment.data.paymentState.amountPaidKes > 0)
  );
  useEffect(() => {
    if (!user || enrollment.isLoading || !paymentConfirmed) return;
    navigate(`${NERP_PATHWAY_ENTRY_PATH}${window.location.hash}`);
  }, [enrollment.isLoading, navigate, paymentConfirmed, user]);
  const verificationPending = eligibility.data?.state === "pending_review";
  const eligibilityMessage = eligibility.isError
    ? "We could not check your NERP eligibility right now. Refresh and try again; no profile or payment record has been changed."
    : eligibility.data?.message;
  const nextHref = !user
    ? `/login?redirect=${encodeURIComponent(NERP_PATHWAY_ENTRY_PATH)}`
    : canStart
      ? paymentConfirmed
        ? NERP_PATHWAY_ENTRY_PATH
        : "/programs/nerp-acls/enroll"
      : verificationPending
        ? NERP_PATHWAY_ENTRY_PATH
        : "/provider-profile?returnTo=%2Fprograms%2Fnerp-acls";

  const checkingLearnerWorkspace = Boolean(
    loading || (user && (eligibility.isLoading || (canStart && enrollment.isLoading))),
  );

  if (checkingLearnerWorkspace) {
    return (
      <main className="min-h-[60vh] bg-muted/20 px-4 py-16 md:px-8">
        <div className="mx-auto max-w-2xl rounded-2xl border border-brand-orange/20 bg-background p-8 text-center shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-orange">NERP learner workspace</p>
          <h1 className="mt-3 text-2xl font-semibold text-foreground">{loading ? "Checking your account…" : "Checking your NERP progress…"}</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {loading
              ? "We are confirming your session before choosing the correct NERP entry point."
              : "We are checking your eligibility, payment status, learning record, and next available action. No payment or course access has been changed."}
          </p>
        </div>
      </main>
    );
  }

  return (
    <>
      <JsonLdScript data={jsonLd} />
      <div className="min-h-screen bg-muted/20 px-4 py-10 md:px-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <section className="rounded-3xl border border-brand-orange/20 bg-gradient-to-br from-brand-surface via-background to-orange-50/40 p-6 shadow-sm md:p-10">
          <div className="max-w-3xl space-y-5">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-orange">
              For Kenyan nurses
            </p>
            <h1 className="text-3xl font-bold tracking-tight md:text-5xl">
              Your path from BLS to ACLS readiness
            </h1>
            <p className="text-lg leading-8 text-muted-foreground">
              The Nursing Emergency Readiness Program is made for nurses. Show your licence, then pay by M-Pesa from KES 2,500 and clear the KES 15,000 total at your own pace. You get the Complete Four: BLS, ACLS, PALS and NRP. ACLS carries the AHA eCard; the others carry Paeds Resus certificates. PALS opens after ACLS, then NRP.
            </p>
            {!user && (
              <ol className="grid gap-2 text-sm sm:grid-cols-3" aria-label="How it works">
                {["Create a free account or sign in", "Add a photo of your nursing licence (an expired one is fine)", "Pay KES 2,500 by M-Pesa on your phone"].map((t, i) => (
                  <li key={t} className="flex items-start gap-2 rounded-xl border bg-background/70 p-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-orange text-xs font-bold text-white">{i + 1}</span><span>{t}</span></li>
                ))}
              </ol>
            )}
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="cta" size="lg" disabled={loading || (!!user && (eligibility.isLoading || enrollment.isLoading))}>
                <Link href={nextHref}>
                  {!user
                    ? "Sign in to continue"
                    : !canStart
                      ? verificationPending
                        ? "View verification status"
                        : "Complete professional credentials"
                      : paymentConfirmed
                        ? "Continue to learning"
                        : "Make your first NERP payment"}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              {user && eligibilityMessage && (eligibility.isError || eligibility.data?.eligible === false) && (
                <p className="max-w-xl text-sm text-muted-foreground">
                  {eligibilityMessage}
                  {eligibility.data && !eligibility.isError ? (
                    <>{" "}<Link href="/provider-profile?returnTo=%2Fprograms%2Fnerp-acls#licence" className="font-medium text-primary underline">Open professional credentials</Link></>
                  ) : null}
                </p>
              )}
              {user && verificationPending && (
                <p className="max-w-xl text-sm text-muted-foreground">
                  Your NCK evidence is under review. You may start the NERP payment now; after the first confirmed KES 2,500 instalment, BLS cognitive coursework becomes available. If the submission is rejected or revoked, access pauses and the specific reason will be shown for correction.
                  {" "}<Link href={NERP_PATHWAY_ENTRY_PATH} className="font-medium text-primary underline">View NERP next step</Link>
                </p>
              )}
              {user && eligibility.data?.eligible && enrollment.data?.offer && !paymentConfirmed && (
                <p className="max-w-xl text-sm text-muted-foreground">
                  Your NERP offer is ready. Make the first KES 2,500 instalment to unlock the linked BLS-first learning path.
                </p>
              )}
              {user && eligibility.data?.eligible && enrollment.data?.offer && paymentConfirmed && !paymentComplete && (
                <p className="max-w-xl text-sm text-muted-foreground">
                  Your first NERP payment is confirmed. Continue to BLS cognitive learning now; the next KES 2,500 instalment remains available in your payment ledger.
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                Need clarification? Call <a href="tel:0706781260" className="font-medium text-primary underline">0706781260</a> or email <a href="mailto:paedsresus254@gmail.com" className="font-medium text-primary underline">paedsresus254@gmail.com</a>.
              </p>
            </div>
          </div>
        </section>

        {journey ? (
          <ProgramJourneyCard title={journey.programName} subtitle="Programme progress is an orientation aid, not a clinical competence score." percentComplete={journey.percentComplete} phases={journey.phases} nextAction={journey.nextAction} />
        ) : null}

        <div className="grid gap-5 md:grid-cols-3">
          <Card id="payment" tabIndex={-1} className="scroll-mt-24 outline-none focus-visible:ring-2 focus-visible:ring-brand-orange">
            <CardHeader>
              <CreditCard className="h-6 w-6 text-brand-orange" />
              <CardTitle className="text-lg">Lipa Mdogo Mdogo</CardTitle>
              <CardDescription>Simple monthly payments</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">
                KES 2,500
                <span className="text-base font-normal text-muted-foreground">
                  {" "}
                  / month
                </span>
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Pay by M-Pesa · KES 15,000 total
              </p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>What is included</CardTitle>
            <CardDescription>
              The offer links into the existing learning experience rather than
              creating duplicate course content.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm text-muted-foreground md:grid-cols-2">
            {[
              "BLS cognitive prerequisite checked before ACLS access",
              "Access to the AHA ACLS cognitive pathway after BLS completion",
              "Pay by M-Pesa: KES 2,500 to start, any amount after that",
              "Payment progress and remaining balance in one ledger",
              "Free Paeds Resus BLS Certificate on completion of its requirements",
              "Clear next steps for any practical or skills requirements",
            ].map(item => (
              <div key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{item}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <ShareWithColleague path="/programs/nerp-acls" campaign="nerp-share" message="Nurses: Paeds Resus has an emergency readiness pathway made specially for nurses (NERP), payable in instalments from KES 2,500." />
      </div>
      </div>
    </>
  );
}
