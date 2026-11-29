import { Link } from "wouter";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Footer from "@/components/Footer";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { ILSP_TRIAL_LINE } from "@/const/marketingCopy";
import {
  PAEDS_RESUS_ILS_AHA_ADD_ON_PRICE_KES,
  PAEDS_RESUS_ILS_AUTOMATIC_DISCOUNT_PERCENT,
  PAEDS_RESUS_ILS_BASE_PRICE_KES,
  PAEDS_RESUS_ILS_INSTITUTIONAL_PRICE_KES,
} from "@shared/institutional-life-support";

const kes = (n: number) => `KES ${n.toLocaleString()}`;

const STEPS = [
  { title: "Create your institution account", body: "Free. Register your facility and the person who will manage the programme. You need an account to receive a quotation, but nobody else has to register yet." },
  { title: "Add the providers who will train", body: "Add the providers who should train to your institution's staff list. The quotation is the number of providers times the per-provider price." },
  { title: "Accept the quotation and pay", body: "The institution pays once for the cohort. Access is confirmed when the payment is confirmed." },
  { title: "Providers join and learn", body: "Each provider uses their own Paeds Resus account, linked to your institution through your staff list. They start with Basic Life Support, then continue to Advanced Life Support on their own learning page." },
  { title: "Hands-on skills are signed off", body: "An approved instructor signs off each provider's practical skills. The competency certificate is issued after both the online learning and the practical sign-off." },
  { title: "You see progress and cover", body: "The institution sees who has started, finished and been signed off, and what is still outstanding, in one place." },
];

export default function IlspPublic() {
  useScrollToTop();
  usePageMeta({
    title: "Institutional Life Support Program (ILSP) for Hospitals in Kenya | Paeds Resus",
    description: "How the Institutional Life Support Program works: one life-support standard for every provider, paid once by the institution, with 6 months of IERS and ICPD included.",
    path: "/ilsp",
  });
  return (
    <>
      <div className="min-h-screen bg-background">
        <section className="bg-[#082f2f] text-white">
          <div className="mx-auto max-w-5xl px-4 py-14 md:py-20">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-200">Institutional Life Support Program</p>
            <h1 className="mt-4 text-4xl font-bold leading-tight md:text-5xl">One life-support standard for every provider in your facility.</h1>
            <p className="mt-4 max-w-3xl text-lg text-white/85">The institution pays once for a cohort of providers. Each provider completes the same Basic and Advanced Life Support pathway, with a hands-on skills sign-off, and you can see exactly who is ready.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="bg-orange-500 text-white hover:bg-orange-600"><Link href="/institutional#quote">Get a quotation <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
              <Button asChild size="lg" variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10"><Link href="/for-institutions">All institutional products</Link></Button>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-5xl space-y-12 px-4 py-12">
          <section aria-labelledby="how">
            <h2 id="how" className="text-2xl font-bold">How it works</h2>
            <ol className="mt-5 grid gap-3 md:grid-cols-2">
              {STEPS.map((step, i) => (
                <li key={step.title} className="rounded-lg border p-4">
                  <p className="text-sm font-semibold text-primary">Step {i + 1}</p>
                  <p className="mt-1 font-medium">{step.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="cost" className="grid gap-4 md:grid-cols-3">
            <h2 id="cost" className="sr-only">What it costs</h2>
            <Card><CardHeader><CardTitle className="text-base">Per provider</CardTitle></CardHeader><CardContent className="text-sm"><p className="text-3xl font-bold tabular-nums">{kes(PAEDS_RESUS_ILS_INSTITUTIONAL_PRICE_KES)}</p><p className="mt-1 text-muted-foreground">List price {kes(PAEDS_RESUS_ILS_BASE_PRICE_KES)}, less {PAEDS_RESUS_ILS_AUTOMATIC_DISCOUNT_PERCENT}% for institution-paid cohorts.</p></CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">Included for 6 months</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">{ILSP_TRIAL_LINE}</CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">Optional AHA credential</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">After a provider is certified, the institution can add AHA BLS and ACLS credentials for {kes(PAEDS_RESUS_ILS_AHA_ADD_ON_PRICE_KES)} per provider.</CardContent></Card>
          </section>

          <section aria-labelledby="who" className="grid gap-6 md:grid-cols-2">
            <div>
              <h2 id="who" className="text-2xl font-bold">What your providers get</h2>
              <ul className="mt-4 space-y-2 text-sm">
                {["The same BLS-to-ACLS learning pathway used across Paeds Resus, on their phone", "A practical skills sign-off by an approved instructor", "A Paeds Resus competency certificate", "Their own Paeds Resus account and certificate records"].map(t => <li key={t} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{t}</li>)}
              </ul>
            </div>
            <div>
              <h2 className="text-2xl font-bold">What your institution gets</h2>
              <ul className="mt-4 space-y-2 text-sm">
                {["A live view of who has started, finished and been signed off", "A path into emergency readiness: IERS and ICPD included for 6 months", "A record of life-support cover that can feed the duty rota", "One payment, one quotation, no per-provider card payments"].map(t => <li key={t} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{t}</li>)}
              </ul>
            </div>
          </section>

          <section className="rounded-lg border bg-muted/40 p-5 text-sm">
            <p className="font-medium">Good to know before you decide</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              <li>ILSP is a programme, not an AHA course. The optional AHA credential is a separate add-on.</li>
              <li>After the 6 months, IERS and ICPD are paid products. You can stop at any time and keep the certificates already earned.</li>
              <li>Questions? Message us on WhatsApp from any page, or write to support@paedsresus.com.</li>
            </ul>
          </section>

          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg"><Link href="/institutional#quote">Get a quotation <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/login">Institution sign in</Link></Button>
          </div>
        </div>
      </div>
      <Footer />
    </>
  );
}
