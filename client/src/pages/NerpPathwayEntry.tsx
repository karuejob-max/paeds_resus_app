import { CodeReadySwitchCard } from "@/components/CodeReadySwitchCard";
import { useEffect } from "react";
import { Link } from "wouter";
import { ArrowRight, CheckCircle2, Loader2, LockKeyhole } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { AclsElearningProofCard } from "@/components/AclsElearningProofCard";
import { ProgramJourneyCard } from "@/components/ProgramJourneyCard";
import { useAuth } from "@/_core/hooks/useAuth";

export default function NerpPathwayEntry() {
  const { user, loading: authLoading } = useAuth({
    redirectOnUnauthenticated: true,
    redirectPath: "/login?redirect=%2Fprograms%2Fnerp-acls%2Fstart",
  });
  const pathway = trpc.nerp.getPathwayEntry.useQuery(undefined, {
    enabled: Boolean(user),
    retry: false,
  });
  const eligibility = trpc.nerp.getEligibility.useQuery(undefined, { enabled: Boolean(user), retry: false });
  const { data: journey, isError: journeyError } = trpc.nerp.getJourneyStatus.useQuery(undefined, {
    enabled: Boolean(user),
    retry: false,
  });

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const targetId = hash === "phase-2" || hash === "phase-3" ? `program-phase-phase_${hash.slice(-1)}` : hash;
    let attempts = 0;
    let timer: number | undefined;
    const focusTarget = () => {
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.focus({ preventScroll: true });
        return;
      }
      if (attempts++ < 12) timer = window.setTimeout(focusTarget, 100);
    };
    timer = window.setTimeout(focusTarget, 0);
    return () => { if (timer) window.clearTimeout(timer); };
  }, [pathway.data, journey]);

  if (authLoading || pathway.isLoading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-brand-orange" />
      </div>
    );
  }

  if (pathway.isError || !pathway.data) {
    const errorMessage = pathway.error?.message ?? "";
    const lowerMessage = errorMessage.toLowerCase();
    const credentialReviewRequired = /rejected|revoked|expired|submit complete|licence evidence/.test(lowerMessage);
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-16">
        <CodeReadySwitchCard />
        <Card className="border-amber-200">
          <CardHeader>
            <CardTitle>{credentialReviewRequired ? "Review your NCK licence submission" : "Complete your NERP setup"}</CardTitle>
            <CardDescription>
              {credentialReviewRequired
                ? "Update the Professional Credentials record using the reason below, then resubmit it for review."
                : "We could not open your NERP learning path yet."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert>
              <AlertDescription>
                {pathway.error?.message ??
                  "Please update your professional profile or contact Paeds Resus support, then try again."}
              </AlertDescription>
            </Alert>
            {credentialReviewRequired ? (
              <p className="text-sm leading-6 text-muted-foreground">
                NERP access is paused for this account until the credential issue is corrected. Pending review does not pause access; rejection, revocation, expiry, or incomplete evidence does.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="cta">
                <Link href="/provider-profile?returnTo=%2Fprograms%2Fnerp-acls#licence">{credentialReviewRequired ? "Review Professional Credentials" : "Add your nursing licence"}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/programs/nerp-acls">Back to the NERP offer</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { offer, paymentState, bls, acls } = pathway.data;
  const paymentComplete = paymentState.status === "completed";
  const paymentConfirmed = paymentComplete || paymentState.amountPaidKes > 0;
  const blsComplete = bls.cognitiveModulesComplete;
  const nextLearningHref = journey?.nextAction?.destination ?? null;
  const nextLearningLabel = journey?.nextAction?.label ?? null;
  const visibleNextStepLabel = !paymentConfirmed
    ? "Make your first NERP payment"
    : nextLearningLabel;
  const nextStepHeading = visibleNextStepLabel
    ? `Your next step: ${visibleNextStepLabel}`
    : "Your NERP next step is being confirmed";

  return (
    <div className="min-h-screen bg-muted/20 px-4 py-10 md:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <CodeReadySwitchCard />
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-orange">
            NERP learning pathway
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">
            {nextStepHeading}
          </h1>
          <p className="mt-3 max-w-3xl leading-7 text-muted-foreground">
            Paeds Resus checks your linked learning records and sends you to the
            correct next step. The same completed BLS or ACLS coursework can be
            reused across eligible learning pathways.
          </p>
        </div>

        <Alert className="border-blue-200 bg-blue-50 dark:bg-blue-950/30">
          <LockKeyhole className="h-4 w-4 text-blue-700" />
          <AlertDescription className="text-blue-950 dark:text-blue-100">
            You can pay and start learning while your licence is being reviewed. If it
            is later rejected or found incomplete, access pauses and the reason is shown in Professional Credentials.
          </AlertDescription>
        </Alert>

        {eligibility.data?.state === "expired" ? (
          <Alert className="border-amber-200 bg-amber-50">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-amber-950">
              <span>Your nursing licence has expired. You can keep going; please renew it and upload the new one.</span>
              <Button asChild size="sm" variant="outline"><Link href="/provider-profile?returnTo=%2Fprograms%2Fnerp-acls#licence">Renew licence</Link></Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {journey ? (
          <ProgramJourneyCard
            title={journey.programName}
            subtitle="Programme progress is an orientation aid, not a clinical competence score."
            percentComplete={journey.percentComplete}
            phases={journey.phases}
            nextAction={journey.nextAction}
          />
        ) : null}

        {acls.cognitiveModulesComplete ? <AclsElearningProofCard compact /> : null}

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>One linked pathway</CardTitle>
                  <CardDescription>
                    BLS cognitive refresh → ACLS cognitive learning → AHA Video Prework and Passed Precourse Self-Assessment → Phase 2 booking.
                  </CardDescription>
              </div>
              <Badge variant={paymentConfirmed ? "default" : "outline"}>
                {paymentComplete
                  ? "Payment complete"
                  : paymentConfirmed
                    ? "First payment confirmed"
                    : "First payment required"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border p-4">
                <div className="flex items-center gap-2">
                  {blsComplete ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  ) : null}
                  <p className="font-semibold">1. Paeds Resus BLS cognitive</p>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {blsComplete
                    ? "Cognitive prerequisite complete."
                    : "Complete this first if it is not already complete."}
                </p>
              </div>
              <div className="rounded-lg border p-4">
                <div className="flex items-center gap-2">
                  {acls.cognitiveModulesComplete ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  ) : null}
                  <p className="font-semibold">2. AHA ACLS cognitive</p>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {acls.cognitiveModulesComplete
                    ? "Cognitive learning complete."
                    : "Available after the BLS cognitive prerequisite."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {!paymentConfirmed ? (
                <Button asChild variant="cta">
                  <Link href="/programs/nerp-acls/enroll">
                    Make your first NERP payment
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              ) : nextLearningHref && nextLearningLabel ? (
                <Button asChild variant="cta">
                  <Link href={nextLearningHref}>
                    {nextLearningLabel}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                  {journeyError ? "We could not confirm your next NERP step. Refresh before opening coursework." : "Your NERP next step is being confirmed."}
                </div>
              )}
              <Button asChild variant="outline">
                <Link href="/programs/nerp-acls/enroll">
                  View linked payment and course records
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/aha-courses">Open Life Support Hub</Link>
              </Button>
            </div>

            {!paymentConfirmed ? (
              <p className="text-sm text-muted-foreground">
                Make the first KES 2,500 instalment to unlock BLS cognitive learning.
                Later instalments remain visible in your payment ledger.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Current pathway offer: {offer.offerKey}. Your confirmed first payment
                unlocks the linked BLS record; ACLS follows after BLS cognitive completion.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
