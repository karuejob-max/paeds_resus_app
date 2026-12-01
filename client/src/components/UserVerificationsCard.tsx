import { trpc } from "@/lib/trpc";
import { CredentialReviewList, type CredentialReviewItemData } from "@/components/CredentialReviewList";
import { ReviewRow } from "@/pages/AdminAhaProofReview";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldCheck } from "lucide-react";

/**
 * Everything awaiting (or already given) verification for one person, in their file: licences, external certificates and Life Support eLearning proof
 * with the precourse score. Decisions are taken here, so the reviewer never has to leave the person to find the queue.
 */
export function UserVerificationsCard({ userId, email }: { userId: number; email: string | null }) {
  const search = (email ?? "").trim() || undefined;
  const credentials = trpc.institutionAccountability.listCredentialReviewQueue.useQuery({ search, status: "all", limit: 100 }, { retry: false, enabled: Boolean(search) });
  const proofs = trpc.courses.getElearningProofReviewQueue.useQuery({ search, limit: 100 }, { retry: false, enabled: Boolean(search) });
  const myCredentials = (credentials.data ?? []).filter(c => c.userId === userId) as CredentialReviewItemData[];
  const myProofs = (proofs.data ?? []).filter(p => p.userId === userId);
  const waiting = myCredentials.filter(c => c.status === "pending").length + myProofs.filter(p => !p.verifiedAt && !p.rejectedAt).length;
  return (
    <Card className={waiting ? "border-amber-300" : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-5 w-5 text-teal-700" />Verifications{waiting ? ` (${waiting} waiting)` : ""}</CardTitle>
        <CardDescription>Licences, certificates and Life Support eLearning proof (with the precourse score). Verify or reject here.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {credentials.isLoading || proofs.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {!credentials.isLoading && !proofs.isLoading && !myCredentials.length && !myProofs.length ? <p className="text-sm text-muted-foreground">Nothing submitted for verification yet.</p> : null}
        {myCredentials.length ? <div className="space-y-2"><h3 className="text-sm font-semibold">Licences and certificates</h3><CredentialReviewList items={myCredentials} onChanged={() => void credentials.refetch()} /></div> : null}
        {myProofs.length ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Life Support eLearning proof</h3>
            {myProofs.map(p => <ReviewRow key={p.enrollmentId} row={p} onRefresh={() => void proofs.refetch()} />)}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
