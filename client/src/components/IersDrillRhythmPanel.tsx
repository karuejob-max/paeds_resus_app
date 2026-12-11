import { useState } from "react";
import { CalendarClock, PauseCircle, PlayCircle, Repeat } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

const SCENARIOS = [
  ["code_blue", "Code Blue"],
  ["code_yellow", "Code Yellow"],
  ["neonatal", "Neonatal emergency"],
  ["sepsis", "Sepsis"],
  ["anaphylaxis", "Anaphylaxis"],
  ["trauma", "Trauma"],
  ["other", "Other"],
] as const;

const CADENCES = [
  ["weekly", "Weekly"],
  ["fortnightly", "Every 2 weeks"],
  ["monthly", "Monthly"],
  ["quarterly", "Every 3 months"],
] as const;

type Scenario = (typeof SCENARIOS)[number][0];
type Cadence = (typeof CADENCES)[number][0];

const STATUS_TEXT: Record<string, { label: string; className: string }> = {
  overdue: { label: "Overdue", className: "border-red-300 bg-red-50 text-red-800" },
  due_soon: { label: "Due this week", className: "border-amber-300 bg-amber-50 text-amber-900" },
  on_track: { label: "On track", className: "border-emerald-300 bg-emerald-50 text-emerald-800" },
  no_open_drill: { label: "No drill booked", className: "border-amber-300 bg-amber-50 text-amber-900" },
  paused: { label: "Paused", className: "border-slate-300 bg-slate-50 text-slate-700" },
};

function scenarioText(value: string) {
  return SCENARIOS.find(([key]) => key === value)?.[1] ?? value;
}

function cadenceText(value: string) {
  return CADENCES.find(([key]) => key === value)?.[1] ?? value;
}

/**
 * Drill programme: a standing drill rhythm per unit and scenario. Each rhythm
 * keeps one drill booked; completing or cancelling it books the next one.
 */
export function IersDrillRhythmPanel({ institutionId }: { institutionId: number }) {
  const utils = trpc.useUtils();
  const schedulesQuery = trpc.iers.listDrillSchedules.useQuery({ institutionId }, { staleTime: 15_000, retry: 1 });
  const [departmentId, setDepartmentId] = useState<string>("");
  const [scenarioType, setScenarioType] = useState<Scenario>("code_blue");
  const [cadence, setCadence] = useState<Cadence>("monthly");
  const [firstDueAt, setFirstDueAt] = useState("");
  const [safetyAcknowledged, setSafetyAcknowledged] = useState(false);

  const refresh = async () => {
    await utils.iers.listDrillSchedules.invalidate({ institutionId });
    await utils.iers.listDrills.invalidate({ institutionId });
    await utils.iers.getPilotReadiness.invalidate({ institutionId });
  };
  const createSchedule = trpc.iers.createDrillSchedule.useMutation({
    onSuccess: async () => {
      toast.success("Drill rhythm set. The first drill is booked.");
      setFirstDueAt("");
      setSafetyAcknowledged(false);
      await refresh();
    },
    onError: (error) => toast.error(error.message || "Could not set the drill rhythm."),
  });
  const setActive = trpc.iers.setDrillScheduleActive.useMutation({
    onSuccess: async (_result, variables) => {
      toast.success(variables.isActive ? "Drill rhythm resumed and the next drill is booked." : "Drill rhythm paused.");
      await refresh();
    },
    onError: (error) => toast.error(error.message || "Could not change the drill rhythm."),
  });

  const departments = schedulesQuery.data?.departments ?? [];
  const schedules = schedulesQuery.data?.schedules ?? [];
  const summary = schedulesQuery.data?.summary;

  const submit = () => {
    if (!departmentId || !firstDueAt) { toast.error("Choose a unit and when the first drill is due."); return; }
    if (!safetyAcknowledged) { toast.error("Confirm NOT A REAL EMERGENCY and no patient identifiers first."); return; }
    createSchedule.mutate({
      institutionId,
      facilityDepartmentId: Number(departmentId),
      scenarioType,
      cadence,
      firstDueAt: new Date(firstDueAt),
      isNotRealEmergency: true,
      noPatientIdentifiers: true,
    });
  };

  return (
    <Card className="border-violet-200">
      <CardHeader className="bg-violet-50 border-b border-violet-100 pb-3">
        <CardTitle className="min-w-0 flex flex-wrap items-center gap-2 break-words text-violet-900 text-base"><Repeat className="h-5 w-5" /> Drill programme</CardTitle>
        <CardDescription className="text-violet-800/80">Set how often each unit drills each scenario. One drill stays booked per rhythm, and the next is booked when it is completed or cancelled.</CardDescription>
      </CardHeader>
      <CardContent className="p-4 space-y-5">
        {summary && summary.active > 0 && (
          <p className="text-sm" role="status">
            <strong>{summary.active}</strong> active {summary.active === 1 ? "rhythm" : "rhythms"}
            {summary.overdue > 0 && <> · <strong className="text-red-800">{summary.overdue} overdue</strong></>}
            {summary.dueSoon > 0 && <> · {summary.dueSoon} due this week</>}
          </p>
        )}

        {schedulesQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading drill programme…</p>
        ) : schedules.length ? (
          <div className="space-y-2">
            {schedules.map((schedule) => {
              const status = STATUS_TEXT[schedule.status] ?? STATUS_TEXT.on_track;
              return (
                <div key={schedule.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm break-words">{schedule.departmentName} · {scenarioText(schedule.scenarioType)}</p>
                    <p className="text-xs text-slate-600 mt-1">
                      {cadenceText(schedule.cadence)} · target {Math.round(schedule.targetResponseSeconds / 60 * 10) / 10} min
                      {schedule.openDrill && schedule.isActive && <> · next drill {new Date(schedule.openDrill.scheduledAt).toLocaleString()}</>}
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      {schedule.completedCount} completed{schedule.cancelledCount ? ` · ${schedule.cancelledCount} cancelled` : ""}
                      {schedule.lastCompletedAt && <> · last {new Date(schedule.lastCompletedAt).toLocaleDateString()}</>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={status.className}>{status.label}</Badge>
                    {schedule.isActive ? (
                      <Button size="sm" variant="outline" disabled={setActive.isPending} onClick={() => setActive.mutate({ institutionId, scheduleId: schedule.id, isActive: false })}><PauseCircle className="h-4 w-4 mr-1" />Pause</Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled={setActive.isPending} onClick={() => setActive.mutate({ institutionId, scheduleId: schedule.id, isActive: true })}><PlayCircle className="h-4 w-4 mr-1" />Resume</Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No drill rhythm yet. Add one below so every unit drills on a regular schedule.</div>
        )}

        <div className="space-y-4 border-t pt-4">
          <p className="text-sm font-semibold flex items-center gap-2"><CalendarClock className="h-4 w-4" /> Add a drill rhythm</p>
          {departments.length === 0 && !schedulesQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Confirm the facility departments in Administration first. Each rhythm belongs to one unit.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="iers-rhythm-unit">Unit</Label>
                  <select id="iers-rhythm-unit" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                    <option value="">Choose a unit</option>
                    {departments.map((department) => <option key={department.id} value={department.id}>{department.departmentName}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="iers-rhythm-scenario">Scenario</Label>
                  <select id="iers-rhythm-scenario" value={scenarioType} onChange={(event) => setScenarioType(event.target.value as Scenario)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                    {SCENARIOS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="iers-rhythm-cadence">How often</Label>
                  <select id="iers-rhythm-cadence" value={cadence} onChange={(event) => setCadence(event.target.value as Cadence)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                    {CADENCES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="iers-rhythm-first">First drill due</Label>
                  <Input id="iers-rhythm-first" type="datetime-local" value={firstDueAt} onChange={(event) => setFirstDueAt(event.target.value)} />
                </div>
              </div>
              <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={safetyAcknowledged} onChange={(event) => setSafetyAcknowledged(event.target.checked)} />
                <span>Every drill in this rhythm is <strong>NOT A REAL EMERGENCY</strong>, contains no patient identifiers, and will not be used to request emergency help.</span>
              </label>
              <Button className="bg-violet-700 hover:bg-violet-800 text-white" onClick={submit} disabled={createSchedule.isPending || !safetyAcknowledged}><Repeat className="h-4 w-4 mr-2" />Set drill rhythm</Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
