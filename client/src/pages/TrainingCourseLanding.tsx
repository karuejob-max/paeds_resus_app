import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import Footer from "@/components/Footer";
import { JsonLdScript } from "@/components/JsonLdScript";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { getLoginUrl } from "@/const";
import { formatPrice } from "@/const/pricing";
import { useLivePrices } from "@/hooks/useLivePrices";
import { AhaCourseDurationLines } from "@/components/AhaCourseDurationLines";
import {
  TRAINING_LANDING_CONFIGS,
  getTrainingPrice,
  type TrainingLandingConfig,
} from "@/lib/training-landing-content";
import {
  buildBreadcrumbListJsonLd,
  buildCourseJsonLd,
  buildFaqPageJsonLd,
  buildJsonLdGraph,
  buildOrganizationJsonLd,
} from "@/lib/seo-schema";
import { ArrowRight } from "lucide-react";
import { AhaTrainingSiteTrust } from "@/components/AhaTrainingSiteTrust";
import { Alert, AlertDescription } from "@/components/ui/alert";

type Props = {
  slug: TrainingLandingConfig["slug"];
};

export default function TrainingCourseLanding({ slug }: Props) {
  const config = TRAINING_LANDING_CONFIGS[slug];
  const standardPrice = getTrainingPrice(slug);
  const { priceFor } = useLivePrices();
  const live = config.priceCourseId && standardPrice != null ? priceFor(config.priceCourseId, standardPrice) : null;
  const price = live ? live.price : standardPrice;

  useScrollToTop();
  usePageMeta({
    title: config.title,
    description: config.metaDescription,
    path: config.path,
  });

  const jsonLd = buildJsonLdGraph([
    buildOrganizationJsonLd(),
    buildCourseJsonLd({
      name: config.h1,
      description: config.metaDescription,
      path: config.path,
      courseCode: config.courseCode,
      duration: config.duration,
      priceKes: standardPrice,
    }),
    buildFaqPageJsonLd(config.faqs, config.path),
    buildBreadcrumbListJsonLd([
      { name: "Home", path: "/" },
      { name: "Training", path: "/training" },
      { name: config.courseCode, path: config.path },
    ]),
  ]);

  const enrollPath = getLoginUrl(`/enroll?courseId=${slug}`);
  const hasLocalSessionIntent = slug === "bls" || slug === "acls";
  const courseLabel = slug.toUpperCase();
  const whatsappMessage = encodeURIComponent(
    `I would like to ask about ${courseLabel} training in Kenya and the next practical session.`,
  );

  return (
    <>
      <JsonLdScript data={jsonLd} />
      <article className="min-h-screen bg-gradient-to-b from-background to-brand-surface/50">
        <header className="bg-gradient-to-r from-brand-teal to-[#143333] text-white py-12 px-4">
          <div className="max-w-3xl mx-auto">
            <p className="text-sm text-brand-orange font-medium mb-2">Paeds Resus Limited · AHA-aligned</p>
            <h1 className="text-3xl md:text-4xl font-bold mb-3">{config.h1}</h1>
            <p className="text-lg text-white/90">{config.subtitle}</p>
            <AhaCourseDurationLines programType={slug} variant="onDark" className="mt-3" />
            {price != null && price > 0 && (
              <p className="mt-4 text-white/80 text-sm">
                Individual enrollment from <strong className="text-white">{formatPrice(price)}</strong> — institutional
                cohort pricing available.
                {live?.offerLabel ? (
                  <span className="ml-2 inline-block rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-medium text-emerald-200">
                    {live.offerLabel} · was <span className="line-through">{formatPrice(live.standard)}</span>
                  </span>
                ) : null}
              </p>
            )}
            <div className="flex flex-wrap gap-3 mt-6">
              <a href={enrollPath}>
                <Button variant="cta" size="lg" className="gap-2">
                  Enroll / sign in
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </a>
              <Link href="/register">
                <Button variant="outline" size="lg" className="border-white/40 text-white hover:bg-white/10">
                  Create account
                </Button>
              </Link>
              <Link href="/training">
                <Button variant="ghost" size="lg" className="text-white hover:bg-white/10">
                  All courses
                </Button>
              </Link>
            </div>
          </div>
        </header>

        <div className="max-w-3xl mx-auto px-4 py-10 space-y-10">
          <Alert className="border-blue-200 bg-blue-50 dark:bg-blue-950/30">
            <AlertDescription className="text-sm text-blue-900 dark:text-blue-100">
              <strong>AHA certification track</strong> — separate from the Paeds Resus Fellowship micro-courses.
              ResusGPS supports bedside emergency steps; fellowship teaching depth lives in condition micro-courses.
            </AlertDescription>
          </Alert>

          {config.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-xl font-bold mb-3">{section.heading}</h2>
              {section.paragraphs.map((paragraph, i) => (
                <p key={i} className="text-muted-foreground leading-relaxed mb-3">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}

          {hasLocalSessionIntent && (
            <Card className="border-brand-teal/30 bg-brand-teal/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg">Request the next practical {courseLabel} session</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Complete the online enrollment pathway first, then contact Paeds Resus to confirm the next available
                  hands-on {courseLabel === "ACLS" ? "megacode" : "skills"} date and location for an individual learner or organised cohort in Kenya.
                </p>
                <div className="flex flex-wrap gap-3">
                  <a href={`https://wa.me/254706781260?text=${whatsappMessage}`}>
                    <Button variant="outline" className="border-brand-teal text-brand-teal hover:bg-brand-teal/10">
                      Ask about the next session
                    </Button>
                  </a>
                  <Link href="/for-institutions#quote">
                    <Button variant="ghost">Request an institutional cohort</Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          )}

          <section aria-labelledby="faq-heading">
            <h2 id="faq-heading" className="text-xl font-bold mb-4">
              Frequently asked questions
            </h2>
            <Accordion type="single" collapsible className="w-full">
              {config.faqs.map((faq, i) => (
                <AccordionItem key={faq.question} value={`faq-${i}`}>
                  <AccordionTrigger className="text-left">{faq.question}</AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">{faq.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>

          {config.slug === "bls" || config.slug === "acls" || config.slug === "pals" ? <AhaTrainingSiteTrust /> : null}

          <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Important disclaimer</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <p>
                Course content is AHA-aligned and delivered by Paeds Resus Limited. Certification requires
                cognitive completion and instructor practical sign-off where applicable. Always follow your
                facility protocol and local Ministry of Health guidance during real patient care.
              </p>
              <p>
                Paeds Resus supports clinical judgment — it does not replace licensing, senior oversight, or
                institutional policies.
              </p>
            </CardContent>
          </Card>

          <nav aria-label="Related pages" className="flex flex-wrap gap-2 pt-4 border-t">
            <Link href="/">
              <Button variant="ghost" size="sm">
                Platform home
              </Button>
            </Link>
            <Link href="/institutional">
              <Button variant="ghost" size="sm">
                Institutions
              </Button>
            </Link>
            <Link href="/aha-courses">
              <Button variant="ghost" size="sm">
                Life Support Courses Hub
              </Button>
            </Link>
            {slug === "bls" && (
              <>
                <Link href="/resources/bls-certification-cost-kenya">
                  <Button variant="ghost" size="sm">
                    BLS cost guide
                  </Button>
                </Link>
                <Link href="/training/acls">
                  <Button variant="ghost" size="sm">
                    ACLS pathway
                  </Button>
                </Link>
              </>
            )}
            {slug === "acls" && (
              <Link href="/training/bls">
                <Button variant="ghost" size="sm">
                  BLS foundation pathway
                </Button>
              </Link>
            )}
            <Link href="/verify">
              <Button variant="ghost" size="sm">
                Verify certificate
              </Button>
            </Link>
          </nav>
        </div>

        <Footer />
      </article>
    </>
  );
}
