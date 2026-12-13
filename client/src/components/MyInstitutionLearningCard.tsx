import { ArrowUpRight, Building2, Target } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function periodLabel(type: string) {
  return type === "monthly" ? "Monthly" : type === "quarterly" ? "Quarterly" : "Annual";
}

function trendLabel(value: string) {
  return value === "up" ? "Improving" : value === "down" ? "Needs attention" : value === "steady" ? "Steady" : "Starting point";
}

export default function MyInstitutionLearningCard() {
  const query = trpc.institutionLearning.getMyLearningPlan.useQuery(undefined, { retry: false, staleTime: 60_000 });
  if (query.isLoading || !query.data) return null;
  return (
    <Card className="border-indigo-200 bg-indigo-50/30">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-5 w-5 text-indigo-700" />Your institution learning</CardTitle>
        <CardDescription>Your attendance, presenting, and CPD trend in the institutional workspace. Goals move one practical step above your own previous period; they are not a competence score.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 md:grid-cols-3">
          {query.data.periods.map((period) => period.goal && period.current && period.previous ? (
            <div key={period.period.periodType} className="rounded-lg border border-indigo-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-900">{periodLabel(period.period.periodType)}</p><Badge variant={period.goal.trend === "up" ? "default" : period.goal.trend === "down" ? "destructive" : "outline"}>{trendLabel(period.goal.trend)}</Badge></div>
              <p className="mt-2 text-xs text-slate-600">Current: {period.current.attendedSessions} attended · {period.current.sessionsPresented} presented · {period.current.cpdPoints} points</p>
              <p className="mt-1 text-xs text-slate-500">Previous: {period.previous.attendedSessions} attended · {period.previous.sessionsPresented} presented · {period.previous.cpdPoints} points</p>
              <div className="mt-3 border-t border-dashed pt-2 text-xs text-indigo-900"><p className="flex gap-1 font-medium"><Target className="h-3.5 w-3.5 shrink-0" />{period.goal.attendanceLabel}</p><p className="mt-1">{period.goal.presentationLabel}</p><p className="mt-1">{period.goal.pointsLabel}</p></div>
            </div>
          ) : null)}
        </div>
        <p className="flex items-center gap-1 text-xs text-muted-foreground"><ArrowUpRight className="h-3.5 w-3.5" />Learning activity is shown from verified records only. It does not prove clinical competence, readiness, or accreditation.</p>
      </CardContent>
    </Card>
  );
}
