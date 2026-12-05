import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import Footer from "@/components/Footer";
import ShareWithColleague from "@/components/ShareWithColleague";
import { JsonLdScript } from "@/components/JsonLdScript";
import PreparednessChain from "@/components/PreparednessChain";
import PublicFaqSection from "@/components/PublicFaqSection";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { HOSPITAL_PREPAREDNESS_FAQ, PREPAREDNESS_TAGLINE } from "@/const/preparedness";
import { buildBreadcrumbListJsonLd, buildFaqPageJsonLd, buildJsonLdGraph, buildOrganizationJsonLd } from "@/lib/seo-schema";

const CHECKS: { title: string; questions: string[] }[] = [
  { title: "People: is every responder trained and current?", questions: ["Who holds current BLS and ACLS, and when do they expire?", "Do nurses and interns, the backbone of your wards, have a clear pathway and evidence of progress?"] },
  { title: "Teams: do units practise together?", questions: ["Have unit teams run a simulated emergency in the last quarter?", "Is there a named team leader for every shift, and do they know they have been assigned?"] },
  { title: "Systems: does the response work on the worst night?", questions: ["Who activates the response, who leads, and where does the team assemble?", "Are equipment gaps, drills and corrective actions visible to leadership?"] },
  { title: "Habits: does the hospital learn from every event?", questions: ["Can staff report a near miss without fear of blame?", "Are learning and CPD activities recorded and verified rather than kept in paper registers?"] },
];

export default function HospitalPreparedness() {
  useScrollToTop();
  usePageMeta({
    title: "Hospital Preparedness in Kenya: People, Teams, Systems, Habits | Paeds Resus",
    description: "What hospital preparedness means and how Kenyan hospitals build it: prepared people, teams, systems and habits. NERP and IERP for nurses and interns; ILSP, IERS and ICPD for institutions.",
    path: "/hospital-preparedness",
  });
  const jsonLd = buildJsonLdGraph([
    buildOrganizationJsonLd(),
    buildBreadcrumbListJsonLd([{ name: "Home", path: "/" }, { name: "Hospital preparedness", path: "/hospital-preparedness" }]),
    buildFaqPageJsonLd(HOSPITAL_PREPAREDNESS_FAQ, "/hospital-preparedness"),
  ]);
  return (
    <>
      <JsonLdScript data={jsonLd} />
      <div className="min-h-screen bg-gradient-to-b from-background to-brand-surface/60">
        <section className="bg-gradient-to-br from-brand-teal via-[#143333] to-brand-teal text-white">
          <div className="mx-auto max-w-5xl px-4 py-14 md:py-20">
            <p className="mb-3 text-sm font-medium uppercase tracking-wide text-brand-orange">Hospital Preparedness · Kenya</p>
            <h1 className="max-w-3xl text-3xl font-bold leading-tight md:text-5xl">What is hospital preparedness?</h1>
            <p className="mt-4 max-w-3xl text-lg text-white/90">
              Hospital preparedness is how reliably a hospital responds when an emergency happens. It is not one course or one piece of equipment. It is people, teams, systems and habits that line up. {PREPAREDNESS_TAGLINE}
            </p>
          </div>
        </section>
        <div className="mx-auto max-w-5xl space-y-14 px-4 py-14">
          <section aria-labelledby="chain-h" className="space-y-5">
            <h2 id="chain-h" className="text-2xl font-bold md:text-3xl">The Preparedness Chain</h2>
            <p className="max-w-3xl text-muted-foreground">A chain is only as strong as its weakest link. Most hospitals are strong in one or two links and exposed in another. Finding that link is the first step.</p>
            <PreparednessChain />
          </section>
          <section aria-labelledby="check-h" className="space-y-5">
            <h2 id="check-h" className="text-2xl font-bold md:text-3xl">A quick self-check for hospital leaders</h2>
            <div className="grid gap-5 md:grid-cols-2">
              {CHECKS.map(c => (
                <div key={c.title} className="rounded-lg border bg-card p-5">
                  <h3 className="font-bold">{c.title}</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {c.questions.map(q => <li key={q}>{q}</li>)}
                  </ul>
                </div>
              ))}
            </div>
            <p className="max-w-3xl text-sm text-muted-foreground">If you cannot answer a question with confidence, that is where to start. Read the <Link href="/resources/hospital-emergency-readiness-checklist" className="underline underline-offset-4">hospital emergency-readiness checklist</Link> or talk to us.</p>
          </section>
          <section aria-labelledby="how-h" className="space-y-4">
            <h2 id="how-h" className="text-2xl font-bold md:text-3xl">How Paeds Resus helps</h2>
            <p className="max-w-3xl text-muted-foreground">Paeds Resus began in paediatric emergency care and is built for the whole hospital. We offer special pathways for the backbone of Kenya&apos;s health care, nurses (NERP) and interns (IERP), and system-building for institutions through ILSP, IERS with ResusGPS and Care Signal, and the ICPD Portal. ResusGPS supports bedside guidance and does not replace local protocols or senior clinical judgement.</p>
            <div className="flex flex-wrap gap-3">
              <Button asChild><Link href="/for-institutions">Book a 20-minute readiness conversation</Link></Button>
              <Button asChild variant="outline"><Link href="/programs/nerp-acls">Nurses: NERP</Link></Button>
              <Button asChild variant="outline"><Link href="/programs/ierp">Interns: IERP</Link></Button>
              <Button asChild variant="outline"><Link href="/resources">Read the guides</Link></Button>
            </div>
          </section>
          <PublicFaqSection items={HOSPITAL_PREPAREDNESS_FAQ} title="Hospital preparedness: common questions" />
        </div>
        <ShareWithColleague path="/hospital-preparedness" campaign="preparedness-share" message="A clear guide to hospital preparedness for Kenyan hospitals: people, teams, systems and habits." />
        <Footer />
      </div>
    </>
  );
}
