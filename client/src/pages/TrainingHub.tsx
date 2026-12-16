import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Footer from "@/components/Footer";
import { CodeReadyAddOns } from "@/components/CodeReadyAddOns";
import { JsonLdScript } from "@/components/JsonLdScript";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { getLoginUrl } from "@/const";
import { TRAINING_LANDING_CONFIGS, getTrainingPrice } from "@/lib/training-landing-content";
import { formatPrice } from "@/const/pricing";
import { useLivePrices } from "@/hooks/useLivePrices";
import { AhaCourseDurationLines } from "@/components/AhaCourseDurationLines";
import { buildJsonLdGraph, buildOrganizationJsonLd } from "@/lib/seo-schema";
import { ArrowRight, GraduationCap } from "lucide-react";

const MICRO_COURSE_NOTE =
  "Condition-focused micro-courses (e.g. Septic Shock, Seriously Ill Child) complement AHA certification and support the Paeds Resus Fellowship Pillar A — browse the full catalog after signing in.";

export default function TrainingHub() {
  const { priceFor } = useLivePrices();
  useScrollToTop();
  usePageMeta({
    title: "Emergency Care and AHA-Aligned Training Kenya | Paeds Resus",
    description:
      "Browse BLS, ACLS, PALS, NRP, Heartsaver, and paediatric Fellowship micro-courses from Paeds Resus Limited — AHA-aligned emergency training for healthcare providers in Kenya and East Africa.",
    path: "/training",
  });

  return (
    <>
      <JsonLdScript data={buildJsonLdGraph([buildOrganizationJsonLd()])} />
      <div className="min-h-screen bg-gradient-to-b from-background to-brand-surface/50">
        <header className="max-w-4xl mx-auto px-4 py-12 md:py-16">
          <div className="flex items-center gap-3 mb-4">
            <GraduationCap className="h-8 w-8 text-brand-teal" />
            <p className="text-sm font-medium text-brand-teal">Paeds Resus Limited</p>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold mb-4">
            Emergency care training for healthcare providers
          </h1>
          <p className="text-lg text-muted-foreground leading-relaxed">
            Healthcare providers across Kenya and the East African Community use Paeds Resus for AHA-aligned
            BLS, ACLS, PALS, and Heartsaver — plus fellowship micro-courses aligned with bedside practice.
            Each course has a dedicated page so teams can find the right enrollment path from search engines
            and referrals.
          </p>
        </header>

        <div className="max-w-4xl mx-auto px-4 pb-12 space-y-8">
          <CodeReadyAddOns />
          <div className="grid sm:grid-cols-2 gap-4">
            {Object.values(TRAINING_LANDING_CONFIGS).map((course) => {
              const basePrice = getTrainingPrice(course.slug);
              const live = course.priceCourseId && basePrice != null && basePrice > 0 ? priceFor(course.priceCourseId, basePrice) : null;
              return (
                <Card key={course.slug} className="hover:shadow-md transition-shadow">
                  <CardHeader>
                    <CardTitle className="text-lg">
                      {course.slug === "bls"
                        ? "BLS training in Kenya"
                        : course.slug === "acls"
                          ? "ACLS training in Kenya"
                          : course.courseCode}
                    </CardTitle>
                    <CardDescription>
                      {course.slug === "bls"
                        ? "AHA-aligned Basic Life Support training for healthcare providers, with online learning and practical sign-off."
                        : course.slug === "acls"
                          ? "AHA-aligned Advanced Cardiovascular Life Support training for clinicians, with online learning and practical megacode sign-off."
                          : `${course.subtitle.slice(0, 100)}…`}
                      <AhaCourseDurationLines programType={course.slug} className="mt-2" />
                      {live && (
                        <span className="block mt-2 font-medium text-foreground">
                          {formatPrice(live.price)}
                          {live.offerLabel && (
                            <span className="ml-2 font-normal text-emerald-700">
                              {live.offerLabel} · was <span className="line-through">{formatPrice(live.standard)}</span>
                            </span>
                          )}
                        </span>
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Link href={course.path}>
                      <Button variant="outline" className="w-full gap-2">
                        {course.slug === "bls"
                          ? "View BLS training details"
                          : course.slug === "acls"
                            ? "View ACLS training details"
                            : `View ${course.courseCode} details`}
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card className="border-teal-200 bg-teal-50/40">
            <CardHeader>
              <CardTitle className="text-lg text-teal-950">IERP — Intern Emergency Readiness Program</CardTitle>
              <CardDescription>Self-service, staged emergency readiness for interns. No registered facility or institutional coordinator is required to begin.</CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/programs/ierp">
                <Button variant="outline" className="w-full gap-2 border-teal-300 text-teal-900 hover:bg-teal-100">
                  Explore IERP
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="border-blue-200 bg-blue-50/40">
            <CardHeader>
              <CardTitle className="text-lg text-blue-950">Institutional Life Support Training Program</CardTitle>
              <CardDescription>
                Paeds Resus BLS and ACLS certification · KES 7,000 per provider
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-blue-950/80">
                Complete the structured online modules and knowledge checks, then attend an approved practical assessment. The KES 7,000 fee covers Paeds Resus BLS and ACLS certification. One optional KES 18,000 top-up requests both AHA BLS and AHA ACLS certification; the combined total is KES 25,000 per provider. Submit the request and payment within 90 days after programme certification. AHA certificate issuance remains subject to the applicable AHA review.
              </p>
              <Link href="/training/institutional-life-support">
                <Button variant="outline" size="sm" className="border-blue-300 text-blue-900 hover:bg-blue-100">
                  Open Institutional Life Support
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Heartsaver CPR AED</CardTitle>
              <CardDescription>
                For lay rescuers and non-clinical staff
                <AhaCourseDurationLines programType="heartsaver" className="mt-2" />
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Heartsaver covers adult, child, and infant CPR plus AED use. Available through the Life Support Courses
                Hub after sign-in — ideal for hospital support staff, schools, and community responders.
              </p>
              <Link href="/aha-courses">
                <Button variant="outline" size="sm">
                  Life Support Courses Hub
                </Button>
              </Link>
            </CardContent>
          </Card>

          <section>
            <h2 className="text-xl font-bold mb-3">Micro-courses & fellowship learning</h2>
            <p className="text-muted-foreground leading-relaxed mb-4">{MICRO_COURSE_NOTE}</p>
            <div className="flex flex-wrap gap-2">
              <Link href="/micro-courses">
                <Button variant="outline">Browse micro-courses</Button>
              </Link>
              <Link href="/for-providers">
                <Button variant="outline">Fellowship overview</Button>
              </Link>
            </div>
          </section>

          <section className="rounded-xl border bg-muted/30 p-6">
            <h2 className="text-lg font-bold mb-2">How enrollment works</h2>
            <ol className="list-decimal list-inside text-sm text-muted-foreground space-y-2">
              <li>Create a free provider account or sign in.</li>
              <li>Choose your course and complete payment where required.</li>
              <li>Finish cognitive modules online and receive a gatepass certificate.</li>
              <li>Attend a hands-on session for practical sign-off and full certification.</li>
              <li>Institutional Life Support follows the same learning-to-practical pattern, but issues a Paeds Resus competency certificate rather than an AHA certificate.</li>
            </ol>
            <div className="flex flex-wrap gap-2 mt-4">
              <a href={getLoginUrl("/enroll")}>
                <Button variant="cta">Enroll now</Button>
              </a>
              <Link href="/register">
                <Button variant="outline">Register</Button>
              </Link>
            </div>
          </section>
        </div>

        <Footer />
      </div>
    </>
  );
}
