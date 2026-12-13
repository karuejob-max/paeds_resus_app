import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Building2, GraduationCap, Heart, Stethoscope } from "lucide-react";
import { formatPrice, getIndividualCoursePrice } from "@/const/pricing";
import { useLivePrices } from "@/hooks/useLivePrices";
import PreparednessChain from "@/components/PreparednessChain";
import PublicFaqSection from "@/components/PublicFaqSection";
import { HOSPITAL_PREPAREDNESS_FAQ, PREPAREDNESS_TAGLINE } from "@/const/preparedness";
import Footer from "@/components/Footer";
import { JsonLdScript } from "@/components/JsonLdScript";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { getLoginUrl } from "@/const";
import { DEFAULT_PAGE_DESCRIPTION } from "@/lib/site-meta";
import {
  buildFaqPageJsonLd,
  buildJsonLdGraph,
  buildOrganizationJsonLd,
  buildWebsiteJsonLd,
} from "@/lib/seo-schema";

const AHA_HOME_COURSES = [
  { id: "bls", name: "AHA BLS", note: "Basic Life Support for healthcare providers" },
  { id: "acls", name: "AHA ACLS", note: "Advanced Cardiovascular Life Support" },
  { id: "pals", name: "AHA PALS", note: "Paediatric Advanced Life Support" },
  { id: "nrp", name: "NRP", note: "Neonatal Resuscitation Program" },
] as const;

/** Self-pay AHA Direct courses, with today's price and any offer from the admin price list. */
function AhaDirectHomeSection() {
  const { priceFor } = useLivePrices();
  return (
    <section aria-labelledby="aha-direct-heading" id="aha-direct" className="space-y-4">
      <div className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">AHA Direct</p>
        <h2 id="aha-direct-heading" className="mt-2 text-2xl font-bold md:text-3xl">AHA BLS, ACLS and PALS courses in Kenya</h2>
        <p className="mt-2 text-muted-foreground">Enrol yourself, learn online, then attend a hands-on session for your sign-off. Pay by M-Pesa. Prices below are today&apos;s prices, including any offer running now.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {AHA_HOME_COURSES.map(course => {
          const base = getIndividualCoursePrice(course.id);
          const live = base != null ? priceFor(course.id, base) : null;
          return (
            <Card key={course.id} className="flex flex-col p-5">
              <GraduationCap className="h-6 w-6 text-primary" />
              <h3 className="mt-2 text-lg font-bold">{course.name}</h3>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{course.note}</p>
              {live && (
                <p className="mt-3 text-sm font-semibold tabular-nums">
                  {formatPrice(live.price)}
                  {live.offerLabel ? <span className="ml-2 font-normal text-emerald-700">{live.offerLabel} · was <span className="line-through">{formatPrice(live.standard)}</span></span> : null}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button asChild size="sm"><Link href={`/enroll?courseId=${course.id}`}>Enrol</Link></Button>
                <Button asChild size="sm" variant="outline"><Link href={`/training/${course.id}`}>Details</Link></Button>
              </div>
            </Card>
          );
        })}
      </div>
      <Link href="/aha-courses" className="text-sm font-semibold underline underline-offset-4">See all AHA Direct courses and offers</Link>
    </section>
  );
}

export default function PublicHome() {
  useScrollToTop();
  usePageMeta({
    title:
      "Paeds Resus — Hospital Preparedness & Life Support Training (Kenya)",
    description: DEFAULT_PAGE_DESCRIPTION,
    path: "/",
  });

  const jsonLd = buildJsonLdGraph([
    buildOrganizationJsonLd(),
    buildWebsiteJsonLd(),
    buildFaqPageJsonLd(HOSPITAL_PREPAREDNESS_FAQ, "/"),
  ]);

  return (
    <>
      <JsonLdScript data={jsonLd} />
      <div className="min-h-screen bg-gradient-to-b from-background to-brand-surface/60">
        <section className="relative overflow-hidden bg-gradient-to-br from-brand-teal via-[#143333] to-brand-teal text-white">
          <div className="mx-auto max-w-6xl px-4 py-16 md:py-24">
            <p className="mb-3 text-sm font-medium uppercase tracking-wide text-brand-orange">
              Hospital Preparedness · Kenya
            </p>
            <h1 className="mb-4 max-w-3xl text-3xl font-bold leading-tight md:text-5xl">
              {PREPAREDNESS_TAGLINE}
            </h1>
            <p className="mb-6 max-w-2xl text-lg leading-relaxed text-white/90 md:text-xl">
              Paeds Resus helps Kenyan hospitals get ready before the emergency.
              Special pathways for the backbone of health care, nurses and
              interns, and system-building for whole institutions. Born in
              paediatric emergency care, built for the whole hospital.
            </p>
            <div className="mb-8 space-y-4">
              <Button asChild size="lg" className="w-full bg-brand-orange text-white hover:bg-brand-orange/90 sm:w-auto">
                <Link href="/for-institutions">Get my hospital ready</Link>
              </Button>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-white/70">The Backbone Offer</p>
                <div className="flex flex-wrap gap-3">
                  <Button asChild size="lg" variant="outline" className="w-full border-white/40 bg-transparent text-white hover:bg-white/10 sm:w-auto">
                    <Link href="/programs/nerp-acls">Nurse Readiness</Link>
                  </Button>
                  <Button asChild size="lg" variant="outline" className="w-full border-white/40 bg-transparent text-white hover:bg-white/10 sm:w-auto">
                    <Link href="/programs/ierp">Intern Readiness</Link>
                  </Button>
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-white/70">Need an AHA credential fast?</p>
                <Button asChild size="lg" variant="outline" className="w-full border-white/40 bg-transparent text-white hover:bg-white/10 sm:w-auto">
                  <Link href="/aha-courses">AHA Direct: BLS, ACLS, PALS</Link>
                </Button>
              </div>
            </div>

            <section aria-label="Choose your path" className="mt-10">
              <p className="mb-4 text-sm font-semibold uppercase tracking-[0.16em] text-white/80">
                What brings you here today?
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Link href="/for-providers">
                  <Card className="h-full cursor-pointer border-white/20 bg-white/10 p-4 text-white transition hover:bg-white/20 sm:p-6">
                    <Stethoscope className="h-6 w-6 text-brand-orange" />
                    <p className="mt-3 font-semibold">My own readiness</p>
                    <p className="mt-1 text-sm text-white/80">
                      I want to be ready for the next code blue, shift, or
                      emergency I personally respond to.
                    </p>
                  </Card>
                </Link>
                <Link href="/aha-courses">
                  <Card className="h-full cursor-pointer border-white/20 bg-white/10 p-4 text-white transition hover:bg-white/20 sm:p-6">
                    <GraduationCap className="h-6 w-6 text-brand-orange" />
                    <p className="mt-3 font-semibold">AHA Direct courses</p>
                    <p className="mt-1 text-sm text-white/80">
                      I need AHA BLS, ACLS or PALS and want to enrol and pay myself.
                    </p>
                  </Card>
                </Link>
                <Link href="/for-institutions">
                  <Card className="h-full cursor-pointer border-white/20 bg-white/10 p-4 text-white transition hover:bg-white/20 sm:p-6">
                    <Building2 className="h-6 w-6 text-brand-orange" />
                    <p className="mt-3 font-semibold">
                      Our institution&apos;s readiness
                    </p>
                    <p className="mt-1 text-sm text-white/80">
                      I&apos;m responsible for how our hospital or facility
                      responds, hospital-wide.
                    </p>
                  </Card>
                </Link>
                <Link href="/for-parents">
                  <Card className="h-full cursor-pointer border-white/20 bg-white/10 p-4 text-white transition hover:bg-white/20 sm:p-6">
                    <Heart className="h-6 w-6 text-brand-orange" />
                    <p className="mt-3 font-semibold">
                      As family or a caregiver
                    </p>
                    <p className="mt-1 text-sm text-white/80">
                      I want to understand what good emergency care should look
                      like for someone I care about.
                    </p>
                  </Card>
                </Link>
              </div>
            </section>

            <div className="mt-5 flex flex-wrap items-center gap-4 text-sm text-white/80">
              <Link
                href="/register"
                className="underline underline-offset-4 hover:text-white"
              >
                Create free account
              </Link>
              <a
                href={getLoginUrl()}
                className="underline underline-offset-4 hover:text-white"
              >
                Sign in
              </a>
              <Link
                href="/training"
                className="underline underline-offset-4 hover:text-white"
              >
                Browse training
              </Link>
              <Link
                href="/training/bls"
                className="underline underline-offset-4 hover:text-white"
              >
                BLS training in Kenya
              </Link>
              <Link
                href="/training/acls"
                className="underline underline-offset-4 hover:text-white"
              >
                ACLS training in Kenya
              </Link>
            </div>
          </div>
        </section>
        <div className="mx-auto max-w-6xl space-y-14 px-4 py-14">
          <section aria-labelledby="chain-heading" className="space-y-5">
            <div className="max-w-3xl">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">The Preparedness Chain</p>
              <h2 id="chain-heading" className="mt-2 text-2xl font-bold md:text-3xl">A hospital is only as ready as its weakest link</h2>
              <p className="mt-2 text-muted-foreground">Most hospitals have people who care. A prepared hospital has people, teams, systems and habits that line up. We help you find the weakest link and strengthen it.</p>
            </div>
            <PreparednessChain />
          </section>

          <section aria-labelledby="backbone-heading" className="grid gap-6 md:grid-cols-2">
            <div className="md:col-span-2 max-w-3xl">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">The Backbone Offer</p>
              <h2 id="backbone-heading" className="mt-2 text-2xl font-bold md:text-3xl">Specially for the backbone of Kenya&apos;s health care</h2>
            </div>
            <Card className="flex flex-col p-6">
              <h3 className="text-xl font-bold">NERP for nurses</h3>
              <p className="mb-4 mt-2 text-muted-foreground">Start with KES 2,500 by M-Pesa, then pay the rest of the KES 15,000 in instalments, at your own pace. Includes AHA ACLS certification and Paeds Resus BLS certification. Bonus: bring 2 colleagues who enrol and pay their first instalment to unlock PALS, or 5 to unlock PALS and NRP. PALS and NRP carry Paeds Resus certificates, and open in order after ACLS. Start by uploading your nursing licence; an expired one is accepted.</p>
              <Button asChild className="mt-auto self-start"><Link href="/programs/nerp-acls">See the nurse pathway</Link></Button>
            </Card>
            <Card className="flex flex-col p-6">
              <h3 className="text-xl font-bold">IERP for interns</h3>
              <p className="mb-4 mt-2 text-muted-foreground">Start with KES 2,500 by M-Pesa, then pay the rest of the KES 15,000 in instalments, at your own pace. Coursework, role-based team simulations and practical progression during internship. Bonus: bring 2 colleagues who enrol and pay their first instalment to unlock PALS, or 5 to unlock PALS and NRP. PALS and NRP carry Paeds Resus certificates, and open in order after ACLS.</p>
              <Button asChild className="mt-auto self-start"><Link href="/programs/ierp">See the intern pathway</Link></Button>
            </Card>
          </section>

          <section aria-labelledby="systems-heading" className="space-y-5">
            <div className="max-w-3xl">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">For hospitals</p>
              <h2 id="systems-heading" className="mt-2 text-2xl font-bold md:text-3xl">Build the system, not just the course</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <Card className="p-5"><h3 className="font-bold">ILSP</h3><p className="mt-2 text-sm text-muted-foreground">Institutional Life Support Program: cohort training with practical assessment and completion evidence. KES 7,000 per provider.</p></Card>
              <Card className="p-5"><h3 className="font-bold">IERS</h3><p className="mt-2 text-sm text-muted-foreground">Institutional Emergency Readiness System: roles, activation, drills and corrective actions, with ResusGPS bedside guidance and safe reporting through Care Signal (under 18) and Code Signal (adults).</p></Card>
              <Card className="p-5"><h3 className="font-bold">ICPD Portal</h3><p className="mt-2 text-sm text-muted-foreground">Institutional Continuous Professional Development: verified CPD activity, attendance, presenters and certificates in one place.</p></Card>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <Link href="/for-institutions" className="font-semibold underline underline-offset-4">Book a 20-minute readiness conversation</Link>
              <Link href="/hospital-preparedness" className="underline underline-offset-4">What is hospital preparedness?</Link>
              <Link href="/fellowship" className="underline underline-offset-4">Start free with a Fellowship micro-course</Link>
            </div>
          </section>

          <AhaDirectHomeSection />

          <section aria-labelledby="trust-heading" className="space-y-4">
            <h2 id="trust-heading" className="text-2xl font-bold md:text-3xl">Built to be trusted</h2>
            <ul className="grid gap-3 text-sm md:grid-cols-3">
              <li className="rounded-lg border bg-card p-4"><p className="font-semibold">AHA-aligned Training Site</p><p className="mt-1 text-muted-foreground">Life-support pathways with practical assessment, delivered in Kenya.</p></li>
              <li className="rounded-lg border bg-card p-4"><p className="font-semibold">Certificates you can verify</p><p className="mt-1 text-muted-foreground">Employers can check any certificate on our <Link href="/verify" className="underline underline-offset-4">verification page</Link>.</p></li>
              <li className="rounded-lg border bg-card p-4"><p className="font-semibold">Honest by design</p><p className="mt-1 text-muted-foreground">ResusGPS supports bedside guidance and never replaces local protocols or senior judgement. Care Signal and Code Signal are for learning, not blame.</p></li>
            </ul>
          </section>

          <section aria-labelledby="guides-heading" className="space-y-4">
            <h2 id="guides-heading" className="text-2xl font-bold md:text-3xl">Guides for Kenyan hospitals and health workers</h2>
            <ul className="grid gap-3 text-sm md:grid-cols-3">
              <li><Link href="/resources/hospital-preparedness-kenya" className="block rounded-lg border bg-card p-4 hover:shadow-md"><span className="font-semibold">Hospital preparedness: a guide for leaders</span></Link></li>
              <li><Link href="/resources/nurses-emergency-readiness-kenya" className="block rounded-lg border bg-card p-4 hover:shadow-md"><span className="font-semibold">Emergency readiness for nurses in Kenya</span></Link></li>
              <li><Link href="/resources/icpd-cpd-tracking-hospitals-kenya" className="block rounded-lg border bg-card p-4 hover:shadow-md"><span className="font-semibold">Run CPD without paper registers</span></Link></li>
            </ul>
            <Link href="/resources" className="text-sm font-semibold underline underline-offset-4">All guides</Link>
          </section>

          <PublicFaqSection items={HOSPITAL_PREPAREDNESS_FAQ} title="Hospital preparedness: common questions" />

          <section aria-labelledby="talk-heading" className="rounded-xl bg-brand-teal p-6 text-white md:p-8">
            <h2 id="talk-heading" className="text-2xl font-bold">Talk to us</h2>
            <p className="mt-2 max-w-2xl text-white/85">Tell us where your hospital wants to be ready. We will reply with a clear next step.</p>
            <div className="mt-4 flex flex-wrap gap-3 text-sm">
              <a href="tel:+254706781260" className="rounded-md border border-white/40 px-4 py-2 hover:bg-white/10">Call 0706 781 260</a>
              <a href="tel:+254710606854" className="rounded-md border border-white/40 px-4 py-2 hover:bg-white/10">Call 0710 606 854</a>
              <a href="mailto:paedsresus254@gmail.com" className="rounded-md border border-white/40 px-4 py-2 hover:bg-white/10">paedsresus254@gmail.com</a>
              <Link href="/for-institutions" className="rounded-md bg-brand-orange px-4 py-2 font-semibold text-white hover:bg-brand-orange/90">Book a readiness conversation</Link>
            </div>
          </section>
        </div>
        <Footer />
      </div>
    </>
  );
}
