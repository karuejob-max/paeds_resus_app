import { ahaDatesMismatch, ahaExpiryFromIssue, isAhaCredentialType } from "@shared/aha-ecard";
import { FOCUS_RING, useDeepLinkFocus } from "@/lib/deep-link";
import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { ExternalLink } from "lucide-react";

function credentialLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, character => character.toUpperCase());
}

export type CredentialReviewItemData = {
  id: number; userId: number; userName: string | null; userEmail: string | null; institutionId: number | null; institutionName: string | null;
  credentialType: string; sourceType: string; issuer: string | null; jurisdiction: string | null; cadre: string | null; credentialNumber: string | null;
  issuedAt: Date | string | null; expiresAt: Date | string | null; status: string; evidenceUploaded: boolean; verifiedAt: Date | string | null; reviewReason: string | null;
};

/** The review cards for licences and external certificates, with the check-and-verify and reject dialogs. Used by the review queues and the User 360 file. */
export function CredentialReviewList({ items, onChanged }: { items: CredentialReviewItemData[]; onChanged: () => void }) {
  const { toast } = useToast();
  const focus = useDeepLinkFocus(items.length > 0);
  const [evidenceTarget, setEvidenceTarget] = useState<{
    institutionId?: number;
    credentialId: number;
  } | null>(null);
  const [rejectionTarget, setRejectionTarget] = useState<{
    institutionId?: number;
    credentialId: number;
    providerName: string;
  } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [issueDateInput, setIssueDateInput] = useState("");
  const [checks, setChecks] = useState({ number: false, dates: false, name: false });
  const [verifyTarget, setVerifyTarget] = useState<CredentialReviewItemData | null>(null);
  const review = trpc.institutionAccountability.reviewCredential.useMutation({
    onSuccess: result => {
      toast({
        title: result.decision === "verified" ? "Credential verified successfully." : `Credential ${result.decision}.`,
        description: "The decision is recorded and visible in the corresponding status filter.",
      });
      onChanged();
    },
    onError: error => toast({ title: "Credential review failed", description: error.message, variant: "destructive" }),
  });
  const evidence =
    trpc.institutionAccountability.getScopedCredentialEvidenceUrl.useQuery(
      evidenceTarget ?? { credentialId: 1 },
      { enabled: evidenceTarget != null, retry: false }
    );

  const openEvidence = (institutionId: number | null, credentialId: number) => {
    setEvidenceTarget({ institutionId: institutionId ?? undefined, credentialId });
  };

  const QUICK_REASONS = [
    "The photo is blurry or cut off. Please upload a clear, full-page photo or scan.",
    "The licence number does not match the document. Please re-enter it exactly as printed.",
    "The licence has expired or the valid-until date does not match the document.",
    "The name on the document does not match your profile.",
    "This is not a regulatory licence. Please upload your practising licence.",
  ];

  const submitRejection = () => {
    if (!rejectionTarget || rejectionReason.trim().length < 3) return;
    review.mutate(
      {
        institutionId: rejectionTarget.institutionId,
        credentialId: rejectionTarget.credentialId,
        decision: "rejected",
        reason: rejectionReason.trim(),
      },
      {
        onSuccess: () => {
          setRejectionTarget(null);
          setRejectionReason("");
        },
      }
    );
  };

  useEffect(() => {
    if (!evidence.data?.url) return;
    window.open(evidence.data.url, "_blank", "noopener,noreferrer");
    setEvidenceTarget(null);
  }, [evidence.data]);


  return (
    <>
            {items.map(item => (
              <div
                key={`${item.id}-${item.institutionId ?? "unlinked"}`}
                id={`focus-credential-${item.id}`}
                className={`rounded-xl border p-4 ${focus === `credential-${item.id}` ? FOCUS_RING : ""}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      {item.userName || "Unnamed provider"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {item.userEmail || "Email unavailable"}
                    </p>
                    <p className="mt-2 text-sm">
                      {credentialLabel(item.credentialType)} · {item.issuer}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.institutionName || "Not linked to an institution"}
                      {item.cadre ? ` · ${item.cadre}` : ""}
                      {item.credentialNumber
                        ? ` · No. ${item.credentialNumber}`
                        : ""}
                    </p>
                  </div>
                  <Badge variant={item.status === "verified" ? "default" : item.status === "rejected" || item.status === "revoked" ? "destructive" : "secondary"}>
                    {credentialLabel(item.status)}
                  </Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <span>Source: {credentialLabel(item.sourceType)}</span>
                  <span>
                    Evidence: {item.evidenceUploaded ? "uploaded" : "missing"}
                  </span>
                  <span>{item.credentialType === "regulatory_license" ? "Date first licensed" : "Issued"}: {item.issuedAt ? new Date(item.issuedAt).toLocaleDateString() : "not provided"}</span>
                  {item.jurisdiction ? <span>Jurisdiction: {item.jurisdiction}</span> : null}
                  {item.expiresAt ? (
                    <span>
                      Valid until:{" "}
                      {new Date(item.expiresAt).toLocaleDateString()}
                    </span>
                  ) : (
                    <span>Valid until: not provided</span>
                  )}
                  {item.verifiedAt ? <span>Reviewed: {new Date(item.verifiedAt).toLocaleDateString()}</span> : null}
                </div>
                {item.reviewReason ? <p className="mt-2 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">Review note: {item.reviewReason}</p> : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  {item.evidenceUploaded ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void openEvidence(item.institutionId, item.id)
                      }
                      disabled={evidence.isFetching}
                    >
                      <ExternalLink className="mr-1 h-3 w-3" />
                      View evidence
                    </Button>
                  ) : null}
                  {item.status === "pending" ? (
                    <Button type="button" size="sm" onClick={() => { setChecks({ number: false, dates: false, name: false }); setIssueDateInput(item.issuedAt ? new Date(item.issuedAt).toISOString().slice(0, 10) : ""); setVerifyTarget(item); }} disabled={review.isPending || !item.evidenceUploaded}>
                      Check and verify
                    </Button>
                  ) : null}
                  {item.status === "pending" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setRejectionReason("");
                        setRejectionTarget({
                          institutionId: item.institutionId ?? undefined,
                          credentialId: item.id,
                          providerName: item.userName || "this provider",
                        });
                      }}
                      disabled={review.isPending}
                    >
                      Reject
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
      <Dialog open={verifyTarget !== null} onOpenChange={open => { if (!open && !review.isPending) setVerifyTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Check the evidence before verifying</DialogTitle>
            <DialogDescription>Open the uploaded document and compare it with what {verifyTarget?.userName ?? "the provider"} typed. Verify only when all three match.</DialogDescription>
          </DialogHeader>
          {verifyTarget ? (
            <div className="space-y-3 text-sm">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md bg-muted/40 p-3">
                <dt className="text-muted-foreground">Name</dt><dd>{verifyTarget.userName ?? "—"}</dd>
                <dt className="text-muted-foreground">Licence / certificate no.</dt><dd>{verifyTarget.credentialNumber ?? "not provided"}</dd>
                <dt className="text-muted-foreground">{verifyTarget.credentialType === "regulatory_license" ? "Date first licensed" : "Issued"}</dt><dd>{verifyTarget.issuedAt ? new Date(verifyTarget.issuedAt).toLocaleDateString() : "not provided"}</dd>
                <dt className="text-muted-foreground">Valid until</dt><dd>{verifyTarget.expiresAt ? new Date(verifyTarget.expiresAt).toLocaleDateString() : "not provided"}</dd>
                {isAhaCredentialType(verifyTarget.credentialType) ? (
                  <>
                    <dt className="text-muted-foreground">Check</dt>
                    <dd className={ahaDatesMismatch(issueDateInput || verifyTarget.issuedAt, issueDateInput && issueDateInput !== (verifyTarget.issuedAt ? new Date(verifyTarget.issuedAt).toISOString().slice(0, 10) : "") ? ahaExpiryFromIssue(issueDateInput) : verifyTarget.expiresAt) ? "font-semibold text-red-700" : "text-emerald-700"}>
                      {ahaDatesMismatch(issueDateInput || verifyTarget.issuedAt, issueDateInput && issueDateInput !== (verifyTarget.issuedAt ? new Date(verifyTarget.issuedAt).toISOString().slice(0, 10) : "") ? ahaExpiryFromIssue(issueDateInput) : verifyTarget.expiresAt)
                        ? "Valid-until is not 2 years after the issue date. Compare both dates with the eCard and reject for correction if they differ."
                        : "Valid-until is 2 years after the issue date, as AHA eCards are. Confirm both dates match the eCard."}
                    </dd>
                  </>
                ) : null}
                <dt className="text-muted-foreground">Body / jurisdiction</dt><dd>{[verifyTarget.issuer, verifyTarget.jurisdiction].filter(Boolean).join(" · ") || "—"}</dd>
              </dl>
              {isAhaCredentialType(verifyTarget.credentialType) ? (
                <label className="block space-y-1">
                  <span className="font-medium">Issue date on the eCard</span>
                  <input type="date" className="w-full rounded-md border bg-background px-3 py-2" value={issueDateInput} onChange={e => setIssueDateInput(e.target.value)} />
                  <span className="block text-xs text-muted-foreground">
                    {issueDateInput ? `Valid until will be set to ${ahaExpiryFromIssue(issueDateInput)} (2 years).` : "Enter it from the eCard if it is missing or wrong. Valid until is then calculated for you."}
                  </span>
                </label>
              ) : null}
              <Button type="button" size="sm" variant="outline" onClick={() => void openEvidence(verifyTarget.institutionId, verifyTarget.id)}><ExternalLink className="mr-1 h-3 w-3" />Open the document</Button>
              {([["number", "The number on the document matches"], ["dates", "The dates (and that it is still valid) match"], ["name", "The name on the document matches the provider"]] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={checks[key]} onChange={e => setChecks(c => ({ ...c, [key]: e.target.checked }))} />{label}</label>
              ))}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setVerifyTarget(null)} disabled={review.isPending}>Cancel</Button>
            <Button type="button" disabled={review.isPending || !checks.number || !checks.dates || !checks.name} onClick={() => verifyTarget && review.mutate({ institutionId: verifyTarget.institutionId ?? undefined, credentialId: verifyTarget.id, decision: "verified", correctedIssuedAt: isAhaCredentialType(verifyTarget.credentialType) && issueDateInput && issueDateInput !== (verifyTarget.issuedAt ? new Date(verifyTarget.issuedAt).toISOString().slice(0, 10) : "") ? issueDateInput : undefined, reason: "Number, dates and name checked against the uploaded document by a reviewer." }, { onSuccess: () => setVerifyTarget(null) })}>Verify</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={rejectionTarget !== null}
        onOpenChange={open => {
          if (!open && !review.isPending) {
            setRejectionTarget(null);
            setRejectionReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject professional credential</DialogTitle>
            <DialogDescription>
              Give {rejectionTarget?.providerName ?? "the provider"} a clear reason
              so they know what to correct before resubmitting.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            {QUICK_REASONS.map(reason => (
              <button key={reason} type="button" className="rounded-full border px-3 py-1 text-left text-xs hover:bg-muted" onClick={() => setRejectionReason(reason)}>
                {reason.split(".")[0]}
              </button>
            ))}
          </div>
          <textarea
            className="min-h-28 w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={rejectionReason}
            onChange={event => setRejectionReason(event.target.value)}
            placeholder="For example: The current NCK practice licence number and Valid until date are missing. Please resubmit using the number printed as Licence Number on the current licence."
            aria-label="Reason for rejecting this credential"
            autoFocus
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRejectionTarget(null);
                setRejectionReason("");
              }}
              disabled={review.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={submitRejection}
              disabled={review.isPending || rejectionReason.trim().length < 3}
            >
              {review.isPending ? "Recording…" : "Record rejection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
