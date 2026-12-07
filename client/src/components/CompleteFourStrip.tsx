import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Lock, ArrowRight } from "lucide-react";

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
  const steps = query.data?.steps;
  if (!steps) return null;
  return (
    <div className="rounded-lg border border-violet-200 bg-white p-4 sm:col-span-2" data-testid="complete-four-strip">
      <p className="text-sm font-semibold text-slate-900">Your Complete Four: BLS, ACLS, PALS and NRP</p>
      <p className="mt-1 text-xs text-slate-600">
        PALS opens after ACLS is complete. NRP opens after PALS. PALS and NRP certificates are Paeds Resus certificates, not AHA cards.
      </p>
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
