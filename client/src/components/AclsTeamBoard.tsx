import { Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { getAdultAclsScenario, type AdultAclsScenarioId } from "@shared/adult-acls-simulation-world";

/** Shared team goal for the week. Anonymous by design: no names, no individual scores. */
export function AclsTeamBoard() {
  const q = trpc.aclsDrills.myTeamBoard.useQuery(undefined, { staleTime: 60_000 });
  const d = q.data;
  if (!d || d.status === "no_team") return null;
  if (d.status === "too_small") return <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300" data-testid="acls-team-board"><p className="flex items-center gap-2 font-semibold text-white"><Users className="h-4 w-4" /> {d.name}: team board</p><p className="mt-1 text-xs">The team board appears once {d.minimum} colleagues have joined, so nobody can be singled out.</p></div>;
  const b = d.board;
  const focus = b.focus ? getAdultAclsScenario(b.focus.scenarioId as AdultAclsScenarioId).title : null;
  return <div className="rounded-2xl border border-cyan-400/30 bg-slate-900 p-4 text-white" data-testid="acls-team-board">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="flex items-center gap-2 font-semibold"><Users className="h-4 w-4 text-cyan-300" /> {d.name}: this week's team challenge</p>{b.streakDays > 0 && <span className="text-xs text-orange-300">Team streak: {b.streakDays} day{b.streakDays === 1 ? "" : "s"}</span>}</div>
    <p className="mt-1 text-sm text-slate-300">{b.weeklyRuns} of {b.weeklyGoal} team runs this week. Every run counts, pass or fail.</p>
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-valuenow={b.goalPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Team weekly goal"><div className="h-full rounded-full bg-cyan-400" style={{ width: `${b.goalPercent}%` }} /></div>
    <p className="mt-2 text-xs text-slate-400">{b.activeThisWeek} of {b.members} colleagues trained this week · {b.clearedAll} cleared every scenario · on average {b.averageCleared} of {b.scenarioCount} cleared per person</p>
    {focus && b.focus && <p className="mt-1 text-xs text-amber-300">Team focus: {focus} is the hardest for the team right now ({b.focus.passRatePercent}% of runs cleared). A good one to practise together.</p>}
  </div>;
}
