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
import { CredentialReviewList, type CredentialReviewItemData } from "@/components/CredentialReviewList";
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
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"pending" | "verified" | "rejected" | "revoked" | "all">("pending");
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
            <CredentialReviewList items={(queue.data ?? []) as CredentialReviewItemData[]} onChanged={() => void queue.refetch()} />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
