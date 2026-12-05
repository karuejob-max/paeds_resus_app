import { useState } from "react";
import { AlertTriangle, Crown, Scale, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { InChargeCheck, DeclineChallenges, RotaDiscrepancies, UnansweredRoles } from "@/components/ErtGovernancePanels";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ERT_ROLES } from "@shared/duty-rota-ert";
import { nairobiToday } from "@shared/duty-rota";
import { fixLinks } from "@/lib/fix-links";

type Period = "morning" | "evening" | "night";
const PERIODS: Array<{ value: Period; label: string }> = [{ value: "morning", label: "Morning" }, { value: "evening", label: "Evening" }, { value: "night", label: "Night" }];
const nativeSelect = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const roleLabel = Object.fromEntries(ERT_ROLES.map(r => [r.key, r.label]));

function mondayOf(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Proposed ERT for each day of the chosen week: who leads, who is each ward's UTL, and who takes which role. It is worked out from the published rotas, and the dated UTL duties follow it automatically. */
export default function ErtRotationPlan({ institutionId }: { institutionId: number }) {
  const [startDate, setStartDate] = useState(() => mondayOf(nairobiToday()));
  const [period, setPeriod] = useState<Period>("morning");
  const prompts = trpc.dutyRota.sendProofPrompts.useMutation({
    onSuccess: r => toast.success(`Sent ${r.licencePrompts} licence reminder(s) and ${r.lifeSupportPrompts} optional life support proof reminder(s).`),
    onError: e => toast.error(e.message),
  });
  const utils = trpc.useUtils();
  const syncNow = trpc.dutyRota.syncErt.useMutation({
    onSuccess: r => { toast.success(`ERT updated: ${r.created} duty(ies) given, ${r.revoked} released${r.failed ? `, ${r.failed} could not be set` : ""}.`); void utils.dutyRota.rolePlan.invalidate(); },
    onError: e => toast.error(e.message),
  });
  const query = trpc.dutyRota.rolePlan.useQuery({ institutionId, startDate, days: 7, period }, { staleTime: 30_000 });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Fair turns for everyone. Every nurse gets a turn as her ward's UTL, whatever BLS/ACLS she holds; the nurse listed first on the rota goes last in each cycle. The ERT of the day is every ward's UTL in the pole; the week's leading ward provides the ERT leader (ERTL). Everyone else rotates through the response roles so nobody is stuck in one. This is a proposal: your ERCo approves and each nurse accepts.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 p-3 text-xs">
        <span className="min-w-0 flex-1">Step 1: every nurse is asked to add her nursing licence. A missing licence never stops her taking a turn. Step 2 (optional): she adds an AHA eCard or Paeds Resus Provider certificate, which carries the same weight, so we can measure outcomes.</span>
        <Button type="button" size="sm" variant="outline" disabled={prompts.isPending} onClick={() => prompts.mutate({ institutionId })}>{prompts.isPending ? "Sending…" : "Remind nurses"}</Button>
      </div>
      <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">Updates by itself: when a ward publishes or re-publishes its rota, and again every night, the platform gives the coming two weeks' UTL duties to whoever the fair rotation names (they accept or decline as usual) and releases duties of nurses the rota no longer has working. <Button type="button" size="sm" variant="outline" className="ml-2 h-7" disabled={syncNow.isPending} onClick={() => syncNow.mutate({ institutionId })}>{syncNow.isPending ? "Updating…" : "Update now"}</Button></p>
      <RotaDiscrepancies institutionId={institutionId} />
      <InChargeCheck institutionId={institutionId} />
      <UnansweredRoles institutionId={institutionId} />
      <DeclineChallenges institutionId={institutionId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="ert-start" className="text-xs">Week starting</Label><Input id="ert-start" type="date" value={startDate} onChange={e => e.target.value && setStartDate(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="ert-period" className="text-xs">Shift</Label>
          <select id="ert-period" className={nativeSelect} value={period} onChange={e => setPeriod(e.target.value as Period)}>{PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
        </div>
      </div>
      {query.isLoading ? <p className="text-sm text-muted-foreground">Working out fair turns from the rota…</p> : null}
      {query.error ? <p className="text-sm text-destructive">{query.error.message}</p> : null}
      {query.data?.setupNeeded ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">No pole has confirmed departments yet. Group your wards into poles (Institution, Emergency response setup) so the platform knows which UTLs form one ERT.</p>
      ) : null}
      {query.data?.poles.map(pole => (
        <section key={pole.poleId} className="space-y-3 rounded-lg border p-3">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold"><Users className="h-4 w-4" />{pole.poleName}</h3>
            <p className="text-xs text-muted-foreground">Leading ward this week: <span className="font-medium text-foreground">{pole.weeks[0]?.leadingDepartmentName ?? "none set"}</span></p>
          </header>
          {pole.days.length === 0 ? <p className="text-sm text-muted-foreground">Nobody is scheduled on this shift in this pole for these dates.</p> : null}
          <div className="space-y-2">
            {pole.days.map(day => (
              <article key={day.date} className="rounded-md border bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{dayLabel(day.date)}</p>
                  {day.leadingDepartmentName ? <Badge variant="outline" className="text-xs">Leading: {day.leadingDepartmentName}</Badge> : null}
                </div>
                {day.team.length === 0 ? <p className="mt-2 flex items-start gap-1 text-sm text-amber-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />No ERT can be formed: nobody eligible is scheduled.</p> : (
                  <ul className="mt-2 divide-y text-sm">
                    {day.team.map(t => (
                      <li key={`${t.roleKey}-${t.person.userId}`} className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-0.5 py-1.5">
                        <span className="min-w-0 break-words font-medium">{t.roleKey === "team_leader" ? <Crown className="mr-1 inline h-3.5 w-3.5 text-amber-600" aria-hidden /> : null}{t.person.name}{t.person.licenceProvisional ? <span className="ml-1 text-xs font-normal text-amber-800">(licence awaiting review)</span> : null}{t.person.licenceExpired ? <span className="ml-1 text-xs font-normal text-amber-800">(licence expired: renew)</span> : null}{t.person.acls ? <span className="ml-1.5 text-xs font-normal text-teal-700">ACLS</span> : t.person.bls ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">BLS</span> : null}</span>
                        <span className="text-right text-xs text-muted-foreground">{t.roleLabel}</span>
                        {t.note ? <span className="col-span-2 text-xs text-amber-800">{t.note}</span> : null}
                      </li>
                    ))}
                  </ul>
                )}
                {day.leaderNote ? <p className="mt-1 flex items-start gap-1 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{day.leaderNote}</p> : null}
                {day.utlGaps.map(g => <p key={g.departmentId} className="mt-1 flex items-start gap-1 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{g.departmentName}: {g.reason === "nobody_scheduled" ? <>nobody scheduled, so no UTL. <a className="underline" href={fixLinks.uploadRota(institutionId)}>Upload or fix the rota</a></> : <>nobody scheduled has a nursing licence on file yet. <a className="underline" href={fixLinks.licenceReview(institutionId)}>Review licences waiting</a></>}</p>)}
                {day.unfilledRoles.length ? <p className="mt-1 text-xs text-muted-foreground">Not filled (team too small): {day.unfilledRoles.join(", ")}</p> : null}
              </article>
            ))}
          </div>
          <details className="rounded-md border bg-muted/30 p-3 text-sm">
            <summary className="flex cursor-pointer items-center gap-2 font-medium"><Scale className="h-4 w-4" />Fairness: turns so far</summary>
            <p className="mt-2 text-xs text-muted-foreground">Counted over the last eight weeks plus the weeks shown. UTL turns include ERTL turns.</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[22rem] text-xs">
                <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2 font-medium">Nurse</th><th className="px-2 font-medium">UTL</th><th className="px-2 font-medium">ERTL</th><th className="px-2 font-medium">ERT roles</th></tr></thead>
                <tbody>
                  {pole.tallies.map(t => {
                    const roles = Object.entries(t.roleCounts).filter(([k]) => k !== "team_leader").reduce((a, [, v]) => a + v, 0);
                    return <tr key={t.userId} className="border-t"><td className="py-1 pr-2">{t.name}{!t.eligible ? <span className="ml-1 text-amber-700">(licence not verified)</span> : null}</td><td className="px-2">{t.utlDays}</td><td className="px-2">{t.ertlDays}</td><td className="px-2" title={Object.entries(t.roleCounts).map(([k, v]) => `${roleLabel[k] ?? k}: ${v}`).join(", ")}>{roles}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
            {pole.notEligible.length ? <p className="mt-2 text-xs text-amber-800">Waiting for licence proof first: {pole.notEligible.map(n => n.name).join(", ")}. Once their nursing licence is uploaded they join the rotation. <a className="underline" href={fixLinks.licenceReview(institutionId)}>Review licences waiting</a></p> : null}
            {pole.noTurnYet.length ? <p className="mt-1 text-xs text-muted-foreground">Eligible but no UTL turn yet in this period: {pole.noTurnYet.map(n => n.name).join(", ")}.</p> : null}
          </details>
        </section>
      ))}
    </div>
  );
}
