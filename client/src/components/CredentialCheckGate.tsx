import { CheckCircle2, Clock, ShieldAlert } from "lucide-react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { ALWAYS_OPEN_PATHS } from "@shared/credential-check";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * For nurses at institutions that ask for it: bring the nursing licence and life-support (BLS/ACLS) records up to date,
 * or say plainly that they are not current. Emergency tools, sign-in and the profile page where records are added stay open.
 */
export default function CredentialCheckGate() {
  const { isAuthenticated } = useAuth();
  const [path, setLocation] = useLocation();
  const utils = trpc.useUtils();
  const nameStatus = trpc.personName.status.useQuery(undefined, { enabled: isAuthenticated, retry: false, staleTime: 1000 * 60 * 10 });
  const status = trpc.credentialCheck.status.useQuery(undefined, { enabled: isAuthenticated && nameStatus.data?.confirmed === true, retry: false, staleTime: 1000 * 30, refetchOnWindowFocus: true });
  const declare = trpc.credentialCheck.declare.useMutation({
    onSuccess: async () => { toast.success("Recorded. Thank you."); await utils.credentialCheck.status.invalidate(); },
    onError: e => toast.error(e.data?.code === "PRECONDITION_FAILED" ? e.message : "We could not save that just now. Please try again."),
  });

  const data = status.data && status.data.required ? status.data : null;
  const open = Boolean(data && !data.done) && !ALWAYS_OPEN_PATHS.test(path);
  if (!data) return null;
  const addRecords = () => setLocation("/provider-profile?add=life-support#professional-credentials");

  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto [&>button]:hidden" onInteractOutside={e => e.preventDefault()} onEscapeKeyDown={e => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-amber-600" />Update your licence and life support records</DialogTitle>
          <DialogDescription>
            {data.institutions.join(" and ")} asks every nurse to do this once. It takes about two minutes. If something is not up to date, just say so: that is fine and nobody is judged for it.
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-2 rounded-md border p-3">
          <h3 className="text-sm font-semibold">1. Nursing licence (NCK)</h3>
          {data.licenceOk ? (
            <p className="flex items-center gap-2 text-sm text-emerald-800">
              {data.licence === "verified" ? <><CheckCircle2 className="h-4 w-4" />On record and verified.</> : data.licence === "pending" ? <><Clock className="h-4 w-4" />Uploaded, waiting for review.</> : <><Clock className="h-4 w-4" />Recorded as not current. Add it when you renew.</>}
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{data.licence === "expired" ? "Your licence on file has expired." : data.licence === "rejected" ? "Your last upload was not accepted." : "We do not have your licence yet."} Add the current one, or tell us it has expired or you do not have one.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={addRecords}>Add my licence</Button>
                <Button type="button" size="sm" variant="outline" disabled={declare.isPending} onClick={() => declare.mutate({ kind: "licence" })}>My licence has expired / I don't have a current one</Button>
              </div>
            </>
          )}
        </section>

        <section className="space-y-2 rounded-md border p-3">
          <h3 className="text-sm font-semibold">2. Life support (BLS / ACLS)</h3>
          {data.lifeSupportState === "current" ? (
            <p className="flex items-center gap-2 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4" />Active{data.bls ? " BLS" : ""}{data.bls && data.acls ? " and" : ""}{data.acls ? " ACLS" : ""} on record. Nothing more to do here.</p>
          ) : data.lifeSupportState === "pending" ? (
            <p className="flex items-center gap-2 text-sm text-emerald-800"><Clock className="h-4 w-4" />Uploaded, waiting for review.</p>
          ) : data.lifeSupportState === "declared_not_current" ? (
            <p className="flex items-center gap-2 text-sm text-emerald-800"><Clock className="h-4 w-4" />Recorded as not up to date. Add your certificate when you renew.</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Add your current Life Support (BLS/ACLS) certificate, from AHA or Paeds Resus. If it has expired or you do not have one, say so.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={addRecords}>Add my BLS / ACLS certificate</Button>
                <Button type="button" size="sm" variant="outline" disabled={declare.isPending} onClick={() => declare.mutate({ kind: "life_support" })}>My BLS / ACLS is not up to date</Button>
              </div>
            </>
          )}
        </section>

        <p className="text-xs text-muted-foreground">
          Emergency tools stay open: <Link href="/resus" className="underline">open ResusGPS</Link>. Your records stay private to you, your institution's administrators and the reviewers. An AHA eCard can be uploaded as a photo or PDF: it shows "waiting for review" until a reviewer verifies it, and you can carry on meanwhile. Stuck, or no working email? Ask your in-charge to help, or write to <a href="mailto:support@paedsresus.com" className="underline">support@paedsresus.com</a>.
        </p>
      </DialogContent>
    </Dialog>
  );
}
