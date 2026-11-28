import { ArrowRight, ExternalLink, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  EMERGENCY_PREPAREDNESS_CHAIN,
  ILSP_LEARNING_PHASES,
} from "@shared/emergency-preparedness-chain";

type Props = { onOpenHub: () => void };

/**
 * ILSP providers learn on the same BLS then ACLS pathway as every other learner.
 * What ILSP adds is the rest of the Emergency Preparedness Chain for the
 * institution, through IERS and ICPD (6-month trial included).
 */
export function IlsRelatedCourseAccess({ onOpenHub }: Props) {
  return (
    <Card className="border-sky-200 bg-sky-50/40 dark:border-sky-900 dark:bg-sky-950/20">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-sky-700" />
              How ILSP works
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Providers take the standard BLS then ACLS pathway. It is
              competency-based: each phase opens only after the one before is
              passed.
            </p>
          </div>
          <Badge variant="outline">Paeds Resus certification</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ILSP_LEARNING_PHASES.map((phase, index) => (
            <li key={phase.key} className="rounded-lg border bg-background p-3">
              <p className="text-xs font-medium text-muted-foreground">
                Phase {index + 1}
              </p>
              <p className="font-semibold">{phase.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {phase.detail}
              </p>
            </li>
          ))}
        </ol>
        <Button variant="outline" onClick={onOpenHub}>
          Open BLS and ACLS course hub
          <ExternalLink className="ml-2 h-4 w-4" />
        </Button>

        <div className="border-t pt-4">
          <p className="text-sm font-semibold">
            Then your institution continues along the Emergency Preparedness
            Chain
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Individual pathways end at education. ILSP carries on: your 6-month
            IERS and ICPD trial starts when your ILSP payment is confirmed.
          </p>
          <ol className="mt-3 flex flex-wrap items-stretch gap-2">
            {EMERGENCY_PREPAREDNESS_CHAIN.map((step, index) => (
              <li key={step.key} className="flex items-center gap-2">
                <div className="max-w-52 rounded-lg border bg-background p-2">
                  <p className="text-sm font-medium">{step.label}</p>
                  <p className="text-xs text-muted-foreground">{step.detail}</p>
                </div>
                {index < EMERGENCY_PREPAREDNESS_CHAIN.length - 1 && (
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                )}
              </li>
            ))}
          </ol>
          <Link href="/institution">
            <Button className="mt-3" variant="secondary">
              Open your institution workspace (IERS and ICPD)
            </Button>
          </Link>
        </div>
        <p className="text-xs text-muted-foreground">
          ILSP providers receive a Paeds Resus certificate. An AHA credential is
          a separate, optional request.
        </p>
      </CardContent>
    </Card>
  );
}
