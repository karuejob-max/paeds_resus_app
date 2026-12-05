/** First-touch marketing attribution: where did this person first come from? Pure so it can be tested. */
export type Attribution = { source: string; medium: string; campaign: string; ref: string; landing: string; referrerHost: string };

const clean = (v: string | null | undefined, max = 64) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9._\-+ ]/g, "").slice(0, max);

const SEARCH_HOSTS = ["google.", "bing.", "duckduckgo.", "yahoo."];
const SOCIAL_HOSTS: Record<string, string> = { "facebook.": "facebook", "fb.": "facebook", "instagram.": "instagram", "linkedin.": "linkedin", "twitter.": "x", "t.co": "x", "x.com": "x", "youtube.": "youtube", "tiktok.": "tiktok", "whatsapp.": "whatsapp", "wa.me": "whatsapp" };

export function parseAttribution(search: string, referrer: string, pathname: string, ownHost: string): Attribution {
  const q = new URLSearchParams(search);
  let referrerHost = "";
  try { referrerHost = referrer ? new URL(referrer).hostname.replace(/^www\./, "") : ""; } catch { referrerHost = ""; }
  if (referrerHost && ownHost && referrerHost === ownHost.replace(/^www\./, "")) referrerHost = "";
  let source = clean(q.get("utm_source")), medium = clean(q.get("utm_medium"));
  const ref = clean(q.get("ref") || q.get("referral"), 32);
  if (!source && referrerHost) {
    const social = Object.entries(SOCIAL_HOSTS).find(([h]) => referrerHost.includes(h));
    if (social) { source = social[1]; medium = medium || "social"; }
    else if (SEARCH_HOSTS.some(h => referrerHost.includes(h))) { source = referrerHost.split(".")[0]; medium = medium || "organic"; }
    else { source = referrerHost; medium = medium || "referral"; }
  }
  if (!source) { source = ref ? "invite" : "direct"; medium = medium || (ref ? "referral" : "none"); }
  return { source, medium: medium || "none", campaign: clean(q.get("utm_campaign"), 80), ref, landing: pathname.slice(0, 120), referrerHost: referrerHost.slice(0, 120) };
}
