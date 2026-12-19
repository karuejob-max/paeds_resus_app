import { CalendarDays, Moon, Sun, Sunset } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function dayLabel(date: string, today: string) {
  if (date === today) return "Today";
  const d = new Date(`${date}T00:00:00Z`);
  const tomorrow = new Date(`${today}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  if (d.getTime() === tomorrow.getTime()) return "Tomorrow";
  return d.toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function PeriodIcon({ period }: { period: string | null }) {
  if (period === "night") return <Moon className="h-4 w-4 text-indigo-600" />;
  if (period === "evening") return <Sunset className="h-4 w-4 text-orange-600" />;
  return <Sun className="h-4 w-4 text-amber-600" />;
}

/**
 * The provider's own scheduled shifts. Hidden entirely until a rota that includes them is published.
 * Pass institutionId to show one hospital's shifts only (member workspace). Without it, shifts from every
 * hospital are listed and each row names its hospital when there is more than one.
 */
export function MyDutiesCard({ days = 7, compact = false, institutionId }: { days?: number; compact?: boolean; institutionId?: number }) {
  const utils = trpc.useUtils();
  const query = trpc.dutyRota.myDuties.useQuery({ days, ...(institutionId ? { institutionId } : {}) }, { staleTime: 60_000 });
  const confirm = trpc.dutyRota.confirmDuty.useMutation({ onSuccess: () => { toast.success("Thanks. Your unit can see you are on shift."); void utils.dutyRota.myDuties.invalidate(); }, onError: e => toast.error(e.message) });
  if (query.isLoading || query.error) return null;
  const duties = (query.data?.duties ?? []).filter(d => d.kind !== "off");
  if (duties.length === 0) return compact ? null : (
    <Card><CardContent className="p-4 text-sm text-muted-foreground">No shifts scheduled in the next {days} days. Your department head publishes the rota; you will be notified when it is ready.</CardContent></Card>
  );
  const today = query.data!.today;
  const showHospital = new Set(duties.map(d => d.institutionId)).size > 1;
  const shown = compact ? duties.slice(0, 4) : duties;
  return (
    <Card className="border-teal-200">
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-4 w-4 text-teal-700" />Your shifts</CardTitle></CardHeader>
      <CardContent className="space-y-1.5">
        {shown.map((d, i) => (
          <div key={`${d.date}-${d.code}-${i}`} className={`flex flex-col gap-1 rounded-md px-2 py-1.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${d.date === today ? "bg-teal-50" : ""}`}>
            <span className="flex min-w-0 flex-1 items-center gap-2"><PeriodIcon period={d.period} /><span className="w-20 shrink-0 font-medium">{dayLabel(d.date, today)}</span><span className="min-w-0 flex-1 break-normal">{d.label}</span></span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-6 text-xs text-muted-foreground sm:pl-0 sm:justify-end">{d.kind === "work" && d.date === today ? (d.confirmed ? <span className="font-medium text-emerald-700">✓ On shift</span> : <Button type="button" size="sm" className="h-7" disabled={confirm.isPending} onClick={() => confirm.mutate({ entryId: d.entryId })}>I am on shift</Button>) : null}{d.kind === "work" && d.startTime ? `${d.startTime}–${d.endTime}` : ""}{d.departmentName ? ` · ${d.departmentName}` : ""}{showHospital && d.institutionName ? ` · ${d.institutionName}` : ""}</span>
          </div>
        ))}
        {compact && duties.length > shown.length ? <a href="/my-duties" className="block pt-1 text-xs font-medium text-teal-800 underline">See all {duties.length}</a> : null}
      </CardContent>
    </Card>
  );
}
