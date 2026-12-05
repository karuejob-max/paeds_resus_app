import { SITE_ORIGIN } from "@/lib/site-meta";

export const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;

export type CourseSchemaInput = {
  name: string;
  description: string;
  path: string;
  courseCode: string;
  duration?: string;
  priceKes?: number | null;
};

/** Canonical public routes included in sitemap.xml (path only). */
export const PUBLIC_SEO_ROUTES = [
  "/",
  "/start",
  "/about",
  "/resources",
  "/resources/bls-certification-cost-kenya",
  "/resources/acls-course-cost-kenya",
  "/resources/hospital-emergency-readiness-checklist",
  "/resources/paediatric-shock-recognition-first-actions",
  "/resources/emergency-roles-unit-team-leader",
  "/resources/near-miss-reporting-without-blame",
  "/resources/icpd-cpd-tracking-hospitals-kenya",
  "/resources/intern-emergency-readiness-kenya",
  "/resources/nurses-emergency-readiness-kenya",
  "/resources/hospital-preparedness-kenya",
  "/help",
  "/verify",
  "/login",
  "/register",
  "/privacy",
  "/terms",
  "/legal/cookies",
  "/legal/care-signal",
  "/legal/clinical-use",
  "/legal/subprocessors",
  "/legal/data-request",
  "/parent-safe-truth",
  "/institutional",
  "/micro-courses",
  "/aha-courses",
  "/training",
  "/training/bls",
  "/training/acls",
  "/training/pals",
  "/training/nrp",
  "/for-providers",
  "/for-institutions",
  "/hospital-preparedness",
  "/for-parents",
  "/programs/nerp-acls",
  "/programs/ierp",
  "/fellowship",
] as const;

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: "Paeds Resus",
    legalName: "Paeds Resus Limited",
    url: SITE_ORIGIN,
    logo: `${SITE_ORIGIN}/og-image.png`,
    description:
      "Paeds Resus is an emergency-care organisation and platform based in Kenya, built on paediatric resuscitation science and serving providers and institutions across all patient populations. Individual products include AHA BLS, AHA ACLS, NERP, IERP, and the Paeds Resus Fellowship. Institutional products include ILSP, IERS, and ICPD. ResusGPS and Care Signal are products within IERS: ResusGPS supports bedside guidance and Care Signal supports institutional improvement. Paeds Resus also provides family and caregiver resources.",
    areaServed: ["Kenya"],
    email: "paedsresus254@gmail.com",
    telephone: "+254706781260",
    sameAs: [
      "https://www.linkedin.com/company/paeds-resus/",
      "https://www.facebook.com/share/16tgbVhZ9S/",
      "https://www.instagram.com/paedsresus",
      "https://x.com/PaedsResus",
      "https://youtube.com/@paeds_resus",
    ],
  };
}

export type FaqSchemaItem = {
  question: string;
  answer: string;
};

export function buildFaqPageJsonLd(items: FaqSchemaItem[], path: string) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${SITE_ORIGIN}${path}#faq`,
    url: `${SITE_ORIGIN}${path}`,
    mainEntity: items.map(item => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildMedicalOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": ["MedicalOrganization", "LocalBusiness"],
    "@id": `${SITE_ORIGIN}/#medical-organization`,
    name: "Paeds Resus",
    legalName: "Paeds Resus Limited",
    url: SITE_ORIGIN,
    logo: `${SITE_ORIGIN}/og-image.png`,
    description:
      "Emergency-care training and institutional readiness for all patient populations in Kenya, grounded in paediatric resuscitation science.",
    areaServed: ["Kenya"],
    address: {
      "@type": "PostalAddress",
      addressCountry: "KE",
      addressRegion: "Central Kenya",
    },
    email: "paedsresus254@gmail.com",
    telephone: "+254706781260",
    parentOrganization: { "@id": ORGANIZATION_ID },
  };
}

export function buildWebsiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Paeds Resus",
    url: SITE_ORIGIN,
    publisher: { "@id": ORGANIZATION_ID },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_ORIGIN}/help?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildCourseJsonLd(input: CourseSchemaInput) {
  const url = `${SITE_ORIGIN}${input.path}`;
  const provider = {
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: "Paeds Resus Limited",
  };

  const course: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: input.name,
    description: input.description,
    url,
    courseCode: input.courseCode,
    provider,
    inLanguage: "en",
    availableLanguage: "en",
    educationalLevel: "Professional",
    teaches: input.description,
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "blended",
      location: {
        "@type": "Place",
        name: "Kenya",
        address: {
          "@type": "PostalAddress",
          addressCountry: "KE",
        },
      },
    },
  };

  if (input.duration) {
    (course.hasCourseInstance as Record<string, unknown>).courseWorkload =
      input.duration;
  }

  if (input.priceKes != null && input.priceKes > 0) {
    course.offers = {
      "@type": "Offer",
      price: input.priceKes,
      priceCurrency: "KES",
      url,
      availability: "https://schema.org/InStock",
      seller: provider,
    };
  }

  return course;
}

export function buildBreadcrumbListJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${SITE_ORIGIN}${item.path}`,
    })),
  };
}

export function buildJsonLdGraph(items: Record<string, unknown>[]) {
  return {
    "@context": "https://schema.org",
    "@graph": items,
  };
}
