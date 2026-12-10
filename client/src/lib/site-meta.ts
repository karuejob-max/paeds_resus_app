/** Canonical public site origin (www subdomain). */
export const SITE_ORIGIN = "https://www.paedsresus.com";

export const DEFAULT_PAGE_TITLE =
  "Paeds Resus — Hospital Preparedness & Life Support Training (Kenya)";

export const DEFAULT_PAGE_DESCRIPTION =
  "Paeds Resus provides emergency care training for individual healthcare providers and institutional readiness products for hospitals in Kenya: AHA-aligned BLS, ACLS, PALS, NRP, NERP, IERP, ILSP, IERS with ResusGPS and Care Signal, and ICPD. Always follow local clinical protocols.";

export const OG_IMAGE_PATH = "/og-image.png";
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

export function setNamedMeta(name: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("name", name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function setPropertyMeta(property: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(
    `meta[property="${property}"]`
  );
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("property", property);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function setCanonicalLink(href: string) {
  let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

export function applyPageMeta(options: {
  title: string;
  description: string;
  path?: string;
  /** e.g. `noindex, nofollow` for thin conversion/thank-you pages. */
  robots?: string;
  /** Page-specific 1200×630 share image under client/public; defaults to the site image. */
  imagePath?: string;
}) {
  const path = options.path ?? window.location.pathname;
  const url = `${SITE_ORIGIN}${path}`;
  const imageUrl = `${SITE_ORIGIN}${options.imagePath ?? OG_IMAGE_PATH}`;

  document.title = options.title;
  setNamedMeta("description", options.description);
  if (options.robots) {
    setNamedMeta("robots", options.robots);
  }
  setPropertyMeta("og:title", options.title);
  setPropertyMeta("og:description", options.description);
  setPropertyMeta("og:url", url);
  setPropertyMeta("og:image", imageUrl);
  setNamedMeta("twitter:title", options.title);
  setNamedMeta("twitter:description", options.description);
  setNamedMeta("twitter:image", imageUrl);
  setCanonicalLink(url);
}

export function restoreDefaultPageMeta() {
  applyPageMeta({
    title: DEFAULT_PAGE_TITLE,
    description: DEFAULT_PAGE_DESCRIPTION,
    path: "/",
    robots: "index, follow",
  });
}
