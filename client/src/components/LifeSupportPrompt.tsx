import { HeartPulse } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Nudges a provider who works at an institution to put a current BLS or ACLS certificate on file,
 * because the institution's on-duty cover view can only count certificates it can see. Silent when
 * they already have one, or one is waiting for review.
 */
export function LifeSupportPrompt() {
  const [, setLocation] = useLocation();
  const query = trpc.institutionAccountability.getMyCredentials.useQuery(undefined, { staleTime: 5 * 60_000, retry: false });
  if (!query.data) return null;
  const lifeSupport = query.data.filter(row => /(_bls|_acls)/.test(row.credentialType));
  const hasCurrent = lifeSupport.some(row => row.displayStatus === "current" || row.displayStatus === "expiring");
  const waiting = lifeSupport.some(row => row.displayStatus === "pending");
  const expiring = lifeSupport.find(row => row.displayStatus === "expiring");
  if ((hasCurrent && !expiring) || waiting) return null;
  const days = expiring?.expiresAt ? Math.max(0, Math.ceil((new Date(expiring.expiresAt).getTime() - Date.now()) / 86_400_000)) : null;
  return (
    <Card className="border-rose-200 bg-rose-50/50">
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <HeartPulse className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
          <div>
            <p className="text-sm font-semibold text-rose-950">{expiring ? `Your life-support certificate expires in ${days} ${days === 1 ? "day" : "days"}` : "Add your BLS or ACLS certificate"}</p>
            <p className="mt-0.5 text-xs text-rose-900/75">{expiring ? "Upload the renewed certificate so your shifts keep counting toward your unit's emergency cover." : "Trained somewhere else? Upload the certificate once. After a quick check it shows your unit that you are ready for emergencies."}</p>
          </div>
        </div>
        <Button type="button" variant="outline" className="shrink-0" onClick={() => setLocation("/provider-profile?add=life-support#professional-credentials")}>{expiring ? "Renew" : "Add certificate"}</Button>
      </CardContent>
    </Card>
  );
}
