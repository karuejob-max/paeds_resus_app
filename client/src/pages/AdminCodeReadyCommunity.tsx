import { useState } from "react";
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
export default function AdminCodeReadyCommunity() {
  const programmes = trpc.community.adminListProgrammes.useQuery();
  const [programmeId, setProgrammeId] = useState<number | undefined>();
  const sessions = trpc.community.adminListSessions.useQuery({ programmeId });
  const registrations = trpc.community.adminListRegistrations.useQuery({});
  const analytics = trpc.community.adminAnalytics.useQuery({});
  const createProgramme = trpc.community.adminCreateProgramme.useMutation({
    onSuccess: () => programmes.refetch(),
  });
  const materialize = trpc.community.adminMaterialize.useMutation({
    onSuccess: () => sessions.refetch(),
  });
  const meet = trpc.community.adminUpdateMeet.useMutation({
    onSuccess: () => sessions.refetch(),
  });
  const attendance = trpc.community.adminSetAttendance.useMutation({
    onSuccess: () => registrations.refetch(),
  });
  const exportQuery = trpc.community.adminExport.useQuery(
    {},
    { enabled: false }
  );
  const [newProgramme, setNewProgramme] = useState({
    slug: "code-ready-community-2026",
    name: "National Code Ready Simulation Community",
    startsOn: "2026-12-28",
    endsOn: "2027-01-27",
  });
  const [meetUrls, setMeetUrls] = useState<Record<number, string>>({});
  const selectedProgramme = programmes.data?.find(p => p.id === programmeId);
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
              <Input
                placeholder="Programme name"
                value={newProgramme.name}
                onChange={e =>
                  setNewProgramme({ ...newProgramme, name: e.target.value })
                }
              />
              <Input
                placeholder="Stable slug"
                value={newProgramme.slug}
                onChange={e =>
                  setNewProgramme({ ...newProgramme, slug: e.target.value })
                }
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="date"
                  value={newProgramme.startsOn}
                  onChange={e =>
                    setNewProgramme({
                      ...newProgramme,
                      startsOn: e.target.value,
                    })
                  }
                />
                <Input
                  type="date"
                  value={newProgramme.endsOn}
                  onChange={e =>
                    setNewProgramme({ ...newProgramme, endsOn: e.target.value })
                  }
                />
              </div>
              <Button
                className="w-full"
                disabled={createProgramme.isPending}
                onClick={() =>
                  createProgramme.mutate({
                    ...newProgramme,
                    status: "published",
                    recurrenceFrequency: "weekly",
                    recurrenceWeekday: 1,
                    recurrenceInterval: 1,
                    description:
                      "Free live paediatric emergency simulations for healthcare professionals across Kenya.",
                  })
                }
              >
                <Plus className="mr-2 h-4 w-4" />
                Create and publish
              </Button>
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
                {selectedProgramme ? (
                  <Button
                    size="sm"
                    onClick={async () => {
                      const range = {
                        programmeId: selectedProgramme.id,
                        from: new Date(
                          `${selectedProgramme.startsOn}T00:00:00`
                        ),
                        until: new Date(`${selectedProgramme.endsOn}T23:59:59`),
                        startsHour: 17,
                        durationMinutes: 60,
                      };
                      await Promise.all(
                        [1, 2, 3].map(weekday =>
                          materialize.mutateAsync({ ...range, weekday })
                        )
                      );
                      await sessions.refetch();
                    }}
                    disabled={materialize.isPending}
                  >
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Materialize Mon–Wed
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {sessions.data?.map(row => (
                <div key={row.session.id} className="rounded-xl border p-4">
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
                </div>
              ))}
              {!sessions.data?.length ? (
                <p className="text-sm text-muted-foreground">
                  Select a programme to see materialized sessions.
                </p>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Attendance desk</CardTitle>
              <CardDescription>
                <Users className="mr-1 inline h-4 w-4" />
                Mark checked-in, attended, no-show, or cancelled. Attendance is
                separate from registration.
              </CardDescription>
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
          </Card>
        </div>
      </div>
    </div>
  );
}
