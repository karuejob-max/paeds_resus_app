import { formatNckDate } from "@shared/cpd-nck-form";
import { downloadFile } from "@/lib/download-file";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Award, Building2, Download, Inbox, Key, Link2, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import CpdClaimDialog from "@/components/CpdClaimDialog";

/**
 * Self-service CPD certificate portal for any logged-in user. Lists all
 * CPD attendance records matched to the user's account email and lets them
 * download each certificate as a PDF via the existing Express route
 * (/api/cpd/certificate/:attendeeId), which authorizes the user by matching email.
 */
export default function MyCpdCertificates() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();

  const [claimDialogOpen, setClaimDialogOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<{
    attendeeId: number;
    eventId: number;
    eventName: string;
    cpdCode: string;
    approvingCouncil: string | null;
    cpdPoints: string | number | null;
    claimByDate: string | null;
  } | null>(null);

  // Redirect unauthenticated users to login (consistent with other authed pages).
  useEffect(() => {
    if (!loading && !isAuthenticated) {
      setLocation("/login");
    }
  }, [loading, isAuthenticated, setLocation]);

  const certificatesQuery = trpc.cpd.myCertificates.useQuery(undefined, {
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const facilityLinksQuery = trpc.cpd.getMyFacilityLinkOptions.useQuery(undefined, {
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const utils = trpc.useUtils();
  const confirmFacilityMutation = trpc.cpd.confirmPermanentFacilityFromCpd.useMutation({
    onSuccess: async (result) => {
      if (result.status === "linked") {
        toast.success("Permanent facility confirmed and account linked");
      } else if (result.status === "request_pending") {
        toast.message("Request sent. The facility administrator needs to approve it before your account is linked");
      } else {
        toast.message("Administrator review is still required for this facility");
      }
      await Promise.all([
        facilityLinksQuery.refetch(),
        utils.institution.getMyMemberships.invalidate(),
      ]);
    },
    onError: (error) => toast.error(error.message || "Could not confirm this facility"),
  });

  const records = certificatesQuery.data?.records ?? [];
  const matchedEmail = certificatesQuery.data?.email ?? user?.email ?? null;
  const attendanceStats = certificatesQuery.data?.attendanceStats ?? { totalCnes: 0, totalCmes: 0, myCnes: 0, myCmes: 0 };

  const todayIso = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const verifiedRecords = records.filter(r => r.attendanceStatus === "attendance_verified");
  const readyToClaim = verifiedRecords
    .filter(r => r.cpdCode && r.nckClaimByDate && r.nckClaimByDate >= todayIso)
    .sort((x, y) => String(x.nckClaimByDate).localeCompare(String(y.nckClaimByDate)));
  const openClaim = (r: (typeof records)[number]) => {
    setSelectedRecord({
      attendeeId: r.attendeeId,
      eventId: r.eventId,
      eventName: r.eventName,
      cpdCode: r.cpdCode as string,
      approvingCouncil: r.approvingCouncil ?? null,
      cpdPoints: r.cpdPoints ?? null,
      claimByDate: r.nckClaimByDate ?? null,
    });
    setClaimDialogOpen(true);
  };

  const cadreLabel = (cadre: string, cadreOther: string | null) =>
    cadre === "Other" ? cadreOther?.trim() || "Other" : cadre;

  if (loading || !user) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-teal-700">Professional records</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">My CPD</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            View your CPD attendance, claim eligible points, and download your CPD certificates.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => setLocation("/my-progress?section=records")}>
          All professional records
        </Button>
      </div>
      {readyToClaim.length > 0 && (
        <Card className="mb-6 border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/20">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg"><Key className="h-5 w-5 text-emerald-700" />Ready to claim</CardTitle>
            <CardDescription>
              Enter each code on the NCK portal before its deadline. NCK does not accept codes after that date.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {readyToClaim.map(r => (
              <div key={r.attendeeId} className="rounded-lg border bg-background p-3">
                <p className="font-medium leading-snug">{r.eventName}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[r.eventDate, r.cpdPoints ? `${r.cpdPoints} pts` : null].filter(Boolean).join(" · ")}
                </p>
                {r.nckClaimByDate ? (
                  <p className="mt-1 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                    {r.nckClaimByDate === todayIso ? "Claim today — last day" : `Claim by ${formatNckDate(r.nckClaimByDate)}`}
                  </p>
                ) : null}
                <Button className="mt-2 w-full sm:w-auto" onClick={() => openClaim(r)}>
                  <Key className="mr-1 h-4 w-4" />
                  {r.codeOpenedAt ? "Show code again" : "Claim CPD Points"}
                </Button>
                {r.codeOpenedAt ? (
                  <p className="mt-1 text-xs text-muted-foreground">You opened this code on {new Date(r.codeOpenedAt).toLocaleDateString()}.</p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {verifiedRecords.length > 0 && (() => {
        const year = String(new Date().getFullYear());
        const yearPts = verifiedRecords
          .filter(r => (r.eventDate ?? "").includes(year))
          .reduce((acc, r) => acc + (Number(r.cpdPoints) || 0), 0);
        const totalPts = verifiedRecords.reduce((acc, r) => acc + (Number(r.cpdPoints) || 0), 0);
        const targetPts = 20;
        const progressPct = Math.min(100, Math.round((yearPts / targetPts) * 100));
        const cneRate = attendanceStats.totalCnes > 0 ? Math.round((attendanceStats.myCnes / attendanceStats.totalCnes) * 100) : 0;
        const cmeRate = attendanceStats.totalCmes > 0 ? Math.round((attendanceStats.myCmes / attendanceStats.totalCmes) * 100) : 0;

        return (
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="border-blue-100 bg-gradient-to-br from-blue-50/40 to-white dark:border-blue-900/30 dark:from-blue-950/20">
              <CardHeader className="pb-1 text-xs text-muted-foreground uppercase font-semibold">CPD points recorded</CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{Math.round(totalPts * 10) / 10} pts</div>
                <p className="text-xs text-muted-foreground mt-0.5">Verified attendance. Points count with NCK once you claim them.</p>
              </CardContent>
            </Card>

            <Card className="border-emerald-100 bg-gradient-to-br from-emerald-50/40 to-white dark:border-emerald-900/30 dark:from-emerald-950/20">
              <CardHeader className="pb-1 text-xs text-muted-foreground uppercase font-semibold">Sessions attended</CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{verifiedRecords.length}</div>
                <p className="text-xs text-muted-foreground mt-0.5">Attendance verified</p>
              </CardContent>
            </Card>

            <Card className="border-purple-100 bg-gradient-to-br from-purple-50/40 to-white dark:border-purple-900/30 dark:from-purple-950/20">
              <CardHeader className="pb-1 text-xs text-muted-foreground uppercase font-semibold">{year} toward NCK's 20 points</CardHeader>
              <CardContent>
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span>{Math.round(yearPts * 10) / 10} of {targetPts} pts</span>
                  <span>{progressPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full bg-purple-600 transition-all" style={{ width: `${progressPct}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">Recorded here; your official total is on the NCK portal.</p>
              </CardContent>
            </Card>

            <Card className="border-cyan-100 bg-gradient-to-br from-cyan-50/40 to-white dark:border-cyan-900/30 dark:from-cyan-950/20">
              <CardHeader className="pb-1 text-xs text-muted-foreground uppercase font-semibold">Hospital CNE/CME attendance</CardHeader>
              <CardContent className="space-y-2 pt-1">
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold mb-0.5">
                    <span>CNEs</span>
                    <span>{attendanceStats.myCnes}/{attendanceStats.totalCnes} ({cneRate}%)</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full bg-cyan-600 transition-all" style={{ width: `${cneRate}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold mb-0.5">
                    <span>CMEs</span>
                    <span>{attendanceStats.myCmes}/{attendanceStats.totalCmes} ({cmeRate}%)</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full bg-cyan-600 transition-all" style={{ width: `${cmeRate}%` }} />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        );
      })()}

      <Card>
        <CardHeader>
          <CardTitle>Attendance records</CardTitle>
          <CardDescription>
            {matchedEmail
              ? `Showing certificates linked to ${matchedEmail}. Registered with a different email? Use that account to see those records.`
              : "Your account has no email on file, so we cannot match CPD registrations."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {certificatesQuery.isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : certificatesQuery.isError ? (
            <div className="py-8 text-center">
              <p className="text-sm text-destructive">
                {certificatesQuery.error?.message || "Failed to load your certificates."}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => certificatesQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : records.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                <Inbox className="h-7 w-7 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium">No CPD certificates yet</p>
              <p className="max-w-md text-xs text-muted-foreground">
                When you register for a CPD session using this account&apos;s email
                {matchedEmail ? ` (${matchedEmail})` : ""}, your certificate will appear here for
                download.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {records.map((r) => {
                const claimClosed = Boolean(r.nckClaimByDate && r.nckClaimByDate < todayIso);
                const verified = r.attendanceStatus === "attendance_verified";
                return (
                  <li key={r.attendeeId} className="py-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-medium leading-snug">{r.eventName}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {[r.eventDate, r.institutionName, cadreLabel(r.cadre, r.cadreOther)].filter(Boolean).join(" · ")}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {r.cpdPoints ? (
                            <Badge variant="outline" className="border-cyan-500/30 text-cyan-700 bg-cyan-50/20">
                              {r.approvingCouncil ? `${r.approvingCouncil}: ` : ""}{r.cpdPoints} pts
                            </Badge>
                          ) : null}
                          {!verified ? (
                            <Badge variant="outline" className="border-amber-300 text-amber-800">Attendance not yet verified</Badge>
                          ) : null}
                          {r.cpdCode && claimClosed ? (
                            <span className="text-xs text-muted-foreground">NCK claim closed {formatNckDate(r.nckClaimByDate)}</span>
                          ) : r.cpdCode && r.nckClaimByDate ? (
                            <span className="text-xs font-medium text-emerald-800">Claim by {formatNckDate(r.nckClaimByDate)}</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        {r.cpdCode && (
                          <Button variant={claimClosed ? "outline" : "default"} size="sm" onClick={() => openClaim(r)}>
                            <Key className="mr-1 h-3.5 w-3.5" />
                            {claimClosed ? "View code" : "Claim CPD Points"}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void downloadFile(`/api/cpd/certificate/${r.attendeeId}`, "CPD-certificate.pdf")
                          }
                        >
                          <Download className="mr-1 h-3.5 w-3.5" />
                          Certificate
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="mt-6">
      {(facilityLinksQuery.data?.length ?? 0) > 0 && (
        <Card className="mb-6 border-blue-100 bg-blue-50/30 dark:border-blue-900/40 dark:bg-blue-950/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-5 w-5" />Facility relationships</CardTitle>
            <CardDescription>
              The hospitals where you have attended CPD. Confirm the one where you work; others stay as visiting or locum sites.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {facilityLinksQuery.data?.map((option) => {
              const isLinked = option.facilityLinkStatus === "linked" && option.membershipStatus === "active";
              const stateLabel = isLinked && option.latestAttendanceType === "locum_outreach"
                ? "Outreach / locum linked"
                : isLinked
                  ? "Permanent facility linked"
                  : option.latestAttendanceType === "locum_outreach"
                  ? "Outreach / locum recorded"
                  : option.membershipStatus === "suspended" || option.membershipStatus === "ended"
                    ? "Administrator review required"
                    : "Not linked yet";
              return (
                <div key={option.institutionId} className="flex flex-col gap-3 rounded-lg border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium"><Building2 className="h-4 w-4 shrink-0 text-blue-600" />{option.institutionName}</p>
                    <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5 shrink-0" />{option.department || "Department recorded in CPD"}</p>
                    <Badge variant={isLinked ? "default" : option.latestAttendanceType === "locum_outreach" ? "outline" : "secondary"} className="mt-2">{stateLabel}</Badge>
                  </div>
                  {isLinked ? (
                    <span className="text-xs text-muted-foreground">General staff membership active · {option.latestAttendanceType === "locum_outreach" ? "secondary facility" : "primary facility"}</span>
                  ) : option.canConfirmPermanent ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full sm:w-auto"
                      disabled={confirmFacilityMutation.isPending}
                      onClick={() => confirmFacilityMutation.mutate({ institutionId: option.institutionId })}
                    >
                      <Link2 className="mr-2 h-4 w-4" />Confirm permanent facility
                    </Button>
                  ) : (
                    <span className="text-xs text-amber-700 dark:text-amber-300">Contact this institution administrator</span>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      </div>

      {selectedRecord && (
        <CpdClaimDialog
          open={claimDialogOpen}
          onOpenChange={setClaimDialogOpen}
          attendeeId={selectedRecord.attendeeId}
          eventId={selectedRecord.eventId}
          eventName={selectedRecord.eventName}
          cpdCode={selectedRecord.cpdCode}
          userEmail={user.email || ""}
          approvingCouncil={selectedRecord.approvingCouncil}
          cpdPoints={selectedRecord.cpdPoints}
          claimByDate={selectedRecord.claimByDate}
        />
      )}
    </div>
  );
}
