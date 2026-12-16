import { useState } from "react";
import { CalendarPlus, CheckCircle2, ClipboardCheck, PlayCircle, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { IersDrillRhythmPanel } from "@/components/IersDrillRhythmPanel";
import { IersResponseTrendsPanel } from "@/components/IersResponseTrendsPanel";
import { EMPTY_DEBRIEF, IersDebriefFields, toStructuredDebrief, type DebriefDraft } from "@/components/IersDebriefFields";

const SCENARIOS = [
  ["code_blue", "Code Blue"],
  ["code_yellow", "Code Yellow"],
  ["neonatal", "Neonatal emergency"],
  ["sepsis", "Sepsis"],
  ["anaphylaxis", "Anaphylaxis"],
  ["trauma", "Trauma"],
  ["other", "Other"],
] as const;

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function IersDrillPanel({ institutionId }: { institutionId: number }) {
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const ownersQuery = trpc.iers.listActionOwners.useQuery({ institutionId }, { staleTime: 60_000, retry: 1 });
  const [title, setTitle] = useState("");
  const [scenarioType, setScenarioType] = useState<(typeof SCENARIOS)[number][0]>("code_blue");
  const [scheduledAt, setScheduledAt] = useState("");
  const [safetyAcknowledged, setSafetyAcknowledged] = useState(false);
  const [departmentId, setDepartmentId] = useState("");
  // Same unit list the drill rhythms use: a Departmental Head or Deputy sees only their own units and must pick one.
  const unitsQuery = trpc.iers.listDrillSchedules.useQuery({ institutionId }, { staleTime: 15_000, retry: 1 });
  const units = unitsQuery.data?.departments ?? [];
  const unitRequired = unitsQuery.data?.scope === "department";
  const [debriefByDrill, setDebriefByDrill] = useState<Record<number, { note: string; lessons: string }>>({});
  const [structuredByDrill, setStructuredByDrill] = useState<Record<number, DebriefDraft>>({});
  const drillsQuery = trpc.iers.listDrills.useQuery({ institutionId, limit: 20 }, { staleTime: 15_000, retry: 1 });
  const pilotReadiness = trpc.iers.getPilotReadiness.useQuery({ institutionId }, { staleTime: 10_000, retry: 1 });
  const createDrill = trpc.iers.createDrill.useMutation({ onSuccess: async () => { setTitle(""); setScheduledAt(""); setSafetyAcknowledged(false); toast.success("IERS drill scheduled."); await utils.iers.listDrills.invalidate({ institutionId }); await utils.iers.getPilotReadiness.invalidate({ institutionId }); }, onError: (error) => toast.error(error.message || "Could not schedule drill.") });
  const startDrill = trpc.iers.startDrill.useMutation({ onSuccess: async () => { toast.success("Drill started."); await utils.iers.listDrills.invalidate({ institutionId }); await utils.iers.getPilotReadiness.invalidate({ institutionId }); }, onError: (error) => toast.error(error.message || "Could not start drill.") });
  const submitDebrief = trpc.iers.submitDrillDebrief.useMutation({ onSuccess: async (result) => { toast.success((result.nextDrill ? "Next drill in this rhythm booked. " : "") + (result.actionsCreated ? `Drill debrief saved. ${result.actionsCreated === 1 ? "1 action item" : `${result.actionsCreated} action items`} created.` : "Drill debrief saved as IERS evidence.")); await utils.iers.listActions.invalidate({ institutionId }); await utils.iers.listDrills.invalidate({ institutionId }); await utils.iers.listDrillSchedules.invalidate({ institutionId }); await utils.iers.getResponseTrends.invalidate(); await utils.iers.listEvidence.invalidate({ institutionId }); await utils.iers.getEvidenceScorecard.invalidate({ institutionId }); await utils.iers.getPilotReadiness.invalidate({ institutionId }); }, onError: (error) => toast.error(error.message || "Could not submit drill debrief.") });

  const schedule = () => {
    if (title.trim().length < 3 || !scheduledAt) { toast.error("Enter a drill title and scheduled time."); return; }
    if (!safetyAcknowledged) { toast.error("Confirm NOT A REAL EMERGENCY and no patient identifiers before scheduling."); return; }
    if (unitRequired && !departmentId) { toast.error("Choose the unit this drill tests."); return; }
    createDrill.mutate({ institutionId, title: title.trim(), scenarioType, scheduledAt: new Date(scheduledAt), targetResponseSeconds: 180, ...(departmentId ? { facilityDepartmentId: Number(departmentId) } : {}), isNotRealEmergency: true, noPatientIdentifiers: true });
  };

  return (
    <div className="space-y-6">
      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader className="pb-3"><CardTitle className="min-w-0 flex flex-wrap items-center gap-2 break-words text-amber-950 text-base"><ShieldCheck className="h-5 w-5" /> Pilot preflight</CardTitle><CardDescription className="text-amber-900/80">This checklist prevents an unlinked, unreviewed, or mislabelled drill from being presented as IERS readiness.</CardDescription></CardHeader>
        <CardContent className="p-4 space-y-3">
          {pilotReadiness.isLoading ? <p className="text-sm text-muted-foreground">Checking pilot gates…</p> : pilotReadiness.data?.gates.map((gate) => <div key={gate.key} className="flex items-start gap-2 text-sm"><span aria-hidden="true" className={gate.passed ? "text-emerald-700" : "text-amber-700"}>{gate.passed ? "✓" : "○"}</span><div><p className="font-medium">{gate.label}</p><p className="text-xs text-muted-foreground">{gate.detail}</p></div></div>)}
          {pilotReadiness.data && <p className="border-t pt-3 text-sm font-semibold">{pilotReadiness.data.readyForPilotAcceptance ? "Ready for pilot acceptance review" : "Pilot acceptance remains blocked until every gate passes"}</p>}
        </CardContent>
      </Card>
      <IersResponseTrendsPanel institutionId={institutionId} />
      <IersDrillRhythmPanel institutionId={institutionId} />
      <Card className="border-violet-200">
        <CardHeader className="bg-violet-50 border-b border-violet-100 pb-3"><CardTitle className="min-w-0 flex flex-wrap items-center gap-2 break-words text-violet-900 text-base"><CalendarPlus className="h-5 w-5" /> Schedule a one-off drill</CardTitle><CardDescription className="text-violet-800/80">Use drills to test activation, provider participation, response timing, and debrief—not to create patient records.</CardDescription></CardHeader>
        <CardContent className="p-4 space-y-4"><div className="grid gap-4 sm:grid-cols-3"><div className="space-y-2 sm:col-span-2"><Label htmlFor="iers-drill-title">Drill title</Label><Input id="iers-drill-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Night shift paediatric code response" /></div><div className="space-y-2"><Label>Scenario</Label><select value={scenarioType} onChange={(event) => setScenarioType(event.target.value as typeof scenarioType)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{SCENARIOS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div><div className="space-y-2"><Label htmlFor="iers-drill-scheduled">Scheduled time</Label><Input id="iers-drill-scheduled" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></div><div className="space-y-2"><Label htmlFor="iers-drill-unit">Unit{unitRequired ? "" : " (optional)"}</Label><select id="iers-drill-unit" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">{unitRequired ? "Choose your unit" : "Whole hospital"}</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.departmentName}</option>)}</select></div></div><label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={safetyAcknowledged} onChange={(event) => setSafetyAcknowledged(event.target.checked)} /><span>I confirm this is <strong>NOT A REAL EMERGENCY</strong>, contains no patient identifiers, and will not be used to request emergency help.</span></label><Button className="bg-violet-700 hover:bg-violet-800 text-white" onClick={schedule} disabled={createDrill.isPending || !safetyAcknowledged}><CalendarPlus className="h-4 w-4 mr-2" />Schedule drill</Button></CardContent>
      </Card>

      <Card><CardHeader className="pb-3"><CardTitle className="min-w-0 flex flex-wrap items-center gap-2 text-base"><ClipboardCheck className="h-5 w-5 shrink-0 text-violet-700" /> <span className="break-words">Drill register</span></CardTitle><CardDescription>Every completed drill produces reviewable activation evidence.</CardDescription></CardHeader><CardContent className="p-4 space-y-3">{drillsQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading drills…</p> : drillsQuery.data?.length ? drillsQuery.data.map((drill) => { const debrief = debriefByDrill[drill.id] ?? { note: "", lessons: "" }; return <div key={drill.id} className="rounded-lg border p-3 space-y-3"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-sm">{drill.title}</p><p className="text-xs text-slate-600 mt-1">{label(drill.scenarioType)} · {new Date(drill.scheduledAt).toLocaleString()}</p><p className="text-xs font-medium text-amber-800 mt-1">{drill.isSimulation ? drill.simulationLabel : "Legacy drill — safety attestation required"}</p></div><Badge variant="outline">{label(drill.status)}</Badge></div>{drill.status === "planned" && <Button size="sm" variant="outline" disabled={startDrill.isPending} onClick={() => startDrill.mutate({ institutionId, drillId: drill.id })}><PlayCircle className="h-4 w-4 mr-2" />Start drill</Button>}{drill.status === "in_progress" && <div className="space-y-2"><Textarea value={debrief.note} onChange={(event) => setDebriefByDrill((current) => ({ ...current, [drill.id]: { ...debrief, note: event.target.value } }))} rows={2} placeholder="Debrief: what happened, what was delayed, and what was unsafe?" /><Textarea value={debrief.lessons} onChange={(event) => setDebriefByDrill((current) => ({ ...current, [drill.id]: { ...debrief, lessons: event.target.value } }))} rows={2} placeholder="Lessons learned and required system changes" /><IersDebriefFields idPrefix={`drill-${drill.id}`} value={structuredByDrill[drill.id] ?? EMPTY_DEBRIEF} onChange={(next) => setStructuredByDrill((current) => ({ ...current, [drill.id]: next }))} owners={ownersQuery.data} currentUserId={user?.id} /><Button size="sm" className="bg-violet-700 hover:bg-violet-800 text-white" disabled={submitDebrief.isPending || debrief.note.trim().length < 5 || debrief.lessons.trim().length < 5} onClick={() => submitDebrief.mutate({ institutionId, drillId: drill.id, debriefNote: debrief.note.trim(), lessonsLearned: debrief.lessons.trim(), structured: toStructuredDebrief(structuredByDrill[drill.id] ?? EMPTY_DEBRIEF) })}><CheckCircle2 className="h-4 w-4 mr-2" />Complete debrief</Button></div>}</div>; }) : <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No drills scheduled. Schedule a controlled test before claiming 24/7 activation readiness.</div>}</CardContent></Card>
    </div>
  );
}
