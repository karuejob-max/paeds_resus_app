import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CodeReadyHowItWorks } from "@/components/CodeReadyHowItWorks";
import { trpc } from "@/lib/trpc";
import { CodeReadyAddOns } from "@/components/CodeReadyAddOns";
import NotFound from "@/pages/NotFound";
import { usePageMeta } from "@/hooks/usePageMeta";
import { CODE_READY_PUBLIC_WORDING } from "@shared/code-ready-pricing";

const START = "/code-ready/home";

/**
 * The public Code Ready page: what it is and how it works, in one screen.
 * Setting CODE_READY_PAGES_OPEN=false on the server hides it again.
 */
export default function CodeReadyLanding() {
  usePageMeta({
    title: "Code Ready: BLS and ACLS for your ward team | Paeds Resus",
    description: CODE_READY_PUBLIC_WORDING,
    path: "/code-ready",
  });
  const gate = trpc.codeReady.pagesOpen.useQuery(undefined, { retry: false });
  const ref = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("ref") ?? "";
  const inviter = trpc.codeReady.inviter.useQuery({ ref }, { enabled: /^[0-9a-zA-Z]{3,12}$/.test(ref), retry: false });
  if (gate.isLoading) return <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>;
  // Shown unless the server says the pages are hidden, so the prerendered copy (built with no server) has the page.
  if (gate.data && !gate.data.open) return <NotFound />;
  return (
    <div className="mx-auto max-w-xl space-y-6 p-4">
      <header className="space-y-3 pt-4">
        <h1 className="text-3xl font-semibold">Code Ready</h1>
        {inviter.data ? <p className="rounded-md border bg-muted p-3 text-sm" role="status">{inviter.data.firstName} invited you to join {inviter.data.firstName}'s team.{inviter.data.teamSize > 1 ? ` ${inviter.data.teamSize - 1} ${inviter.data.teamSize - 1 === 1 ? "colleague is" : "colleagues are"} already in it.` : ""}</p> : null}
        <p className="text-lg">Build the readiness to respond when your ward calls a code.</p>
        <p className="text-sm text-muted-foreground">Code Ready is the recommended BLS + ACLS journey. Start with KES 1,000 and pay as you progress.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button asChild size="lg"><a href={ref && inviter.data ? `${START}?ref=${encodeURIComponent(ref)}` : START}>Start Code Ready</a></Button>
          <Button asChild size="lg" variant="outline"><a href={START}>BLS only — KES 7,500</a></Button>
        </div>
      </header>

      <section aria-labelledby="how-heading" className="space-y-2">
        <h2 id="how-heading" className="text-xl font-semibold">How it works</h2>
        <CodeReadyHowItWorks />
      </section>

      <p className="text-sm">You finish with a ResusPass: your record of the Paeds Resus courses you completed, valid 2 years, that anyone can check by QR code. BLS-only learners follow three KES 2,500 stages and can upgrade to Code Ready without losing progress.</p>

      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Want an AHA eCard too? (optional)</summary>
        <div className="mt-3"><CodeReadyAddOns /></div>
      </details>
    </div>
  );
}
