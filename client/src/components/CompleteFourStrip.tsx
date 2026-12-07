import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Lock, ArrowRight, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { referralRank, shareMessage, whatsappUrl, withRef } from "@shared/referral-share";

const NAMES: Record<string, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };
const NOTES: Record<string, string> = {
  bls: "Paeds Resus certificate",
  acls: "AHA eCard",
  pals: "Paeds Resus certificate",
  nrp: "Paeds Resus certificate",
};
const ROUTES: Record<string, string> = {
  bls: "/micro-course/bls",
  acls: "/micro-course/acls",
  pals: "/micro-course/pals",
  nrp: "/micro-course/nrp",
};

/** Shows NERP and IERP learners their four courses and what opens next. Renders nothing for anyone else. */
export function CompleteFourStrip() {
  const [, setLocation] = useLocation();
  const query = trpc.completeFour.myStatus.useQuery(undefined, { staleTime: 30_000, retry: 1 });
  const board = trpc.completeFour.leaderboard.useQuery(undefined, { staleTime: 60_000, retry: 1 });
  const steps = query.data?.steps;
  if (!steps) return null;
  const code = query.data?.code ?? "";
  const rank = referralRank(query.data?.referrals ?? 0);
  const origin = window.location.origin;
  const nurseText = shareMessage("nurse", withRef(origin, "/programs/nerp-acls", code, "learner-share"));
  const internText = shareMessage("intern", withRef(origin, "/programs/ierp", code, "learner-share"));
  const groupText = shareMessage("group", withRef(origin, "/programs/nerp-acls", code, "learner-group"));
  const openWhatsapp = (text: string) => window.open(whatsappUrl(text), "_blank", "noopener");
  return (
    <div className="rounded-lg border border-violet-200 bg-white p-4 sm:col-span-2" data-testid="complete-four-strip">
      <p className="text-sm font-semibold text-slate-900">Your Complete Four: BLS, ACLS, PALS and NRP</p>
      <p className="mt-1 text-xs text-slate-600">
        BLS and ACLS are in your programme. Bring colleagues to unlock PALS ({query.data?.forPals} colleagues) and NRP ({query.data?.forNrp} colleagues). PALS opens after ACLS is complete, then NRP. PALS and NRP certificates are Paeds Resus certificates, not AHA cards.
      </p>
      <div className="mt-3 rounded-md border border-violet-200 bg-violet-50/60 p-3">
        <p className="text-xs font-semibold text-violet-950">Colleagues who enrolled and paid their first instalment: {query.data?.referrals} of {query.data?.forNrp}</p>
        <p className="mt-1 text-xs text-violet-900">Your rank: <strong>{rank.title}</strong>. {rank.blurb}{rank.next ? ` ${rank.next}.` : ""}</p>
        <div className="mt-2 flex flex-wrap gap-2" data-testid="whatsapp-share">
          <Button type="button" size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => openWhatsapp(nurseText)}><Share2 className="mr-1 h-3 w-3" />WhatsApp: nurses</Button>
          <Button type="button" size="sm" className="bg-teal-700 text-white hover:bg-teal-800" onClick={() => openWhatsapp(internText)}><Share2 className="mr-1 h-3 w-3" />WhatsApp: interns</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => openWhatsapp(groupText)}>Rally my whole team</Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {[
            { label: "Copy link for nurses", path: "/programs/nerp-acls" },
            { label: "Copy link for interns", path: "/programs/ierp" },
          ].map(link => (
            <Button
              key={link.path}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const url = `${window.location.origin}${link.path}?ref=${query.data?.code}`;
                void navigator.clipboard?.writeText(url).then(() => toast.success("Link copied. Share it with a colleague."), () => toast.error("Could not copy. Long-press the address bar instead."));
              }}
            >
              <Copy className="mr-1 h-3 w-3" />{link.label}
            </Button>
          ))}
        </div>
      </div>
      {board.data && board.data.length > 0 ? (
        <div className="mt-3 rounded-md border border-slate-200 p-3" data-testid="referral-leaderboard">
          <p className="text-xs font-semibold text-slate-900">Top referrers this month</p>
          <ol className="mt-1 space-y-0.5 text-xs text-slate-700">
            {board.data.map((l, i) => (
              <li key={l.userId} className="flex justify-between"><span>{i + 1}. {l.label} <span className="text-slate-400">{l.rank}</span></span><span className="font-semibold">{l.count}</span></li>
            ))}
          </ol>
        </div>
      ) : null}
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {steps.map(step => (
          <li key={step.programType} className="rounded-md border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">{NAMES[step.programType]}</span>
              {step.state === "done" ? (
                <Badge className="bg-emerald-100 text-emerald-900"><CheckCircle2 className="mr-1 h-3 w-3" />Done</Badge>
              ) : step.state === "locked" ? (
                <Badge variant="outline"><Lock className="mr-1 h-3 w-3" />Opens later</Badge>
              ) : (
                <Badge className="bg-violet-100 text-violet-900">Open</Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">{NOTES[step.programType]}</p>
            {step.reason ? <p className="mt-1 text-xs text-slate-600">{step.reason}</p> : null}
            {step.state === "done" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => {
                  const url = `${window.location.origin}/programs/nerp-acls?ref=${query.data?.code}`;
                  const text = `I have completed ${NAMES[step.programType]} with Paeds Resus. Nurses and interns: bring colleagues and unlock PALS and NRP.`;
                  if (navigator.share) {
                    void navigator.share({ title: "Paeds Resus", text, url }).catch(() => undefined);
                  } else {
                    void navigator.clipboard?.writeText(`${text} ${url}`).then(() => toast.success("Copied. Paste it into WhatsApp or Facebook."));
                  }
                }}
              >
                <Share2 className="mr-1 h-3 w-3" />Share my progress
              </Button>
            ) : null}
            {step.state === "open" ? (
              <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setLocation(ROUTES[step.programType])}>
                Continue <ArrowRight className="ml-1 h-3 w-3" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
