import { useState } from "react";
import { RevealOnOpen } from "@/components/RevealOnOpen";
import { AlertTriangle, CheckCircle2, Clock3, MapPin, RefreshCw, Siren } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { EMPTY_DEBRIEF, IersDebriefFields, toStructuredDebrief, type DebriefDraft } from "@/components/IersDebriefFields";

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const EVENT_TYPES = [
  ["code_blue", "Code Blue"],
  ["code_yellow", "Code Yellow"],
  ["neonatal", "Neonatal emergency"],
  ["sepsis", "Sepsis"],
  ["anaphylaxis", "Anaphylaxis"],
  ["trauma", "Trauma"],
  ["other", "Other"],
] as const;

export function IersActivationPanel({ institutionId }: { institutionId: number }) {
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const ownersQuery = trpc.iers.listActionOwners.useQuery({ institutionId }, { staleTime: 60_000, retry: 1 });
  const [activationType, setActivationType] = useState<(typeof EVENT_TYPES)[number][0]>("code_blue");
  const [location, setLocation] = useState("");
  const [department, setDepartment] = useState("");
  const [notes, setNotes] = useState("");
  const [debriefNoteById, setDebriefNoteById] = useState<Record<number, string>>({});
  const [debriefById, setDebriefById] = useState<Record<number, DebriefDraft>>({});
  const [callOffById, setCallOffById] = useState<Record<number, { state: "cancelled" | "false_alarm"; reason: string }>>({});

  const activationsQuery = trpc.iers.listInstitutionActivations.useQuery(
    { institutionId, limit: 25 },
    { refetchInterval: 15_000, retry: 1 },
  );
  const triggerActivation = trpc.iers.triggerActivation.useMutation({
    onSuccess: async (result) => {
      setLocation("");
      setDepartment("");
      setNotes("");
      setShowForm(false);
      toast.success(result.escalationFailed ? "Activation created, but no active responder was found." : `${result.notifiedCount} provider responders notified.`);
      await utils.iers.listInstitutionActivations.invalidate();
    },
    onError: (error) => toast.error(error.message || "Could not create activation."),
  });
  const advanceActivation = trpc.iers.advance.useMutation({
    onSuccess: async (_result, variables) => {
      toast.success(variables.state === "closed"
        ? "Activation closed. Debrief saved as evidence and fixes added to the action queue."
        : variables.state === "false_alarm"
          ? "Marked as a false alarm. Responders' alerts are being dismissed."
          : variables.state === "cancelled"
            ? "Activation called off. Responders' alerts are being dismissed."
            : "Activation timeline updated.");
      if (variables.state === "cancelled" || variables.state === "false_alarm") {
        setCallOffById((current) => { const next = { ...current }; delete next[variables.activationEventId]; return next; });
      }
      await utils.iers.listInstitutionActivations.invalidate();
      if (variables.state === "closed") await utils.iers.listActions.invalidate({ institutionId });
    },
    onError: (error) => toast.error(error.message || "Could not update activation."),
  });

  const activations = activationsQuery.data ?? [];
  const unresolved = activations.filter((activation) =>
    ["notifying", "acknowledged", "responding", "at_scene", "stabilized", "recovered", "debrief_pending", "failed_escalation"].includes(activation.status),
  );
  // An emergency does not stay live for months. Anything unresolved for over 12 hours is listed apart, to be closed, so "active" means active.
  const staleCutoff = Date.now() - 12 * 60 * 60 * 1000;
  const isStale = (activation: { status: string; triggeredAt: string | Date }) => unresolved.some(item => item === activation) && new Date(activation.triggeredAt).getTime() < staleCutoff;
  const staleActivations = unresolved.filter(isStale);
  const activeActivations = unresolved.filter(activation => !isStale(activation));
  const timeline = activations.filter(activation => !isStale(activation));
  const [showForm, setShowForm] = useState(false);

  const submit = () => {
    if (location.trim().length < 2) {
      toast.error("Enter the ward, unit, or location before activating.");
      return;
    }
    triggerActivation.mutate({
      institutionId,
      activationType,
      location: location.trim(),
      department: department.trim() || undefined,
      priority: "critical",
      notes: notes.trim() || undefined,
    });
  };

  const nextAction = (status: string) => {
    if (status === "failed_escalation") return { state: "notifying" as const, label: "Retry escalation" };
    if (status === "at_scene") return { state: "stabilized" as const, label: "Mark stabilized" };
    if (status === "stabilized") return { state: "debrief_pending" as const, label: "Start debrief" };
    if (status === "recovered") return { state: "debrief_pending" as const, label: "Start debrief" };
    if (status === "debrief_pending") return { state: "closed" as const, label: "Close after debrief" };
    return null;
  };
  // Matches the server state machine: an activation can be called off until it is stabilized.
  const canCallOff = (status: string) => ["notifying", "acknowledged", "responding", "at_scene", "failed_escalation"].includes(status);

  return (
    <div className="space-y-6">
      {!showForm ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-semibold text-red-900"><Siren className="h-5 w-5" />Activation Command Center</p>
            <p className="text-sm text-red-800/80">Trigger a facility event without patient identifiers.</p>
          </div>
          <Button className="bg-red-600 text-white hover:bg-red-700" onClick={() => setShowForm(true)}>Trigger an activation</Button>
        </div>
      ) : null}
      {showForm ? <RevealOnOpen><Card className="border-red-200 overflow-hidden">
        <CardHeader className="bg-red-50 border-b border-red-100">
          <CardTitle className="min-w-0 flex flex-wrap items-center gap-2 break-words text-red-900">
            <Siren className="h-5 w-5" />
            IERS Activation Command Center
          </CardTitle>
          <CardDescription className="text-red-800/80">
            Trigger a facility event without patient identifiers. Providers receive the responsibility request in their own workspace, and every response is timestamped.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="iers-activation-type">Emergency type</Label>
              <select
                id="iers-activation-type"
                value={activationType}
                onChange={(event) => setActivationType(event.target.value as typeof activationType)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {EVENT_TYPES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="iers-activation-location">Location / ward</Label>
              <Input id="iers-activation-location" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="e.g. Paediatric Ward bay 2" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="iers-activation-department">Department (optional)</Label>
              <Input id="iers-activation-department" value={department} onChange={(event) => setDepartment(event.target.value)} placeholder="e.g. Accident & Emergency" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="iers-activation-notes">Operational note (optional)</Label>
              <Textarea id="iers-activation-notes" value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} placeholder="Equipment, access, or escalation note" />
            </div>
          </div>
          <Button className="bg-red-600 hover:bg-red-700 text-white" onClick={submit} disabled={triggerActivation.isPending}>
            <Siren className="h-4 w-4 mr-2" />
            {triggerActivation.isPending ? "Activating…" : "Trigger IERS activation"}
          </Button>
          <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
        </CardContent>
      </Card></RevealOnOpen> : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="min-w-0 flex flex-wrap items-center gap-2 text-base">
            <Clock3 className="h-5 w-5 shrink-0 text-teal-700" />
            <span className="break-words">Live activation timeline</span>
            <Badge variant="outline" className="ml-0 sm:ml-auto">{activeActivations.length} active</Badge>
          </CardTitle>
          <CardDescription>Monitor provider acknowledgement, arrival, stabilization, debrief, and closure.</CardDescription>
        </CardHeader>
        <CardContent className="p-4 space-y-3">
          {activationsQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading activation history…</p>
          ) : activations.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No activation events recorded yet. A drill can be used to test the full loop safely.
            </div>
          ) : timeline.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing is active right now.</div>
          ) : timeline.map((activation) => {
            const action = nextAction(activation.status);
            return (
              <div key={activation.id} className="rounded-lg border p-3 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{label(activation.activationType)}</p>
                    <p className="text-xs text-slate-600 mt-1 flex items-center gap-1"><MapPin className="h-3 w-3" />{activation.location}{activation.department ? ` · ${activation.department}` : ""}</p>
                    <p className="text-[11px] text-slate-500 mt-1">Triggered {new Date(activation.triggeredAt).toLocaleString()}</p>
                  </div>
                  <Badge variant="outline" className={activation.status === "failed_escalation" ? "border-amber-300 text-amber-800" : "border-teal-200 text-teal-800"}>{label(activation.status)}</Badge>
                </div>
                {"pagedCount" in activation && activation.pagedCount > 0 && (
                  <p className="text-xs text-slate-700" data-testid={`activation-paged-${activation.id}`}>
                    {activation.pagedCount} paged from the shift team{activation.notYetAcceptedCount > 0 ? ` · ${activation.notYetAcceptedCount} had not accepted their shift role` : ""}
                  </p>
                )}
                {activation.status === "failed_escalation" && <p className="text-xs text-amber-800 flex items-center gap-2"><AlertTriangle className="h-4 w-4" />No active responder membership was available when this event was triggered.</p>}
                {action?.state === "closed" ? (
                  <div className="space-y-2" data-testid={`activation-debrief-${activation.id}`}>
                    <Label htmlFor={`activation-debrief-note-${activation.id}`}>Debrief summary</Label>
                    <Textarea
                      id={`activation-debrief-note-${activation.id}`}
                      rows={2}
                      value={debriefNoteById[activation.id] ?? ""}
                      onChange={(event) => setDebriefNoteById((current) => ({ ...current, [activation.id]: event.target.value }))}
                      placeholder="What happened, what was delayed, and what was unsafe? No patient identifiers."
                    />
                    <IersDebriefFields
                      idPrefix={`activation-${activation.id}`}
                      value={debriefById[activation.id] ?? EMPTY_DEBRIEF}
                      onChange={(next) => setDebriefById((current) => ({ ...current, [activation.id]: next }))}
                      owners={ownersQuery.data}
                      currentUserId={user?.id}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={advanceActivation.isPending || (debriefNoteById[activation.id] ?? "").trim().length < 5}
                      onClick={() => advanceActivation.mutate({
                        institutionId,
                        activationEventId: activation.id,
                        state: "closed",
                        note: (debriefNoteById[activation.id] ?? "").trim(),
                        debrief: toStructuredDebrief(debriefById[activation.id] ?? EMPTY_DEBRIEF),
                      })}
                    >
                      <CheckCircle2 className="h-4 w-4 mr-2" />
                      {action.label}
                    </Button>
                  </div>
                ) : action && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={advanceActivation.isPending}
                    onClick={() => advanceActivation.mutate({ institutionId, activationEventId: activation.id, state: action.state })}
                  >
                    <RefreshCw className="h-4 w-4 mr-2" />
                    {action.label}
                  </Button>
                )}
                {canCallOff(activation.status) && (() => {
                  const draft = callOffById[activation.id];
                  if (!draft) {
                    return (
                      <Button size="sm" variant="ghost" className="text-slate-700" onClick={() => setCallOffById((current) => ({ ...current, [activation.id]: { state: "cancelled", reason: "" } }))}>
                        Call off this activation
                      </Button>
                    );
                  }
                  return (
                    <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3" data-testid={`activation-calloff-${activation.id}`}>
                      <Label htmlFor={`activation-calloff-kind-${activation.id}`}>Why is it being called off?</Label>
                      <select
                        id={`activation-calloff-kind-${activation.id}`}
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={draft.state}
                        onChange={(event) => setCallOffById((current) => ({ ...current, [activation.id]: { ...draft, state: event.target.value as "cancelled" | "false_alarm" } }))}
                      >
                        <option value="cancelled">Response no longer needed</option>
                        <option value="false_alarm">False alarm</option>
                      </select>
                      <Textarea
                        rows={2}
                        aria-label="Reason for calling off"
                        value={draft.reason}
                        onChange={(event) => setCallOffById((current) => ({ ...current, [activation.id]: { ...draft, reason: event.target.value } }))}
                        placeholder="e.g. Patient stable on review, team stood down. No patient identifiers."
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          className="bg-amber-700 text-white hover:bg-amber-800"
                          disabled={advanceActivation.isPending || draft.reason.trim().length < 5}
                          onClick={() => advanceActivation.mutate({ institutionId, activationEventId: activation.id, state: draft.state, note: draft.reason.trim() })}
                        >
                          {draft.state === "false_alarm" ? "Mark as false alarm" : "Call off and stand the team down"}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setCallOffById((current) => { const next = { ...current }; delete next[activation.id]; return next; })}>Keep it active</Button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </CardContent>
      </Card>
      {staleActivations.length > 0 ? (
        <details className="rounded-lg border p-3" data-testid="stale-activations">
          <summary className="cursor-pointer text-sm font-medium">Never closed ({staleActivations.length}): older than 12 hours</summary>
          <p className="mt-2 text-sm text-muted-foreground">These were never finished. Close each one so the live list only shows what is happening now. Closing records who closed it and when.</p>
          <div className="mt-3 space-y-2">
            {staleActivations.map(activation => (
              <div key={activation.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm">
                <span>{label(activation.activationType)} · {activation.location} · {new Date(activation.triggeredAt).toLocaleDateString()} · {label(activation.status)}</span>
                {(() => {
                  // The state machine only allows closing after a debrief, so an event that never got that far is marked "cancelled".
                  const finishing = ["stabilized", "recovered"].includes(activation.status);
                  const state = activation.status === "debrief_pending" ? ("closed" as const) : finishing ? ("debrief_pending" as const) : ("cancelled" as const);
                  const text = state === "closed" ? "Close" : state === "debrief_pending" ? "Move to debrief" : "Mark never completed";
                  return <Button size="sm" variant="outline" disabled={advanceActivation.isPending} onClick={() => advanceActivation.mutate({ institutionId, activationEventId: activation.id, state, note: "From the never-closed list: no activity for over 12 hours." })}>{text}</Button>;
                })()}
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
