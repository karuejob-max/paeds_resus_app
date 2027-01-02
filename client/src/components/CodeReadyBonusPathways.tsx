import { LockKeyhole, CheckCircle2, ArrowRight, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

type Course = "pals" | "nrp";

function statusFor(steps: { programType: string; state: "done" | "open" | "locked"; reason: string | null }[] | undefined, course: Course) {
  return steps?.find(step => step.programType === course);
}

function remaining(count: number, threshold: number) {
  return Math.max(0, threshold - count);
}

export default function CodeReadyBonusPathways() {
  const completeFour = (trpc as typeof trpc & { completeFour?: { myStatus?: { useQuery?: typeof trpc.completeFour.myStatus.useQuery } } }).completeFour;
  const status = completeFour?.myStatus?.useQuery?.(undefined, { retry: false });
  if (!status) return null;
  if (status.isLoading || !status.data) return null;

  const { referrals, forPals, forNrp, steps } = status.data;
  const cards: Array<{ course: Course; title: string; description: string; threshold: number }> = [
    { course: "pals", title: "Free Paeds Resus PALS learning + simulations", description: "Build paediatric advanced life support readiness after your Code Ready BLS and ACLS progression. This is not an AHA PALS provider course or AHA eCard.", threshold: forPals },
    { course: "nrp", title: "Free Paeds Resus NRP learning + simulations", description: "Continue neonatal resuscitation readiness after PALS. This is not an AHA NRP provider course or AHA eCard.", threshold: forNrp },
  ];

  return (
    <section aria-label="Bonus pathways" className="space-y-3" data-testid="code-ready-bonus-pathways">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">Next opportunities</p>
        <h2 className="text-lg font-semibold">Unlock more practice with your team</h2>
        <p className="text-sm text-muted-foreground">Your referral count is based on colleagues who join Code Ready and pay the required amount. PALS and NRP are optional bonus pathways: they do not add a referral gate to your hands-on journey, which has its own team-readiness requirements.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map(card => {
          const step = statusFor(steps, card.course);
          const left = remaining(referrals, card.threshold);
          const done = step?.state === "done";
          const open = step?.state === "open";
          const locked = !done && !open;
          return (
            <Card key={card.course} className={done ? "border-emerald-300 bg-emerald-50/50" : open ? "border-primary" : "border-slate-200"} data-testid={`bonus-${card.course}`}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base">{card.title}</CardTitle>
                  {done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Complete" /> : locked ? <LockKeyhole className="h-5 w-5 shrink-0 text-muted-foreground" aria-label="Locked" /> : null}
                </div>
                <CardDescription>{card.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground"><Users className="h-4 w-4" /> {referrals} of {card.threshold} qualifying referrals</div>
                {locked ? <p className="rounded-md bg-muted p-2 text-xs">{left} more qualifying {left === 1 ? "colleague" : "colleagues"} needed. {step?.reason ?? "Complete the earlier Code Ready steps first."}</p> : null}
                {done ? <p className="text-emerald-700">Completed. Keep practising and use your learner record to continue.</p> : null}
                {open ? <Button asChild size="sm"><a href={`/course/${card.course}`}>Open {card.course.toUpperCase()} coursework <ArrowRight className="ml-2 h-4 w-4" /></a></Button> : null}
                {locked ? <Button asChild size="sm" variant="outline"><a href="/code-ready/team">Invite colleagues <ArrowRight className="ml-2 h-4 w-4" /></a></Button> : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
