import { useEffect } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { useWorkspaceAccess } from "@/hooks/useWorkspaceAccess";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IerpInternProfileCard } from "@/components/IerpInternProfileCard";
import { IerpProgramCard } from "./LearnerDashboard";

export default function IerpEnrollment() {
  const { user, loading } = useAuth({
    redirectOnUnauthenticated: true,
    redirectPath: "/login?next=%2Fprograms%2Fierp%2Fenroll",
  });

  if (loading || !user) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-700" />
      </div>
    );
  }

  const { effectiveWorkspace } = useWorkspaceAccess();

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    let attempts = 0;
    let timer: number | undefined;
    const focusTarget = () => {
      const target = document.getElementById(hash);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.focus({ preventScroll: true });
        return;
      }
      if (attempts++ < 12) timer = window.setTimeout(focusTarget, 100);
    };
    timer = window.setTimeout(focusTarget, 0);
    return () => { if (timer) window.clearTimeout(timer); };
  }, [user]);

  if (effectiveWorkspace === "institution") {
    return (
      <div className="min-h-screen bg-muted/20 px-4 py-8 md:px-8">
        <div className="mx-auto max-w-2xl space-y-6">
          <Button asChild variant="ghost" className="-ml-3">
            <Link href="/programs/ierp">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to IERP pathway
            </Link>
          </Button>
          <Card>
            <CardHeader>
              <CardTitle>Use an individual provider account for IERP</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <p>
                IERP intern registration belongs to an individual learner
                profile. This institutional account cannot be registered as an
                intern or hold an IERP programme record.
              </p>
              <Button asChild>
                <Link href="/programs/ierp">Return to the IERP offer</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/20 px-4 py-8 md:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <Button asChild variant="ghost" className="-ml-3">
          <Link href="/programs/ierp">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to IERP pathway
          </Link>
        </Button>
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-700">
            Secure enrollment
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            Intern Emergency Readiness Program
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Three steps: register your intern profile, pay from KES 2,500 (M-Pesa, Lipa Mdogo Mdogo), then learn.
          </p>
        </div>
        <ol className="grid gap-2 text-sm sm:grid-cols-3" aria-label="How it works">
          {["Upload your MoH posting letter and enter its reference number and start date", "Pay your first instalment from KES 2,500 by M-Pesa", "Start with the BLS refresh; ACLS opens after BLS"].map((t, i) => (
            <li key={t} className="flex items-start gap-2 rounded-xl border bg-background p-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-700 text-xs font-bold text-white">{i + 1}</span><span>{t}</span></li>
          ))}
        </ol>
        <details className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950">
          <summary className="cursor-pointer font-semibold">Payment timing and other details</summary>
          <div className="mt-2 space-y-2">
            <p>Your IERP pathway runs through your internship year, as stated on your offer letter (one year from when your internship started). If you enrol between August and November you do not pay before 1 December EAT; from 1 December, pay your first instalment to continue. The full KES 15,000 is needed before Phase 3.</p>
            <p>The BLS refresh standardizes every learner to the current AHA guidance before ACLS, even if you hold a recent external certificate.</p>
            <p>IERP uses the intern profile and posting letter. An RN/NCK licence belongs to NERP and does not replace it; use the NERP page for nursing readiness.</p>
            <p>If evidence is rejected or revoked, access pauses and the reviewer's reason is shown before you can continue.</p>
          </div>
        </details>
        <IerpInternProfileCard />
        <IerpProgramCard enrollmentPage />
      </div>
    </div>
  );
}
