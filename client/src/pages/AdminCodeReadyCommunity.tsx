import { useEffect, useState } from "react";
import { Download, Link2, Plus, RefreshCw, Users } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

const dt = (value: Date | string | null | undefined) =>
  value
    ? new Intl.DateTimeFormat("en-KE", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Nairobi",
      }).format(new Date(value))
    : "—";
const APPROVED_CALENDAR_ID = "0f2e5c83a5ca97a24ef90950ced1a6a3fdb7fc3b512dc8c67a8857e415c739bb@group.calendar.google.com";
export default function AdminCodeReadyCommunity() {
  const programmes = trpc.community.adminListProgrammes.useQuery();
  const [programmeId, setProgrammeId] = useState<number | undefined>();
  const sessions = trpc.community.adminListSessions.useQuery({ programmeId });
  const mappingRows = trpc.community.adminListCalendarMappings.useQuery();
  const registrations = trpc.community.adminListRegistrations.useQuery({});
  const invitations = trpc.community.adminListInvitationDeliveries.useQuery({});
  const analytics = trpc.community.adminAnalytics.useQuery({});
  useEffect(() => {
    if (programmeId != null || !programmes.data?.length) return;
    const preferred =
      programmes.data.find(p => p.slug === "code-ready-community-2026-2027") ??
      programmes.data.find(p => p.status === "draft") ??
      programmes.data[0];
    setProgrammeId(preferred.id);
  }, [programmeId, programmes.data]);
  const selectedProgramme = programmes.data?.find(p => p.id === programmeId);
  const createProgramme = trpc.community.adminCreateActivationDraft.useMutation({
    onSuccess: result => {
      setProgrammeId(result.id);
      programmes.refetch();
    },
  });
  const duplicateProgramme = trpc.community.adminDuplicateProgrammeDraft.useMutation({
    onSuccess: result => {
      setProgrammeId(result.id);
      void programmes.refetch();
      void sessions.refetch();
      void readiness.refetch();
    },
  });
  const readiness = trpc.community.adminProgrammeActivationReadiness.useQuery(
    { programmeId: programmeId! },
    { enabled: Boolean(programmeId) && selectedProgramme?.status === "draft" }
  );
  const prepareActivation = trpc.community.adminPrepareActivation.useMutation({
    onSuccess: () => {
      sessions.refetch();
      readiness.refetch();
    },
  });
  const publish = trpc.community.adminPublishProgramme.useMutation({
    onSuccess: async () => {
      await programmes.refetch();
      await sessions.refetch();
      await readiness.refetch();
    },
  });
  const meet = trpc.community.adminUpdateMeet.useMutation({
    onSuccess: () => sessions.refetch(),
  });
  const attendance = trpc.community.adminSetAttendance.useMutation({
    onSuccess: () => registrations.refetch(),
  });
  const issueCertificates = trpc.community.adminIssueAttendanceCertificates.useMutation({
    onSuccess: () => registrations.refetch(),
  });
  const retryInvitation = trpc.community.adminRetryInvitation.useMutation({
    onSuccess: () => invitations.refetch(),
  });
  const resolveInvitation = trpc.community.adminResolveInvitation.useMutation({
    onSuccess: () => invitations.refetch(),
  });
  const exportQuery = trpc.community.adminExport.useQuery(
    {},
    { enabled: false }
  );
  const [meetUrls, setMeetUrls] = useState<Record<number, string>>({});
  const [duplicateStartsOn, setDuplicateStartsOn] = useState("");
  const [duplicateName, setDuplicateName] = useState("");
  const [calendarMappings, setCalendarMappings] = useState<Record<number, { eventId: string; meetCode: string }>>({});
  const setCalendarMapping = trpc.community.adminSetCalendarMapping.useMutation();
  const verifyCalendarMapping = trpc.community.adminVerifyCalendarMapping.useMutation({
    onSuccess: async () => {
      await mappingRows.refetch();
      await readiness.refetch();
    },
  });
  const download = async () => {
    const result = await exportQuery.refetch();
    if (result.data) {
      const blob = new Blob([result.data.csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.data.filename;
      a.click();
      URL.revokeObjectURL(url);
    }
  };
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="outline">Platform Admin</Badge>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">
            Simulation Programme Control Centre
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Operate the national community without code changes. Historical
            sessions remain independent of recurrence changes.
          </p>
        </div>
        <Button variant="outline" onClick={download}>
          <Download className="mr-2 h-4 w-4" />
          Export registrations
        </Button>
      </header>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Participant progression analytics</CardTitle>
          <CardDescription>
            Default window: last 90 days. Paid conversion is counted only for
            explicitly claimed user identities. Unresolved and unlinked records
            remain visible rather than being counted as zero conversions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ["Linked participants", analytics.data?.coverage.linkedCommunityParticipants ?? 0],
              ["Unclaimed registrations", analytics.data?.coverage.unclaimedRegistrations ?? 0],
              ["Unlinked paid learners", analytics.data?.coverage.unlinkedPaidLearners ?? 0],
              ["Unresolved cadres", analytics.data?.coverage.unresolvedClassifications ?? 0],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 text-xl font-semibold">{value}</p>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="p-3">Canonical cadre</th>
                  <th className="p-3">Registrations</th>
                  <th className="p-3">Attendees</th>
                  <th className="p-3">Interest</th>
                  <th className="p-3">Paid ≤90d</th>
                  <th className="p-3">Completed</th>
                </tr>
              </thead>
              <tbody>
                {analytics.data?.rows.map(row => (
                  <tr key={row.groupLabel} className="border-t">
                    <td className="p-3 font-medium">
                      {row.groupLabel === "__unresolved__"
                        ? "Unresolved legacy classification"
                        : row.groupLabel}
                    </td>
                    <td className="p-3">{row.registrations}</td>
                    <td className="p-3">{row.uniqueAttendees}</td>
                    <td className="p-3">{row.interestedParticipants}</td>
                    <td className="p-3">{row.paidWithin90Days}</td>
                    <td className="p-3">{row.completedTraining}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Programmes</CardTitle>
            <CardDescription>
              Publish or pause a programme, then materialize its sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {programmes.data?.map(p => (
              <button
                type="button"
                key={p.id}
                onClick={() => setProgrammeId(p.id)}
                className={`w-full rounded-lg border p-3 text-left ${programmeId === p.id ? "border-primary bg-primary/5" : ""}`}
              >
                <div className="flex justify-between gap-3">
                  <span className="font-medium">{p.name}</span>
                  <Badge
                    variant={p.status === "published" ? "default" : "outline"}
                  >
                    {p.status}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {String(p.startsOn || "No start")} →{" "}
                  {String(p.endsOn || "Open-ended")} · {p.timezone}
                </p>
              </button>
            ))}
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm font-medium">Create programme</p>
              <p className="rounded-lg bg-muted/50 p-3 text-sm">
                The approved programme metadata and 15-session manifest are fixed on the server. This control creates only a private draft.
              </p>
              <Button
                className="w-full"
                disabled={createProgramme.isPending}
                onClick={() =>
                  createProgramme.mutate()
                }
              >
                <Plus className="mr-2 h-4 w-4" />
                Create private draft
              </Button>
            </div>
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm font-medium">Start the next cycle</p>
              <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-950 dark:bg-sky-950/20 dark:text-sky-100">
                Duplicate the selected programme into a private draft with the same topics and spacing. Meet links and Calendar mappings are intentionally not copied.
              </p>
              <Label htmlFor="duplicate-starts-on">New cycle start date</Label>
              <Input id="duplicate-starts-on" type="date" value={duplicateStartsOn} onChange={event => setDuplicateStartsOn(event.target.value)} />
              <Input placeholder="Optional cycle name" value={duplicateName} onChange={event => setDuplicateName(event.target.value)} />
              <Button
                className="w-full"
                variant="outline"
                disabled={!selectedProgramme || !duplicateStartsOn || duplicateProgramme.isPending}
                onClick={() => {
                  if (!selectedProgramme || !duplicateStartsOn) return;
                  duplicateProgramme.mutate({ sourceProgrammeId: selectedProgramme.id, startsOn: duplicateStartsOn, name: duplicateName.trim() || undefined });
                }}
              >
                {duplicateProgramme.isPending ? "Creating draft…" : "Duplicate selected cycle"}
              </Button>
              {duplicateProgramme.error ? <p className="text-sm text-destructive">{duplicateProgramme.error.message}</p> : null}
            </div>
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">
                    Session operations
                  </CardTitle>
                  <CardDescription>
                    {selectedProgramme
                      ? selectedProgramme.name
                      : "Select a programme"}
                  </CardDescription>
                </div>
                {selectedProgramme?.status === "draft" && selectedProgramme.slug === "code-ready-community-2026-2027" ? (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await prepareActivation.mutateAsync({ programmeId: selectedProgramme.id });
                      await readiness.refetch();
                    }}
                    disabled={prepareActivation.isPending}
                  >
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Prepare approved sessions
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {sessions.data?.map(row => (
                <div key={row.session.id} className="rounded-xl border p-4">
                  {(() => {
                    const currentMapping = mappingRows.data?.find(
                      mapping => mapping.sessionId === row.session.id
                    );
                    const draftMapping = calendarMappings[row.session.id];
                    const eventId = draftMapping?.eventId ?? currentMapping?.calendarEventId ?? "";
                    const meetCode = draftMapping?.meetCode ?? currentMapping?.expectedMeetCode ?? "";
                    return (
                      <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">
                        {row.session.topic || row.programmeName}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {dt(row.session.startsAt)} · {row.session.status}
                      </p>
                    </div>
                    <Badge
                      variant={row.session.meetUrl ? "default" : "outline"}
                    >
                      {row.session.meetUrl ? "Meet linked" : "Meet pending"}
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Input
                      className="min-w-[240px] flex-1"
                      placeholder="Paste the real Google Meet URL"
                      value={
                        meetUrls[row.session.id] ?? row.session.meetUrl ?? ""
                      }
                      onChange={e =>
                        setMeetUrls({
                          ...meetUrls,
                          [row.session.id]: e.target.value,
                        })
                      }
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={meet.isPending || !meetUrls[row.session.id]}
                      onClick={() =>
                        meet.mutate({
                          sessionId: row.session.id,
                          meetUrl: meetUrls[row.session.id],
                          reason: "Admin control centre update",
                        })
                      }
                    >
                      <Link2 className="mr-2 h-4 w-4" />
                      Save Meet link
                    </Button>
                  </div>
                  <div className="mt-3 rounded-lg border border-dashed p-3">
                    <Label className="text-xs">Authoritative Google Calendar mapping</Label>
                    <p className="mb-2 text-xs text-muted-foreground">Enter the exact event ID from Google Calendar and verify it before publication.</p>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        className="min-w-[220px] flex-1"
                        placeholder="Google Calendar event ID"
                        value={eventId}
                        onChange={e => setCalendarMappings({ ...calendarMappings, [row.session.id]: { eventId: e.target.value, meetCode } })}
                      />
                      <Input
                        className="min-w-[160px]"
                        placeholder="Meet code"
                        value={meetCode}
                        onChange={e => setCalendarMappings({ ...calendarMappings, [row.session.id]: { eventId, meetCode: e.target.value } })}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={setCalendarMapping.isPending || verifyCalendarMapping.isPending || !eventId || !meetCode}
                        onClick={async () => {
                          const created = await setCalendarMapping.mutateAsync({
                            sessionId: row.session.id,
                            calendarId: APPROVED_CALENDAR_ID,
                            calendarEventId: eventId,
                            expectedMeetCode: meetCode,
                            reason: "Code Ready Community launch mapping",
                          });
                          await verifyCalendarMapping.mutateAsync({ mappingId: created.mappingId });
                        }}
                      >
                        Verify Calendar event
                      </Button>
                    </div>
                    {currentMapping ? (
                      <p className={`mt-2 text-xs ${currentMapping.verificationStatus === "verified" ? "text-emerald-700" : "text-destructive"}`}>
                        Mapping status: {currentMapping.verificationStatus}
                        {currentMapping.lastErrorMessageRedacted ? ` — ${currentMapping.lastErrorMessageRedacted}` : ""}
                      </p>
                    ) : null}
                    {verifyCalendarMapping.error ? (
                      <p className="mt-2 text-xs text-destructive">
                        Verification failed: {verifyCalendarMapping.error.message}
                      </p>
                    ) : null}
                  </div>
                      </>
                    );
                  })()}
                </div>
              ))}
              {!sessions.data?.length ? (
                <p className="text-sm text-muted-foreground">
                  Select a programme to see materialized sessions.
                </p>
              ) : null}
            </CardContent>
          </Card>
          {selectedProgramme?.status === "draft" ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Publication readiness</CardTitle>
                <CardDescription>
                  Server validation is authoritative. Published Meet URLs are publicly visible and are not registration-gated.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {readiness.data?.blockers.length ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">
                    {readiness.data.blockers.map(blocker => <li key={blocker}>{blocker}</li>)}
                  </ul>
                ) : readiness.data ? (
                  <p className="text-sm text-emerald-700">All {readiness.data.actualSessionCount} sessions and unique Meet links pass server validation.</p>
                ) : (
                  <p className="text-sm text-muted-foreground">Prepare the approved sessions, save all Meet links, then run readiness validation.</p>
                )}
                <Button
                  className="w-full"
                  disabled={!readiness.data?.canPublish || publish.isPending}
                  onClick={() => {
                    if (!readiness.data?.canPublish || !readiness.data.fingerprint) return;
                    if (!window.confirm(`I confirm that all ${readiness.data.actualSessionCount} sessions are complete, each has a unique Meet link, and I authorize public publication. Meet URLs will be publicly visible.`)) return;
                    publish.mutate({ programmeId: selectedProgramme.id, confirmation: true, fingerprint: readiness.data.fingerprint });
                  }}
                >
                  Publish after explicit confirmation
                </Button>
                {publish.error ? <p className="text-sm text-destructive">{publish.error.message}</p> : null}
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Attendance desk</CardTitle>
              <CardDescription>
                <Users className="mr-1 inline h-4 w-4" />
                Mark checked-in, attended, no-show, or cancelled. Attendance is
                separate from registration.
              </CardDescription>
              {selectedProgramme && sessions.data?.some(row => row.session.status === "completed") ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={issueCertificates.isPending}
                  onClick={() => {
                    const completed = sessions.data?.find(row => row.session.status === "completed");
                    if (completed) issueCertificates.mutate({ sessionId: completed.session.id, cpdPoints: "1.0" });
                  }}
                >
                  {issueCertificates.isPending ? "Issuing…" : "Issue certificates for completed session"}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2">
              {registrations.data?.slice(0, 20).map(row => (
                <div
                  key={row.registration.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{row.registration.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.registration.professionalCategory} ·{" "}
                      {row.registration.county} · current:{" "}
                      {row.attendance?.state || "registered"}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    {["checked_in", "attended", "no_show"].map(state => (
                      <Button
                        key={state}
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          attendance.mutate({
                            registrationId: row.registration.id,
                            state: state as
                              | "checked_in"
                              | "attended"
                              | "no_show",
                          })
                        }
                      >
                        {state.replace("_", " ")}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
              {!registrations.data?.length ? (
                <p className="text-sm text-muted-foreground">
                  No registrations yet.
                </p>
              ) : null}
            </CardContent>
            {issueCertificates.data ? (
              <p className="px-6 pb-4 text-sm text-emerald-700">
                Issued {issueCertificates.data.issued} certificate(s); emailed {issueCertificates.data.emailed} participant(s). Platform CPD points: 1.0 per attended session.
              </p>
            ) : null}
            {issueCertificates.error ? <p className="px-6 pb-4 text-sm text-destructive">{issueCertificates.error.message}</p> : null}
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Calendar invitation delivery</CardTitle>
              <CardDescription>
                Calendar acceptance is tracked separately from attendance. Ambiguous provider outcomes are blocked for manual review and are never blindly retried.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {invitations.data?.map(delivery => (
                <div key={delivery.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                  <div>
                    <p className="font-medium">Registration #{delivery.registrationId} · session #{delivery.sessionId}</p>
                    <p className="text-xs text-muted-foreground">Generation {delivery.deliveryGeneration} · updated {dt(delivery.updatedAt)}</p>
                    {delivery.lastErrorMessageRedacted ? <p className="text-xs text-destructive">{delivery.lastErrorMessageRedacted}</p> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={delivery.status === "invited" || delivery.status === "confirmed_by_readback" ? "default" : delivery.status === "blocked_manual_review" ? "destructive" : "outline"}>{delivery.status}</Badge>
                    {delivery.status === "failed_retryable" ? <Button size="sm" variant="outline" onClick={() => retryInvitation.mutate({ deliveryId: delivery.id })}>Retry</Button> : null}
                    {delivery.status === "blocked_manual_review" ? <>
                      <Button size="sm" variant="outline" onClick={() => resolveInvitation.mutate({ deliveryId: delivery.id, resolution: "confirmed_by_readback", reason: "Admin confirmed provider readback." })}>Confirm readback</Button>
                      <Button size="sm" variant="outline" onClick={() => resolveInvitation.mutate({ deliveryId: delivery.id, resolution: "failed_permanent", reason: "Admin marked provider operation permanently failed." })}>Mark failed</Button>
                    </> : null}
                  </div>
                </div>
              ))}
              {!invitations.data?.length ? <p className="text-sm text-muted-foreground">No invitation deliveries recorded.</p> : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
