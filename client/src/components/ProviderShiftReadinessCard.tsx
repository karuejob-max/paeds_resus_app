import { useState } from "react";
import { CheckCircle2, ClipboardCheck, Clock3, Lock, ShieldAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { SHIFT_READINESS_CHECKS, shiftHasStarted, shiftStartInstant } from "@shared/shift-readiness";

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** "Opens Sat 6 Dec at 07:30", in Nairobi time. */
export function opensAtText(shiftDate: Date | string, startTime: string | null | undefined): string {
  const start = shiftStartInstant(shiftDate, startTime);
  if (start == null) return "when your shift starts";
  const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(start);
  return when.replace(",", " at");
}

export default function ProviderShiftReadinessCard() {
  const utils = trpc.useUtils();
  const [ticked, setTicked] = useState<Record<number, string[]>>({});
  const [notesByShift, setNotesByShift] = useState<Record<number, string>>({});
  const shiftQuery = trpc.iers.getMyShiftReadiness.useQuery(undefined, { staleTime: 30_000, retry: 1 });
  const signOff = trpc.iers.signOffShiftReadiness.useMutation({
    onSuccess: async () => {
      toast.success("Shift readiness sign-off recorded.");
      await utils.iers.getMyShiftReadiness.invalidate();
    },
    onError: (error) => toast.error(error.message || "Could not record shift readiness."),
  });

  if (shiftQuery.isLoading || shiftQuery.isError || !shiftQuery.data?.length) return null;

  const toggle = (shiftId: number, code: string, on: boolean) =>
    setTicked((current) => {
      const set = new Set(current[shiftId] ?? []);
      if (on) set.add(code); else set.delete(code);
      return { ...current, [shiftId]: [...set] };
    });

  return (
    <Card className="border-blue-200 overflow-hidden">
      <CardHeader className="bg-blue-50 border-b border-blue-100 pb-3">
        <CardTitle className="flex items-center gap-2 text-blue-900 text-base">
          <ClipboardCheck className="h-5 w-5" />
          My Shift Readiness
        </CardTitle>
        <CardDescription className="text-blue-800/80">
          Tick each statement that is true once your shift has started. It opens at your shift start time.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 space-y-3">
        {shiftQuery.data.map((shift) => {
          const signedOff = Boolean(shift.readinessSignOffAt);
          const started = shiftHasStarted(Date.now(), shift.shiftDate, (shift as { shiftStartTime?: string | null }).shiftStartTime);
          const mine = new Set(ticked[shift.id] ?? []);
          const allTicked = SHIFT_READINESS_CHECKS.every((check) => mine.has(check.code));
          return (
            <div key={shift.id} className="rounded-lg border border-blue-100 p-3 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-slate-900">{shift.departmentName}</p>
                  <p className="text-xs text-slate-600 mt-1">{shift.poleName} · {new Date(shift.shiftDate).toLocaleDateString()} · {label(shift.shiftType)}</p>
                  {shift.isShiftErtl && <p className="text-xs text-blue-700 mt-1">You are also the shift ERTL.</p>}
                </div>
                <Badge variant="outline" className={signedOff ? "border-emerald-200 text-emerald-700" : "border-amber-200 text-amber-700"}>
                  {signedOff ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <Clock3 className="h-3 w-3 mr-1" />}
                  {signedOff ? "Signed off" : "Pending"}
                </Badge>
              </div>
              {!signedOff && !started && (
                <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <span>Opens {opensAtText(shift.shiftDate, (shift as { shiftStartTime?: string | null }).shiftStartTime)} (Nairobi time). Readiness is checked at the start of the shift so it shows the cart and team as they really are.</span>
                </div>
              )}
              {!signedOff && started && (
                <>
                  <div className="space-y-2">
                    {SHIFT_READINESS_CHECKS.map((check) => {
                      const id = `ready-${shift.id}-${check.code}`;
                      return (
                        <div key={check.code} className="flex items-start gap-2">
                          <Checkbox id={id} checked={mine.has(check.code)} onCheckedChange={(value) => toggle(shift.id, check.code, Boolean(value))} className="mt-0.5" />
                          <Label htmlFor={id} className="cursor-pointer text-sm font-normal text-slate-800">{check.label}</Label>
                        </div>
                      );
                    })}
                  </div>
                  <Textarea
                    value={notesByShift[shift.id] ?? ""}
                    onChange={(event) => setNotesByShift((current) => ({ ...current, [shift.id]: event.target.value }))}
                    rows={2}
                    placeholder="Optional: anything your ERCo should know. Do not enter patient identifiers."
                  />
                  <div className="flex items-start gap-2 text-xs text-slate-600 bg-slate-50 rounded-md p-2">
                    <ShieldAlert className="h-4 w-4 text-blue-700 shrink-0" />
                    <span>Only tick what is true. If something is not ready, leave it unticked, say so in the note and tell your ERCo. Missing crash-cart items are recorded in the crash-cart check below.</span>
                  </div>
                  <Button
                    size="sm"
                    className="bg-blue-700 hover:bg-blue-800 text-white"
                    disabled={signOff.isPending || !allTicked}
                    onClick={() => signOff.mutate({ shiftRosterId: shift.id, note: notesByShift[shift.id]?.trim() || undefined, checks: [...mine] })}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-2" /> Confirm shift readiness
                  </Button>
                </>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
