import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  ClipboardCheck,
  ExternalLink,
  Search,
  ShieldCheck,
} from "lucide-react";

function credentialLabel(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, character => character.toUpperCase());
}

export default function AdminCredentialVerification() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"pending" | "verified" | "rejected" | "revoked" | "all">("pending");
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
  const [checks, setChecks] = useState({ number: false, dates: false, name: false });
  // Institution reviewers arrive with ?institutionId=: the same screen, limited to their institution.
  const scopedInstitutionId = Number(new URLSearchParams(window.location.search).get("institutionId")) || null;
  const platformQueue = trpc.institutionAccountability.listCredentialReviewQueue.useQuery(
    { search: search.trim() || undefined, status, limit: 100 },
    { retry: false, enabled: scopedInstitutionId == null }
  );
  const scopedQueue = trpc.institutionAccountability.listInstitutionCredentialQueue.useQuery(
    { institutionId: scopedInstitutionId ?? 1, search: search.trim() || undefined, status, limit: 100 },
    { retry: false, enabled: scopedInstitutionId != null }
  );
  const queue = (scopedInstitutionId != null ? scopedQueue : platformQueue) as typeof platformQueue;
  const [verifyTarget, setVerifyTarget] = useState<NonNullable<typeof queue.data>[number] | null>(null);
  const review = trpc.institutionAccountability.reviewCredential.useMutation({
    onSuccess: result => {
      toast({
        title: result.decision === "verified" ? "Credential verified successfully." : `Credential ${result.decision}.`,
        description: "The decision is recorded and visible in the corresponding status filter.",
      });
      void queue.refetch();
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
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <ShieldCheck className="h-4 w-4" /> {scopedInstitutionId != null ? "Institution review" : "Platform governance"}
          </div>
          <h1 className="mt-1 text-2xl font-semibold">
            Professional credential verification
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Review regulatory licences and external life-support evidence
            submitted by providers. A verified course record is not the same as
            a regulatory licence or clinical competence.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setLocation(scopedInstitutionId != null ? `/institution?institutionId=${scopedInstitutionId}&section=accountability` : "/admin")}
        >
          {scopedInstitutionId != null ? "Back to institution" : "Back to admin hub"}
        </Button>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5" />
            Professional credential review
          </CardTitle>
          <CardDescription>
            Pending submissions and recent decisions are shown here. Institution
            and department context is retained so verification is auditable.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative max-w-xl">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search name, email, issuer, or credential number"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Credential review status">
            {([
              ["pending", "Pending review"],
              ["verified", "Verified"],
              ["rejected", "Rejected"],
              ["revoked", "Revoked"],
              ["all", "All decisions"],
            ] as const).map(([value, label]) => (
              <Button key={value} type="button" size="sm" variant={status === value ? "default" : "outline"} onClick={() => setStatus(value)} role="tab" aria-selected={status === value}>
                {label}
              </Button>
            ))}
          </div>
          {queue.isLoading ? (
            <p className="text-sm text-muted-foreground">
              Loading review queue…
            </p>
          ) : null}
          {queue.isError ? (
            <p role="alert" className="text-sm text-destructive">
              Could not load the credential queue: {queue.error.message}
            </p>
          ) : null}
          {!queue.isLoading && !queue.isError && !queue.data?.length ? (
            <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              No {status === "pending" ? "pending" : status === "all" ? "professional credential" : status} credentials match this search.
            </p>
          ) : null}
          <div className="space-y-3">
            {queue.data?.map(item => (
              <div
                key={`${item.id}-${item.institutionId ?? "unlinked"}`}
                className="rounded-xl border p-4"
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
                    <Button type="button" size="sm" onClick={() => { setChecks({ number: false, dates: false, name: false }); setVerifyTarget(item); }} disabled={review.isPending || !item.evidenceUploaded}>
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
          </div>
        </CardContent>
      </Card>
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
                <dt className="text-muted-foreground">Body / jurisdiction</dt><dd>{[verifyTarget.issuer, verifyTarget.jurisdiction].filter(Boolean).join(" · ") || "—"}</dd>
              </dl>
              <Button type="button" size="sm" variant="outline" onClick={() => void openEvidence(verifyTarget.institutionId, verifyTarget.id)}><ExternalLink className="mr-1 h-3 w-3" />Open the document</Button>
              {([["number", "The number on the document matches"], ["dates", "The dates (and that it is still valid) match"], ["name", "The name on the document matches the provider"]] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={checks[key]} onChange={e => setChecks(c => ({ ...c, [key]: e.target.checked }))} />{label}</label>
              ))}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setVerifyTarget(null)} disabled={review.isPending}>Cancel</Button>
            <Button type="button" disabled={review.isPending || !checks.number || !checks.dates || !checks.name} onClick={() => verifyTarget && review.mutate({ institutionId: verifyTarget.institutionId ?? undefined, credentialId: verifyTarget.id, decision: "verified", reason: "Number, dates and name checked against the uploaded document by a reviewer." }, { onSuccess: () => setVerifyTarget(null) })}>Verify</Button>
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
    </main>
  );
}
