import { useState } from "react";
import { BadgeCheck, ExternalLink, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AHA_TRAINING_SITE,
  formatAhaTrainingSiteDate,
  isAhaTrainingSiteRecognitionCurrent,
} from "@shared/aha-training-site";

const SAMPLES = [
  { src: "/trust/acls-sample.webp", alt: "Sample AHA ACLS Provider eCard issued through Paeds Resus, with the participant's name, eCard code and QR code removed", label: "ACLS Provider eCard" },
  { src: "/trust/bls-sample.webp", alt: "Sample AHA BLS Provider eCard issued through Paeds Resus, with the participant's name, eCard code and QR code removed", label: "BLS Provider eCard" },
] as const;

/**
 * Trust panel for the public AHA course pages. Renders nothing once the Training Site
 * recognition has lapsed (see shared/aha-training-site.ts) so we never advertise a
 * recognition that is no longer current. Sample cards have participant details removed.
 */
export function AhaTrainingSiteTrust({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState<{ src: string; alt: string; label: string } | null>(null);
  if (!isAhaTrainingSiteRecognitionCurrent()) return null;
  const site = AHA_TRAINING_SITE;
  return (
    <section aria-labelledby="aha-training-site-heading" className={className}>
      <Card className="border-emerald-200 bg-emerald-50/40">
        <CardContent className="space-y-4 p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <h2 id="aha-training-site-heading" className="text-lg font-semibold text-foreground">
                An official American Heart Association Training Site
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {site.name} is recognised by the American Heart Association as a Training Site (ID{" "}
                <span className="font-mono font-semibold text-foreground">{site.id}</span>), valid{" "}
                {formatAhaTrainingSiteDate(site.validFrom)} to {formatAhaTrainingSiteDate(site.validTo)}. We train under{" "}
                {site.trainingCenterName}, an AHA Training Center in {site.trainingCenterLocation} (Training Center ID {site.trainingCenterId}).
              </p>
            </div>
          </div>

          <ol className="grid gap-3 text-sm sm:grid-cols-3">
            <li className="rounded-lg border bg-card p-3"><span className="font-semibold">1. Learn and be assessed.</span> Online cognitive evaluation, then hands-on skills with an AHA instructor.</li>
            <li className="rounded-lg border bg-card p-3"><span className="font-semibold">2. Meet every requirement.</span> An AHA eCard is issued only after both the cognitive and the skills evaluations are passed.</li>
            <li className="rounded-lg border bg-card p-3"><span className="font-semibold">3. Verify it yourself.</span> Scan the QR code on your eCard or use the AHA's own verification page.</li>
          </ol>

          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Sample eCards from our courses (participant details removed)</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {SAMPLES.map(sample => (
                <button key={sample.src} type="button" onClick={() => setOpen(sample)} className="group overflow-hidden rounded-lg border bg-white text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
                  <img src={sample.src} alt={sample.alt} loading="lazy" className="h-44 w-full object-cover object-top transition group-hover:opacity-90" />
                  <span className="block px-3 py-2 text-xs font-medium text-muted-foreground">{sample.label} · tap to enlarge</span>
                </button>
              ))}
              <button type="button" onClick={() => setOpen({ src: "/trust/training-site-certificate.webp", alt: "American Heart Association Training Site certificate for Paeds Resus Limited, ID TS70875", label: "Training Site certificate" })} className="group overflow-hidden rounded-lg border bg-white text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
                <img src="/trust/training-site-certificate.webp" alt="American Heart Association Training Site certificate for Paeds Resus Limited, ID TS70875" loading="lazy" className="h-44 w-full object-cover object-top transition group-hover:opacity-90" />
                <span className="block px-3 py-2 text-xs font-medium text-muted-foreground">Our Training Site certificate · tap to enlarge</span>
              </button>
            </div>
          </div>

          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><BadgeCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />Employers can verify any eCard directly with the AHA.</span>
            <a href={site.verifyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-emerald-800 underline">
              ecards.heart.org/international <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </p>
        </CardContent>
      </Card>

      <Dialog open={open !== null} onOpenChange={value => { if (!value) setOpen(null); }}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{open?.label}</DialogTitle>
            <DialogDescription>Participant name, eCard code and QR code are removed from sample eCards to protect privacy.</DialogDescription>
          </DialogHeader>
          {open ? <img src={open.src} alt={open.alt} className="w-full rounded border" /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default AhaTrainingSiteTrust;
