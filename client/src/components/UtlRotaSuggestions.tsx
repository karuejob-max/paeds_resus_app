import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CalendarCheck, Wand2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { UtlCandidate } from "@shared/duty-rota-utl";

type Period = "morning" | "evening" | "night";
const PERIODS: Array<{ value: Period; label: string }> = [{ value: "morning", label: "Morning" }, { value: "evening", label: "Evening" }, { value: "night", label: "Night" }];
const nativeSelect = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function mondayOf(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

const dayName = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** One-click weekly UTL plan built from the department's published rota. Nothing is saved until the ERCo approves. */
export default function UtlRotaSuggestions({ institutionId, poleId, departmentId, today }: { institutionId: number; poleId: number; departmentId: number; today: string }) {
  const [startDate, setStartDate] = useState(() => mondayOf(today));
  const [period, setPeriod] = useState<Period>("morning");
  const [picks, setPicks] = useState<Record<string, UtlCandidate | null>>({});
  const [saving, setSaving] = useState(false);
  const utils = trpc.useUtils();

  const query = trpc.dutyRota.utlSuggestions.useQuery({ institutionId, departmentId, startDate, days: 7, period }, { enabled: institutionId > 0 && departmentId > 0, staleTime: 15_000 });
  const save = trpc.institution.submitShiftUtlRoster.useMutation();

  useEffect(() => {
    if (!query.data) return;
    setPicks(Object.fromEntries(query.data.plan.map(s => [s.date, s.pick])));
  }, [query.data]);

  const rows = query.data?.plan ?? [];
  const chosen = useMemo(() => rows.filter(r => picks[r.date]), [rows, picks]);

  const approve = async () => {
    setSaving(true);
    let done = 0;
    try {
      for (const row of chosen) {
        const c = picks[row.date]!;
        await save.mutateAsync({
          institutionId, poleId, departmentId,
          shiftDate: row.date,
          shiftType: period,
          shiftStartTime: c.startTime ?? undefined,
          shiftEndTime: c.endTime ?? undefined,
          shiftEndDayOffset: c.endDayOffset,
          utlUserId: c.userId,
          isShiftErtl: false,
          status: "active",
        });
        done++;
      }
      toast.success(`${done} UTL ${done === 1 ? "shift" : "shifts"} assigned. Each nurse must accept their duty.`);
    } catch (error) {
      toast.error(`${done} saved before a problem: ${error instanceof Error ? error.message : "could not save"}. Review the rest and try again.`);
    } finally {
      setSaving(false);
      await Promise.all([query.refetch(), utils.institution.getShiftUtlRoster.invalidate(), utils.institution.getMyProviderDutyAssignments.invalidate(), utils.iersShiftTeam.listMyShiftTeams.invalidate()]);
    }
  };

  return (
    <Card className="border-teal-300">
      <CardHeader className="border-b bg-teal-50/60">
        <CardTitle className="flex items-center gap-2 text-teal-950"><Wand2 className="h-5 w-5 text-teal-700" />Plan the week from your rota</CardTitle>
        <CardDescription>We suggest a UTL for each day from the nurses your published rota schedules on that shift, fairly rotated so every licensed nurse gets a turn, whatever BLS or ACLS she holds. Change anyone you like, then approve once.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">Week starting<Input type="date" value={startDate} onChange={e => e.target.value && setStartDate(e.target.value)} /></label>
          <label className="grid gap-1 text-sm font-medium">Shift
            <select className={nativeSelect} value={period} onChange={e => setPeriod(e.target.value as Period)}>{PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
          </label>
        </div>
        {query.isLoading ? <p className="text-sm text-muted-foreground">Looking at your rota…</p> : null}
        {query.error ? <p className="text-sm text-destructive">{query.error.message}</p> : null}
        <div className="space-y-2">
          {rows.map(row => {
            const options = row.pick ? [row.pick, ...row.alternatives] : [];
            const current = picks[row.date];
            return (
              <div key={row.date} className="grid items-center gap-2 rounded-md border p-2 sm:grid-cols-[8rem_1fr]">
                <span className="text-sm font-medium">{dayName(row.date)}</span>
                {row.reason === "suggested" ? (
                  <div className="space-y-1">
                    <select aria-label={`UTL for ${row.date}`} className={nativeSelect} value={current?.userId ?? ""} onChange={e => setPicks({ ...picks, [row.date]: options.find(o => o.userId === Number(e.target.value)) ?? null })}>
                      <option value="">Leave unassigned</option>
                      {options.map(o => <option key={o.userId} value={o.userId}>{o.name}{o.acls ? " · ACLS" : o.bls ? " · BLS" : ""}</option>)}
                    </select>
                    {current?.userId === row.pick?.userId && row.why ? <p className="text-xs text-muted-foreground">{row.why}</p> : null}
                    {row.ineligible.length ? <p className="text-xs text-amber-800">Not suggested yet (nursing licence not verified): {row.ineligible.map(i => i.name).join(", ")}</p> : null}
                  </div>
                ) : row.reason === "already_assigned" ? (
                  <p className="flex items-center gap-1 text-sm text-muted-foreground"><CalendarCheck className="h-4 w-4" />A UTL is already assigned</p>
                ) : row.reason === "nobody_scheduled" ? (
                  <p className="flex items-center gap-1 text-sm text-amber-800"><AlertTriangle className="h-4 w-4" />Nobody on the rota for this shift. This is a gap in cover.</p>
                ) : (
                  <p className="flex items-center gap-1 text-sm text-amber-800"><AlertTriangle className="h-4 w-4" />{row.ineligible.map(i => i.name).join(", ")} scheduled, but none has a verified nursing licence on record yet.</p>
                )}
              </div>
            );
          })}
        </div>
        {rows.length > 0 && rows.every(r => r.reason === "nobody_scheduled") ? (
          <p className="text-sm text-muted-foreground">No rota is published for these dates yet. Upload your department rota in the institution portal (Team & shift setup, Duty rota), or ask your department head.</p>
        ) : null}
        <Button type="button" onClick={() => void approve()} disabled={saving || chosen.length === 0}>{saving ? "Assigning…" : `Approve ${chosen.length} ${chosen.length === 1 ? "shift" : "shifts"}`}</Button>
      </CardContent>
    </Card>
  );
}
