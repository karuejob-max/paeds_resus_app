import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { CodeReadyAddOns } from "@/components/CodeReadyAddOns";
import NotFound from "@/pages/NotFound";
import { usePageMeta } from "@/hooks/usePageMeta";
import { CODE_READY_LADDER, CODE_READY_PUBLIC_WORDING } from "@shared/code-ready-pricing";

const START = "/code-ready/home";

const WHAT_YOU_GET = [
  "Paeds Resus BLS and ACLS coursework, with the AHA ACLS prework",
  "Online team simulations with the colleagues you work with",
  "One hands-on day where you work",
  "Final exams, then your ResusPass: one record, valid 2 years, that anyone can check by QR code",
];

/**
 * The public Code Ready page: what you get, the four steps, the eCard prices, who runs the hands-on day.
 * Setting CODE_READY_PAGES_OPEN=false on the server hides it again.
 */
export default function CodeReadyLanding() {
  usePageMeta({
    title: "Code Ready: BLS and ACLS for your ward team | Paeds Resus",
    description: CODE_READY_PUBLIC_WORDING,
    path: "/code-ready",
  });
  const gate = trpc.codeReady.pagesOpen.useQuery(undefined, { retry: false });
  if (gate.isLoading) return <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>;
  // Shown unless the server says the pages are hidden, so the prerendered copy (built with no server) has the page.
  if (gate.data && !gate.data.open) return <NotFound />;
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <header className="space-y-3 py-4">
        <h1 className="text-3xl font-semibold">Code Ready</h1>
        <p className="text-lg">{CODE_READY_PUBLIC_WORDING}</p>
        <Button asChild size="lg"><a href={START}>Start with KES 1,000</a></Button>
      </header>

      <Card>
        <CardHeader><CardTitle className="text-base">What you get</CardTitle></CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-sm">{WHAT_YOU_GET.map((w) => <li key={w}>{w}</li>)}</ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Four steps, paid as you go</CardTitle></CardHeader>
        <CardContent>
          <ol className="space-y-2 text-sm">
            {CODE_READY_LADDER.map((s) => (
              <li key={s.stage} className="flex justify-between gap-3 rounded border p-2">
                <span>{s.stage}. {s.title}</span>
                <span className="whitespace-nowrap font-semibold tabular-nums">KES {s.paymentKes.toLocaleString("en-KE")}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted-foreground">Payment is by M-Pesa. Fees are not refundable.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Who runs the hands-on day</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>A Paeds Resus instructor, where you work. It is booked once at least 4 of your team have paid in full.</p>
          <p>The instructor checks your BLS and ACLS skills against a checklist and records a short video. Paeds Resus reviews a sample of days.</p>
        </CardContent>
      </Card>

      <CodeReadyAddOns />

      <p className="text-sm text-muted-foreground">Code Ready gives Paeds Resus certificates. An AHA eCard is a separate, optional add-on.</p>
      <Button asChild size="lg"><a href={START}>Start with KES 1,000</a></Button>
    </div>
  );
}
