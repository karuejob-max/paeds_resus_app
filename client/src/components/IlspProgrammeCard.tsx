import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { trpc } from "@/lib/trpc";

/**
 * Home card for an institution running the Institutional Life Support Program. ILSP is a programme that
 * uses Learning and Readiness, so its progress is surfaced here instead of being buried in Learning.
 * Shows nothing until the institution has placed an ILSP order.
 */
export function IlspProgrammeCard({ institutionId, onOpen }: { institutionId: number; onOpen: () => void }) {
  const { data } = trpc.institutionalLifeSupport.getInstitutionIlsMetrics.useQuery({ institutionId }, { retry: false });
  const seats = trpc.institutionalLifeSupport.getSponsoredSeatProgress.useQuery({ institutionId }, { retry: false });
  if (!data || data.orderCount === 0) return null;
  const total = data.paidProviderCount;
  const certified = data.certificateCount;
  const percent = total ? Math.round((certified / total) * 100) : 0;
  const next =
    data.paidOrderCount === 0 ? "Your order is waiting for payment. Providers get access once it is confirmed."
    : total === 0 ? "Add the providers who should train."
    : data.activatedProviderCount < total ? `${total - data.activatedProviderCount} provider(s) have not started yet. A nudge from their unit head usually helps.`
    : data.cognitiveCompletedCount < total ? `${total - data.cognitiveCompletedCount} provider(s) are still finishing the online learning.`
    : data.practicalPassedCount < total ? `${total - data.practicalPassedCount} provider(s) are waiting for the hands-on skills sign-off.`
    : "Every provider is certified. Keep readiness going with IERS and ICPD.";
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          <span>Your programme: Institutional Life Support</span>
          <Button size="sm" variant="outline" onClick={onOpen}>Open programme</Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Progress value={percent} aria-label="Providers certified" />
        <p className="text-xs text-muted-foreground">{certified} of {total} providers certified</p>
        <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div><dt className="text-muted-foreground">Started</dt><dd className="text-base font-semibold tabular-nums">{data.activatedProviderCount}/{total}</dd></div>
          <div><dt className="text-muted-foreground">Learning done</dt><dd className="text-base font-semibold tabular-nums">{data.cognitiveCompletedCount}/{total}</dd></div>
          <div><dt className="text-muted-foreground">Skills signed off</dt><dd className="text-base font-semibold tabular-nums">{data.practicalPassedCount}/{total}</dd></div>
          <div><dt className="text-muted-foreground">Open issues</dt><dd className="text-base font-semibold tabular-nums">{data.openCaseCount}</dd></div>
        </dl>
        <p>{next}</p>
        {seats.data && seats.data.length > 0 && (
          <div data-testid="sponsored-seats">
            <p className="text-xs font-medium">Sponsored Code Ready seats</p>
            <ul className="mt-1 space-y-1 text-xs">
              {seats.data.map((p) => (
                <li key={p.userId} className="flex justify-between gap-2"><span>{p.name || p.email}</span><span className="text-muted-foreground">{p.stage === 0 ? "Not started" : `Step ${p.stage} of 4 open`}</span></li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
