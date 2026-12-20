import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import Footer from "@/components/Footer";
import { JsonLdScript } from "@/components/JsonLdScript";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { getLoginUrl } from "@/const";
import { buildJsonLdGraph, buildOrganizationJsonLd } from "@/lib/seo-schema";
import { BookOpen, ArrowRight } from "lucide-react";
import { AHA_COURSE_ORDER } from "@/const/aha-course-metadata";
import { AhaTrainingSiteTrust } from "@/components/AhaTrainingSiteTrust";
import { AhaHubCourseCard } from "@/components/AhaHubCourseCard";
import { AssessmentPolicyBanner } from "@/components/AssessmentPolicyBanner";
import type { AhaProgramType } from "@/lib/providerCourseRoutes";

function trainingDetailsPath(programType: AhaProgramType): string {
  return programType === "heartsaver" ? "/training/bls" : `/training/${programType}`;
}

/** BLS and ACLS cards are bundles inside Code Ready now; these courses stay as they were. */
const STANDALONE_COURSES = AHA_COURSE_ORDER.filter((programType) => programType !== "bls" && programType !== "acls");

/** The old AHA Direct address (/aha-courses) keeps working: it now leads into the Code Ready bundles. */
export default function AHACoursesPublic() {
  useScrollToTop();
  usePageMeta({
    title: "Get your AHA card with Code Ready | Paeds Resus",
    description:
      "Get your AHA BLS or ACLS card as part of Code Ready from Paeds Resus Limited, or take AHA-aligned PALS, NRP and Heartsaver courses. Coursework online, hands-on skills with an instructor.",
    path: "/aha-courses",
  });

  return (
    <>
      <JsonLdScript data={buildJsonLdGraph([buildOrganizationJsonLd()])} />
      <div className="min-h-screen bg-gradient-to-b from-background to-brand-surface/50">
        <header className="max-w-4xl mx-auto px-4 py-12">
          <div className="flex items-center gap-3 mb-4">
            <BookOpen className="h-8 w-8 text-brand-teal" />
            <p className="text-sm font-medium text-brand-teal">Paeds Resus Limited</p>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold mb-4">Get your AHA card</h1>
          <p className="text-lg text-muted-foreground leading-relaxed">
            AHA BLS and ACLS cards come as bundles inside Code Ready. Choose BLS only or Code Ready (BLS and ACLS), add the
            AHA card you want, and pay in instalments or all at once. Coursework is online; the hands-on day is with an instructor.
          </p>
        </header>
        <div className="max-w-4xl mx-auto px-4 pb-12 space-y-6">
          <Card className="border-primary">
            <CardContent className="py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-semibold">AHA BLS and ACLS cards: choose your bundle</p>
                <p className="text-sm text-muted-foreground">
                  What you pay is counted if you change bundle later, so you only ever pay the difference. The AHA card is issued after you pass the AHA skills test.
                </p>
              </div>
              <Link href="/code-ready">
                <Button variant="cta" className="gap-1">
                  See the bundles
                  <ArrowRight className="h-3 w-3" />
                </Button>
              </Link>
            </CardContent>
          </Card>
          <AssessmentPolicyBanner track="aha" />
          <p className="text-sm font-medium">Other AHA-aligned courses</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {STANDALONE_COURSES.map((programType) => (
              <AhaHubCourseCard
                key={programType}
                programType={programType}
                footer={
                  <div className="flex flex-wrap gap-2">
                    <Link href={trainingDetailsPath(programType)}>
                      <Button variant="outline" size="sm">
                        Course details
                      </Button>
                    </Link>
                    <a href={getLoginUrl(`/enroll?courseId=${programType}`)}>
                      <Button size="sm" className="gap-1">
                        Enroll
                        <ArrowRight className="h-3 w-3" />
                      </Button>
                    </a>
                  </div>
                }
              />
            ))}
          </div>
          <Card className="border-muted">
            <CardContent className="py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-semibold">Already enrolled?</p>
                <p className="text-sm text-muted-foreground">Sign in to continue modules and book practical sessions.</p>
              </div>
              <a href={getLoginUrl("/aha-courses")}>
                <Button variant="cta">Sign in to Life Support Hub</Button>
              </a>
            </CardContent>
          </Card>
          <AhaTrainingSiteTrust />
          <p className="text-xs text-muted-foreground">
            Content is AHA-aligned. Full certification requires cognitive completion and instructor practical
            sign-off. Fellowship micro-courses are managed separately in the Fellowship section.
          </p>
        </div>
        <Footer />
      </div>
    </>
  );
}
