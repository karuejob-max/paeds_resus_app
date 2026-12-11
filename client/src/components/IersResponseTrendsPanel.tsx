import { useMemo, useState } from "react";
import { Timer } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

const SCENARIOS = [
  ["code_blue", "Code Blue"],
  ["code_yellow", "Code Yellow"],
  ["neonatal", "Neonatal emergency"],
  ["sepsis", "Sepsis"],
  ["anaphylaxis", "Anaphylaxis"],
  ["trauma", "Trauma"],
  ["other", "Other"],
] as const;
type Scenario = (typeof SCENARIOS)[number][0];

// Categorical slots 1 and 2 of the validated chart palette. Real activations
// are also dashed, so the two series never rely on colour alone.
const DRILL_COLOUR = "#257de0";
const REAL_COLOUR = "#f47230";

function formatSeconds(seconds: number | null | undefined) {
  if (seconds == null) return "-";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest}s`;
  return `${minutes}m ${String(rest).padStart(2, "0")}s`;
}

function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(undefined, { month: "short", year: "2-digit", timeZone: "UTC" });
}

function scenarioText(value: string) {
  return SCENARIOS.find(([key]) => key === value)?.[1] ?? value;
}

type Stats = { events: number; measured: number; medianSeconds: number | null; p90Seconds: number | null; withinTargetPct: number | null };

function StatTile({ title, stats }: { title: string; stats: Stats | undefined }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs font-medium text-slate-600">{title}</p>
      <p className="text-2xl font-semibold mt-1">{formatSeconds(stats?.medianSeconds)}</p>
      <p className="text-xs text-slate-600 mt-1">
        median · {stats?.withinTargetPct == null ? "no timed events" : `${stats.withinTargetPct}% within target`}
      </p>
      <p className="text-xs text-slate-500">{stats?.measured ?? 0} timed of {stats?.events ?? 0} events</p>
    </div>
  );
}

/**
 * Time to first responder, drills next to real activations: drill start to the
 * first participant joining, and activation trigger to the first responder at
 * the bedside (IERMS 1.5, 3 minute target).
 */
export function IersResponseTrendsPanel({ institutionId }: { institutionId: number }) {
  const [months, setMonths] = useState(6);
  const [departmentId, setDepartmentId] = useState("");
  const [scenarioType, setScenarioType] = useState<Scenario | "">("");
  const trends = trpc.iers.getResponseTrends.useQuery(
    {
      institutionId,
      months,
      facilityDepartmentId: departmentId ? Number(departmentId) : undefined,
      scenarioType: scenarioType || undefined,
    },
    { staleTime: 60_000, retry: 1 },
  );
  const data = trends.data;
  const chartRows = useMemo(
    () => (data?.months ?? []).map((month) => ({
      month: monthLabel(month.month),
      drill: month.drill.medianSeconds,
      real: month.activation.medianSeconds,
      drillTimed: month.drill.measured,
      realTimed: month.activation.measured,
    })),
    [data],
  );
  const hasAny = Boolean(data && (data.overall.drill.events || data.overall.activation.events));

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="min-w-0 flex flex-wrap items-center gap-2 text-base"><Timer className="h-5 w-5 shrink-0 text-violet-700" /> <span className="break-words">Time to first responder</span></CardTitle>
        <CardDescription>
          Drills and real activations side by side. For a drill, timing runs from drill start until the first participant joins in the app. For a real activation, it runs from trigger until the first responder reaches the bedside. Drill times can read faster than real arrival.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 space-y-4">
        <div className="flex flex-wrap gap-3">
          <select aria-label="Unit" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">All units</option>
            {(data?.departments ?? []).map((department) => <option key={department.id} value={department.id}>{department.departmentName}</option>)}
          </select>
          <select aria-label="Scenario" value={scenarioType} onChange={(event) => setScenarioType(event.target.value as Scenario | "")} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">All scenarios</option>
            {SCENARIOS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          <select aria-label="Period" value={months} onChange={(event) => setMonths(Number(event.target.value))} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value={3}>Last 3 months</option>
            <option value={6}>Last 6 months</option>
            <option value={12}>Last 12 months</option>
          </select>
        </div>

        {trends.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading response times…</p>
        ) : trends.error ? (
          <p className="text-sm text-red-700">Could not load response times: {trends.error.message}</p>
        ) : !hasAny ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No completed drills or activations in this period yet.</div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <StatTile title="Drills" stats={data?.overall.drill} />
              <StatTile title="Real activations" stats={data?.overall.activation} />
            </div>

            <figure className="space-y-1">
              <figcaption className="text-xs text-slate-600">Median time to first responder by month. The grey line is the {formatSeconds(data?.targetSeconds)} target.</figcaption>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartRows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="#e5e7eb" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(value: number) => formatSeconds(value)} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} width={56} />
                    <ReferenceLine y={data?.targetSeconds} stroke="#94a3b8" strokeDasharray="2 3" />
                    <Tooltip
                      formatter={(value, name, item) => {
                        const timed = name === "Drills" ? item?.payload?.drillTimed : item?.payload?.realTimed;
                        return [`${formatSeconds(typeof value === "number" ? value : null)} (${timed ?? 0} timed)`, name];
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="drill" name="Drills" stroke={DRILL_COLOUR} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} connectNulls />
                    <Line type="monotone" dataKey="real" name="Real activations" stroke={REAL_COLOUR} strokeWidth={2} strokeDasharray="6 3" dot={{ r: 4 }} activeDot={{ r: 6 }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </figure>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="text-left text-xs text-slate-600 pb-2">By unit and scenario, slowest first. Median (90th percentile), share within target.</caption>
                <thead>
                  <tr className="border-b text-left text-xs text-slate-600">
                    <th className="py-2 pr-3 font-medium">Unit</th>
                    <th className="py-2 pr-3 font-medium">Scenario</th>
                    <th className="py-2 pr-3 font-medium">Drills</th>
                    <th className="py-2 font-medium">Real activations</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.byUnit ?? []).map((row) => (
                    <tr key={`${row.departmentId ?? "none"}-${row.scenario}`} className="border-b last:border-0">
                      <td className="py-2 pr-3">{row.departmentName}</td>
                      <td className="py-2 pr-3">{scenarioText(row.scenario)}</td>
                      <td className="py-2 pr-3">{row.drill.measured ? `${formatSeconds(row.drill.medianSeconds)} (${formatSeconds(row.drill.p90Seconds)}) · ${row.drill.withinTargetPct}%` : row.drill.events ? `${row.drill.events} untimed` : "-"}</td>
                      <td className="py-2">{row.activation.measured ? `${formatSeconds(row.activation.medianSeconds)} (${formatSeconds(row.activation.p90Seconds)}) · ${row.activation.withinTargetPct}%` : row.activation.events ? `${row.activation.events} untimed` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
