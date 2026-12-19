import { useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { CalendarDays, Loader2 } from "lucide-react";

const COURSE_LABEL: Record<string, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };
const DAYS_SHOWN = 42;

/** Next N days in Nairobi time, as YYYY-MM-DD, starting tomorrow. */
function upcomingDays(n: number): string[] {
  const out: string[] = [];
  const start = Date.now() + 3 * 60 * 60 * 1000;
  for (let i = 1; i <= n; i++) out.push(new Date(start + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  return out;
}
const label = (iso: string) => new Date(`${iso}T12:00:00+03:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" });

/**
 * Learners ready for Phase 3 tell us every day they could attend. Nothing is booked: when a session opens on one
 * of their days we email them a link to book it, and the owner sees which days most learners chose.
 */
export function Phase3AvailabilityCard() {
  const utils = trpc.useUtils();
  const q = trpc.lifeSupportProgress.myPhase3Request.useQuery(undefined, { retry: false });
  const save = trpc.lifeSupportProgress.savePhase3Request.useMutation({
    onSuccess: r => { toast.success(`Saved ${r.dates.length} day${r.dates.length === 1 ? "" : "s"}. We will email you when a session opens on one of them.`); void utils.lifeSupportProgress.myPhase3Request.invalidate(); },
    onError: e => toast.error(e.message),
  });
  const withdraw = trpc.lifeSupportProgress.withdrawPhase3Request.useMutation({
    onSuccess: () => { toast.success("Your days are cleared."); setPicked(new Set()); void utils.lifeSupportProgress.myPhase3Request.invalidate(); },
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [timePref, setTimePref] = useState<"any" | "morning" | "afternoon">("any");
  const [note, setNote] = useState("");
  const days = useMemo(() => upcomingDays(DAYS_SHOWN), []);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const r = q.data?.request;
    if (r && r.status === "open") {
      setPicked(new Set(r.dates));
      setTimePref(r.timePref);
      setNote(r.note ?? "");
    }
  }, [q.data?.request?.id, q.data?.request?.updatedAt]);

  useEffect(() => {
    if (q.data && typeof window !== "undefined" && window.location.hash === "#availability") ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [Boolean(q.data)]);

  if (!q.data || (!q.data.readyCourses.length && q.data.request?.status !== "open")) return null;
  const courses = q.data.readyCourses.map(c => COURSE_LABEL[c] ?? c.toUpperCase()).join(" and ");
  const toggle = (d: string) => setPicked(prev => { const n = new Set(prev); if (n.has(d)) n.delete(d); else n.add(d); return n; });
  const saved = q.data.request?.status === "open" ? q.data.request : null;

  return (
    <div id="availability" ref={ref} className="scroll-mt-4">
      <Card className="border-indigo-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><CalendarDays className="h-4 w-4" />Choose the days you could attend{courses ? ` (${courses})` : ""}</CardTitle>
          <CardDescription>
            Pick every day you are free. The more days you choose, the sooner we can find one that suits you and other learners.
            Choosing days does not book a place: when a session opens on one of your days, we email you a link to book it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {saved ? <p className="text-sm text-muted-foreground">You have chosen {saved.dates.length} day{saved.dates.length === 1 ? "" : "s"}. Change them any time.</p> : null}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2" role="group" aria-label="Days you could attend">
            {days.map(d => {
              const on = picked.has(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(d)}
                  className={`rounded-md border px-2 py-2 text-xs ${on ? "bg-indigo-600 text-white border-indigo-600" : "bg-background hover:bg-muted"}`}
                >
                  {label(d)}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Time of day:</span>
            {(["any", "morning", "afternoon"] as const).map(t => (
              <Button key={t} type="button" size="sm" variant={timePref === t ? "default" : "outline"} onClick={() => setTimePref(t)}>
                {t === "any" ? "Either" : t === "morning" ? "Morning" : "Afternoon"}
              </Button>
            ))}
          </div>
          <textarea
            value={note}
            onChange={e => setNote(e.target.value.slice(0, 500))}
            placeholder="Anything we should know, for example the town you can travel to (optional)"
            className="w-full rounded-md border bg-background p-2 text-sm"
            rows={2}
          />
          <div className="flex flex-wrap gap-2">
            <Button disabled={!picked.size || save.isPending} onClick={() => save.mutate({ dates: Array.from(picked).sort(), timePref, note: note.trim() || undefined })}>
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save {picked.size || ""} day{picked.size === 1 ? "" : "s"}
            </Button>
            {saved ? <Button variant="ghost" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>Clear my days</Button> : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
