import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { AlertOctagon, CheckCircle2, ClipboardCheck, Lock, WifiOff } from "lucide-react";
import { CRASH_CART_SECTIONS, isKnownCrashCartItem, legacyCrashCartFlags, missingCrashCartItems, shiftHasStarted } from "@shared/shift-readiness";
import { opensAtText } from "@/components/ProviderShiftReadinessCard";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  enqueueOfflineCommand,
  getOfflineCommand,
  removeOfflineCommand,
  updateOfflineCommand,
  getOfflineSnapshot,
  getOfflineSnapshotFreshness,
  offlineStoreKeys,
  type OfflineSnapshotFreshness,
  saveOfflineSnapshot,
} from "@/lib/offline/platformOfflineStore";

type ReadinessShift = {
  id: number;
  institutionId: number;
  departmentName: string;
  poleName: string;
  shiftDate: Date | string;
  shiftType: string;
  isShiftErtl?: boolean | null;
  shiftStartTime?: string | null;
  readinessSignOffAt?: Date | string | null;
};

type CrashCartPayload = {
  institutionId: number;
  shiftRosterId: number;
  department: string;
  auditType: "daily_seal_check";
  cartSealIntact: boolean;
  hasPaedsAirways: boolean;
  hasPaedsBvm: boolean;
  hasIoNeedles: boolean;
  hasPaedsDefibPads: boolean;
  hasPaedsSuction: boolean;
  deficitsFound?: string;
  presentItems: string[];
};

function draftId(shiftRosterId: number, actorId: number) {
  return `provider-crash-cart-${actorId}-${shiftRosterId}`;
}

type LastSubmitted = { at: number; present: string[]; extra: string };

function lastKey(shiftRosterId: number, actorId: number) {
  return `crash-cart-last-${actorId}-${shiftRosterId}`;
}

function readLast(shiftRosterId: number, actorId: number): LastSubmitted | null {
  try {
    const raw = localStorage.getItem(lastKey(shiftRosterId, actorId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastSubmitted;
    return Array.isArray(parsed.present) ? parsed : null;
  } catch { return null; }
}

function formatDate(value: Date | string) {
  return new Date(value).toLocaleDateString();
}

export default function ProviderCrashCartReadinessCard() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [offlineShifts, setOfflineShifts] = useState<ReadinessShift[] | null>(null);
  const [offlineReadinessFreshness, setOfflineReadinessFreshness] = useState<OfflineSnapshotFreshness | null>(null);
  const [offlineDraft, setOfflineDraft] = useState<CrashCartPayload | null>(null);
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null);
  // Nothing is assumed present: the nurse ticks what she has physically seen.
  const [present, setPresent] = useState<Set<string>>(new Set());
  const [deficitsFound, setDeficitsFound] = useState("");
  // The last submitted check for this shift stays on screen, with what was missing, so the gaps are not forgotten after saving.
  const [lastSubmitted, setLastSubmitted] = useState<LastSubmitted | null>(null);

  const readinessQuery = trpc.iers.getMyShiftReadiness.useQuery(undefined, {
    staleTime: 30_000,
    retry: 1,
  });
  const submitAuditMutation = trpc.institution.submitEquipmentAuditLog.useMutation({
    onSuccess: async () => {
      toast.success("Crash-cart check submitted and recorded.");
      if (selectedShiftId && user?.id) await removeOfflineCommand(draftId(selectedShiftId, user.id), user.id);
      setOfflineDraft(null);
      const saved: LastSubmitted = { at: Date.now(), present: [...present], extra: deficitsFound.trim() };
      setLastSubmitted(saved);
      if (selectedShiftId && user?.id) { try { localStorage.setItem(lastKey(selectedShiftId, user.id), JSON.stringify(saved)); } catch { /* storage unavailable */ } }
      await utils.iers.getMyShiftReadiness.invalidate();
    },
    onError: (error) => toast.error(error.message || "Could not submit the crash-cart check."),
  });

  const shifts = (readinessQuery.data ?? offlineShifts ?? []) as ReadinessShift[];
  const selectedShift = shifts.find((shift) => shift.id === selectedShiftId) ?? shifts[0] ?? null;

  useEffect(() => {
    const refreshOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", refreshOnline);
    window.addEventListener("offline", refreshOnline);
    return () => {
      window.removeEventListener("online", refreshOnline);
      window.removeEventListener("offline", refreshOnline);
    };
  }, []);

  useEffect(() => {
    if (!user?.id || !readinessQuery.data) return;
    const savedAt = Date.now();
    void saveOfflineSnapshot({
      key: offlineStoreKeys.providerReadiness(user.id),
      kind: "iers_shift_snapshot",
      aggregateId: String(user.id),
      actorId: user.id,
      version: savedAt.toString(),
      payload: readinessQuery.data,
      savedAt,
      staleAfterMs: 15 * 60 * 1000,
      expiresAt: savedAt + 8 * 60 * 60 * 1000,
      lastServerSyncAt: savedAt,
    });
  }, [readinessQuery.data, user?.id]);

  useEffect(() => {
    if (!user?.id || readinessQuery.data) return;
    let cancelled = false;
    void getOfflineSnapshot<ReadinessShift[]>(offlineStoreKeys.providerReadiness(user.id), user.id).then((snapshot) => {
      if (cancelled || !snapshot?.payload) return;
      const freshness = getOfflineSnapshotFreshness(snapshot, Date.now(), 15 * 60 * 1000);
      if (freshness === "expired") return;
      setOfflineReadinessFreshness(freshness);
      setOfflineShifts(snapshot.payload);
    });
    return () => {
      cancelled = true;
    };
  }, [readinessQuery.data, user?.id]);

  useEffect(() => {
    if (!selectedShift) return;
    setSelectedShiftId((current) => current ?? selectedShift.id);
    let cancelled = false;
    if (!user?.id) return;
    const last = readLast(selectedShift.id, user.id);
    if (last) { setLastSubmitted(last); setPresent(new Set(last.present.filter(isKnownCrashCartItem))); setDeficitsFound(last.extra); }
    void getOfflineCommand<CrashCartPayload>(draftId(selectedShift.id, user.id), user.id).then((command) => {
      if (cancelled || !command || command.status === "acknowledged") return;
      setOfflineDraft(command.payload);
      setPresent(new Set((command.payload.presentItems ?? []).filter(isKnownCrashCartItem)));
      setDeficitsFound(command.payload.deficitsFound ?? "");
    });
    return () => {
      cancelled = true;
    };
  }, [selectedShift, user?.id]);

  const payload = useMemo<CrashCartPayload | null>(() => {
    if (!selectedShift) return null;
    return {
      institutionId: selectedShift.institutionId,
      shiftRosterId: selectedShift.id,
      department: selectedShift.departmentName,
      auditType: "daily_seal_check",
      ...legacyCrashCartFlags(present),
      deficitsFound: deficitsFound.trim() || undefined,
      presentItems: [...present],
    };
  }, [deficitsFound, present, selectedShift]);

  if (!readinessQuery.isLoading && !readinessQuery.isError && shifts.length === 0) return null;
  if (!selectedShift || !payload) return null;
  const started = shiftHasStarted(Date.now(), selectedShift.shiftDate, selectedShift.shiftStartTime);
  const missing = missingCrashCartItems(present);
  const lastMissing = lastSubmitted ? missingCrashCartItems(lastSubmitted.present) : [];

  const saveOffline = async () => {
    if (!user?.id) {
      toast.error("Sign in with the assigned provider account before saving this offline record.");
      return;
    }
    try {
      await enqueueOfflineCommand({
        localEventId: draftId(selectedShift.id, user.id),
        aggregateType: "crash_cart_check",
        aggregateId: String(selectedShift.id),
        tenantId: selectedShift.institutionId,
        actorId: user?.id,
        actionType: "review_and_submit_daily_seal_check",
        payload,
        baseVersion: String(selectedShift.readinessSignOffAt ?? selectedShift.shiftDate),
        clientCreatedAt: Date.now(),
      });
      await updateOfflineCommand(draftId(selectedShift.id, user.id), user.id, {
        status: "requires_review",
        lastError: "Offline draft requires an online review and explicit submission.",
      });
      setOfflineDraft(payload);
      toast.success("Crash-cart check saved locally. It is not yet an official audit.");
    } catch {
      toast.error("This device could not save the crash-cart check.");
    }
  };

  const submit = () => {
    if (!isOnline) {
      void saveOffline();
      return;
    }
    submitAuditMutation.mutate(payload);
  };

  return (
    <Card className="border-amber-200 overflow-hidden">
      <CardHeader className="bg-amber-50 border-b border-amber-100 pb-3">
        <CardTitle className="flex items-center gap-2 text-amber-950 text-base"><ClipboardCheck className="h-5 w-5" />Crash-cart readiness check</CardTitle>
        <CardDescription className="text-amber-900/75">For your assigned UTL/ERTL shift. Check what is physically present before confirming readiness; a missing item remains a visible gap.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white p-3 text-sm">
          <div><p className="font-semibold text-slate-900">{selectedShift.departmentName} · {selectedShift.poleName}</p><p className="text-xs text-slate-600">{formatDate(selectedShift.shiftDate)} · {selectedShift.shiftType}{selectedShift.isShiftErtl ? " · ERTL" : " · UTL"}</p></div>
          <Badge variant="outline" className="border-amber-300 text-amber-800">Daily seal check</Badge>
        </div>
        {!isOnline && <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><WifiOff className="mt-0.5 h-4 w-4 shrink-0" /><span>{offlineReadinessFreshness === "stale" ? "Stale readiness snapshot. " : "Offline draft only. "}No ERCo/QI notification or official readiness status is created until an online submission is accepted.</span></div>}
        {offlineDraft && <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900"><AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" /><span>There is a local draft for this shift. Review the checklist before submitting it when connected.</span></div>}
        {!started ? (
          <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>Opens {opensAtText(selectedShift.shiftDate, selectedShift.shiftStartTime)} (Nairobi time). The check records what is really in the cart at the start of your shift.</span>
          </div>
        ) : (
          <>
            {lastSubmitted && (
              <div className={`rounded-md border p-3 text-sm ${lastMissing.length || lastSubmitted.extra ? "border-red-200 bg-red-50 text-red-950" : "border-emerald-200 bg-emerald-50 text-emerald-950"}`}>
                <p className="font-semibold">Submitted {new Date(lastSubmitted.at).toLocaleString()}: {lastMissing.length ? `${lastMissing.length} item${lastMissing.length === 1 ? "" : "s"} recorded as missing` : "nothing missing"}</p>
                {lastMissing.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                    {lastMissing.map((m) => <li key={m.code}>{m.label} <span className="text-[10px] text-red-800/80">({m.section}{m.critical ? ", critical" : ""})</span></li>)}
                  </ul>
                )}
                {lastSubmitted.extra && <p className="mt-1 text-xs">Also noted: {lastSubmitted.extra}</p>}
                <p className="mt-1 text-xs opacity-80">This stays here so the team can restock. Tick items as they are restocked and submit again to update it.</p>
              </div>
            )}
            <p className="text-xs text-slate-600">Tick every item you can see is present and in date. Anything left unticked is recorded as missing, by name, so the team can restock it.</p>
            {CRASH_CART_SECTIONS.map((section) => {
              const ticked = section.items.filter((item) => present.has(item.code)).length;
              const setSection = (on: boolean) => setPresent((current) => {
                const next = new Set(current);
                for (const item of section.items) { if (on) next.add(item.code); else next.delete(item.code); }
                return next;
              });
              return (
                <fieldset key={section.id} className="rounded-md border border-amber-100 p-3">
                  <legend className="px-1 text-sm font-semibold text-amber-950">{section.title} <span className="text-xs font-normal text-slate-500">({ticked}/{section.items.length})</span></legend>
                  <div className="mb-2 flex gap-3 text-xs">
                    <button type="button" className="text-amber-800 underline" onClick={() => setSection(true)}>Tick all present</button>
                    <button type="button" className="text-slate-500 underline" onClick={() => setSection(false)}>Clear</button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {section.items.map((item) => (
                      <Check key={item.code} id={`cc-${selectedShift.id}-${item.code}`} label={item.label} critical={item.critical} checked={present.has(item.code)} onChange={(on) => setPresent((current) => { const next = new Set(current); if (on) next.add(item.code); else next.delete(item.code); return next; })} />
                    ))}
                  </div>
                </fieldset>
              );
            })}
            {missing.length > 0 && <p className="rounded-md bg-red-50 p-2 text-xs text-red-900">{missing.length} item{missing.length === 1 ? "" : "s"} not ticked{missing.some((m) => m.critical) ? `, including ${missing.filter((m) => m.critical).length} critical` : ""}. They will be recorded as missing.</p>}
            <div className="space-y-2"><Label htmlFor={`provider-deficits-${selectedShift.id}`}>Anything else missing, damaged or expired?</Label><Textarea id={`provider-deficits-${selectedShift.id}`} value={deficitsFound} onChange={(event) => setDeficitsFound(event.target.value)} placeholder="Name the item and the size or quantity. Do not enter patient identifiers." rows={2} /></div>
          </>
        )}
        <Button type="button" onClick={submit} disabled={submitAuditMutation.isPending || !started} className="bg-amber-700 text-white hover:bg-amber-800">{isOnline ? <><CheckCircle2 className="mr-2 h-4 w-4" />Submit checked readiness</> : "Save check offline"}</Button>
        <p className="text-xs text-muted-foreground">This check is separate from the shift readiness sign-off. Only the server-confirmed audit can trigger the institutional action/QI pathway.</p>
      </CardContent>
    </Card>
  );
}

function Check({ id, label, critical, checked, onChange }: { id: string; label: string; critical: boolean; checked: boolean; onChange: (checked: boolean) => void }) {
  return <div className="flex items-start gap-2"><Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(Boolean(value))} className="mt-0.5" /><Label htmlFor={id} className="cursor-pointer text-xs font-normal text-slate-800">{label}{critical && <span className="ml-1 text-[10px] font-semibold text-red-700">critical</span>}</Label></div>;
}
