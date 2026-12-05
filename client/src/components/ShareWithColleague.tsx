import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Share2, Link2, Check } from "lucide-react";
import { SITE_ORIGIN } from "@/lib/site-meta";

/** Word of mouth: a ready WhatsApp message with a tagged link, so we can see which shares bring people. */
export default function ShareWithColleague({ path, message, campaign }: { path: string; message: string; campaign: string }) {
  const [copied, setCopied] = useState(false);
  const url = `${SITE_ORIGIN}${path}?utm_source=whatsapp&utm_medium=share&utm_campaign=${encodeURIComponent(campaign)}`;
  const text = `${message} ${url}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard unavailable */ }
  };
  return (
    <section aria-label="Share with a colleague" className="mx-auto my-8 max-w-3xl rounded-xl border bg-card p-5 text-center">
      <h2 className="text-lg font-bold">Know a colleague who should see this?</h2>
      <p className="mt-1 text-sm text-muted-foreground">Share it on WhatsApp in one tap.</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <Button asChild><a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><Share2 className="mr-2 h-4 w-4" />Share on WhatsApp</a></Button>
        <Button variant="outline" onClick={copy}>{copied ? <><Check className="mr-2 h-4 w-4" />Link copied</> : <><Link2 className="mr-2 h-4 w-4" />Copy link</>}</Button>
      </div>
    </section>
  );
}
