import { useMemo, useState } from "react";
import { Flame, Lock, Play, Star, Trophy, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AclsRoleDrills } from "@/components/AclsRoleDrills";
import { AclsTeamBoard } from "@/components/AclsTeamBoard";
import { AclsTeamRoom } from "@/components/AclsTeamRoom";
import { ACLS_GUIDELINE_BASIS } from "@shared/acls-guideline-basis";
import { AclsFlagButton } from "@/components/AclsFlagButton";
import { trpc } from "@/lib/trpc";
import { getAdultAclsScenario, type AdultAclsScenarioId } from "@shared/adult-acls-simulation-world";
import { ACLS_ZONES, PASS_SCORE, badgesFor, dailyCode, eatDayKey, levelFor, nextBestRun, scenarioStats, streakFor, totalXp, refreshDue, type AclsRun } from "@shared/acls-hub-progress";
import type { Phase2AutomationStatus } from "@shared/phase2-automation";

type Props = { phase2Status?: Phase2AutomationStatus | null; onPlay: (scenarioId: AdultAclsScenarioId) => void; onMegacode?: () => void; megacodeError?: string | null; megacodeStarting?: boolean };

function Stars({ n }: { n: number }) {
  return <span className="inline-flex" aria-label={`${n} of 3 stars`}>{[1, 2, 3].map((i) => <Star key={i} className={`h-3.5 w-3.5 ${i <= n ? "fill-amber-300 text-amber-300" : "text-slate-600"}`} />)}</span>;
}

/** The front door of the ACLS Hub: where you are, what is next, one tap to play. */
export function AclsHubHome({ phase2Status, onPlay: playScenario, onMegacode: startMegacode, megacodeError, megacodeStarting }: Props) {
  // Code Ready opens ACLS simulations with its third step. Until then, or while
  // AHA evidence is rejected/missing, the simulation room is closed.
  const simAccess = trpc.practiceLab.aclsSimulationAccess.useQuery(undefined, { staleTime: 30_000, retry: false });
  const lock = simAccess.data && simAccess.data.locked ? simAccess.data : null;
  const onPlay = (id: AdultAclsScenarioId) => { if (!lock) playScenario(id); };
  const onMegacode = startMegacode && !lock ? startMegacode : undefined;
  const [teamOpen, setTeamOpen] = useState(false);
  const [tab, setTab] = useState<"today" | "cases" | "team" | "progress">("today");
  const reviewStatus = trpc.aclsReview.publicStatus.useQuery(undefined, { staleTime: 60_000 });
  const runsQuery = trpc.practiceLab.getAclsHubRuns.useQuery(undefined, { staleTime: 10_000 });
  const runs: AclsRun[] = useMemo(() => (runsQuery.data ?? []).map((r) => ({ ...r, createdAt: r.createdAt as unknown as string })), [runsQuery.data]);
  const stats = useMemo(() => scenarioStats(runs), [runs]);
  const xp = useMemo(() => totalXp(runs), [runs]);
  const level = levelFor(xp);
  const streak = useMemo(() => streakFor(runs), [runs]);
  const badges = useMemo(() => badgesFor(runs, stats, streak.days), [runs, stats, streak.days]);
  const next = useMemo(() => nextBestRun(stats, phase2Status ?? null), [stats, phase2Status]);
  const daily = dailyCode();
  const dailyDone = runs.some((r) => r.scenarioId === daily && eatDayKey(r.createdAt) === eatDayKey(new Date()));
  const due = useMemo(() => new Set(refreshDue(runs)), [runs]);
  const earned = badges.filter((b) => b.earned);
  const passedCount = [...stats.values()].filter((s) => s.qualifyingPassed).length;
  const title = (id: string) => getAdultAclsScenario(id as AdultAclsScenarioId).title;

  return <div className="space-y-4" data-testid="acls-hub-home">
    {lock && <div className="rounded-2xl border border-amber-400/50 bg-amber-400/10 p-4 text-amber-50" role="status" data-testid="acls-sim-locked">
      <p className="text-xs font-semibold uppercase tracking-wide text-amber-200">ACLS simulations</p>
      <p className="mt-1 text-lg font-semibold text-white">Your ACLS simulation practice is one step away</p>
      <p className="text-sm">{lock.message} Everything you have done so far is kept.</p>
      <a href="/code-ready/home" className="mt-3 inline-flex min-h-11 items-center rounded-md bg-amber-300 px-4 text-sm font-semibold text-slate-950 hover:bg-amber-200">Go to my Code Ready steps</a>
    </div>}
    {lock ? null : <>
    <div role="tablist" aria-label="ACLS Hub sections" className="flex gap-1 overflow-x-auto rounded-xl border border-slate-700 bg-slate-900 p-1">
      {([["today", "Today"], ["cases", `All cases (${stats.size})`], ["team", "Team"], ["progress", "My progress"]] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`min-h-11 flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition ${tab === id ? "bg-cyan-500 text-slate-950" : "text-slate-300 hover:bg-slate-800"}`}>{label}</button>)}
    </div>

    {tab === "today" && <div className="space-y-4" role="tabpanel" aria-label="Today">
    <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
      <div className="rounded-2xl border border-cyan-400/40 bg-cyan-400/10 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-cyan-200">{next.qualifying ? "Next for Phase 2" : "Next best run"}</p>
        <p className="mt-1 text-xl font-semibold text-white">{title(next.scenarioId)}</p>
        <p className="text-sm text-slate-300">{next.reason}</p>
        <Button size="lg" className="mt-3 min-h-12 w-full bg-cyan-500 text-slate-950 hover:bg-cyan-400 sm:w-auto" onClick={() => onPlay(next.scenarioId)}><Play className="mr-2 h-4 w-4" />Start now</Button>
      </div>
      <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-200">Today's code</p>
        <p className="mt-1 text-lg font-semibold text-white">{title(daily)}</p>
        <p className="text-sm text-slate-300">{dailyDone ? "Done today. Come back tomorrow for a new one." : "Same case for every learner today. Beat your best."}</p>
        <Button variant="outline" className="mt-3 border-amber-300/50 bg-transparent text-amber-100 hover:bg-amber-400/20" onClick={() => onPlay(daily)}><Zap className="mr-2 h-4 w-4" />{dailyDone ? "Play again" : "Play today's code"}</Button>
      </div>
    </div>
    {onMegacode && <div className="rounded-2xl border border-rose-400/40 bg-rose-400/10 p-4" data-testid="megacode-card">
      <p className="text-xs font-semibold uppercase tracking-wide text-rose-200">Megacode</p>
      <p className="mt-1 text-lg font-semibold text-white">Three patients, back to back, no coaching</p>
      <p className="text-sm text-slate-300">A different mix every time: a patient with a pulse, an arrest, and an arrest where the cause decides the outcome. You only see the names at the end. To pass you need a 70% average across the three, with no critical error. A pass counts toward your ACLS Phase 2.</p>
      <Button variant="outline" className="mt-3 border-rose-300/50 bg-transparent text-rose-100 hover:bg-rose-400/20" onClick={onMegacode} disabled={megacodeStarting}><Zap className="mr-2 h-4 w-4" />{megacodeStarting ? "Dealing your patients…" : "Start a megacode"}</Button>
      {megacodeError && <p className="mt-2 text-sm text-amber-200" role="alert">{megacodeError}</p>}
    </div>}
    <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-50" data-testid="local-practice-card">
      <p className="font-semibold text-white">Does your ward look like our cases?</p>
      <p className="mt-1">These cases assume a monitor, a defibrillator and the usual drugs. Many Kenyan wards run a code with less. Tell us what you have and what you do when something is missing. We build the next cases from what you tell us.</p>
      <div className="mt-2"><AclsFlagButton itemId="feedback:local-practice" label="Tell us how your ward differs" title="How does your ward differ?" intro="What equipment and drugs do you have at a code, and what do you do when one is missing? Which situations should we build next? Do not include patient names or any patient details." placeholder="e.g. no monitor on the ward, one defibrillator shared with casualty, no amiodarone in the trolley, oxygen only from a cylinder" className="!text-sm !text-emerald-100" /></div>
    </div>
    {due.size > 0 && <div className="rounded-2xl border border-violet-400/40 bg-violet-400/10 p-3 text-sm text-violet-100">Skills fade. {due.size} scenario{due.size === 1 ? " is" : "s are"} due for a quick refresh (tagged below). Two minutes now saves you in a real code.</div>}
    {phase2Status && phase2Status.totalRequirements > 0 && <button type="button" onClick={() => setTab("progress")} className="flex w-full items-center justify-between rounded-2xl border border-slate-700 bg-slate-900 p-3 text-left text-sm text-slate-200 hover:border-cyan-300"><span>Phase 2: <strong className="text-white">{phase2Status.completedRequirements} of {phase2Status.totalRequirements}</strong> done</span><span className="text-cyan-300">See what is left</span></button>}
    <div className="rounded-2xl border border-rose-400/30 bg-gradient-to-br from-rose-500/15 via-slate-900 to-slate-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-300">Level {level.level}</p>
          <h2 className="text-2xl font-bold text-white">{level.title}</h2>
          <div className="mt-2 h-2 w-64 max-w-full overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-valuenow={Math.round(level.progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-rose-400" style={{ width: `${Math.round(level.progress * 100)}%` }} /></div>
          <p className="mt-1 text-xs text-slate-400">{level.next ? `${level.xpToNext} XP to ${level.next.title}` : "Top level reached"} · {xp} XP</p>
        </div>
        <div className="flex gap-3 text-center">
          <div className="rounded-xl bg-slate-800/80 px-4 py-2"><Flame className={`mx-auto h-5 w-5 ${streak.days ? "text-orange-400" : "text-slate-500"}`} /><p className="text-lg font-bold text-white">{streak.days}</p><p className="text-[11px] text-slate-400">day streak</p></div>
          <div className="rounded-xl bg-slate-800/80 px-4 py-2"><Trophy className="mx-auto h-5 w-5 text-amber-300" /><p className="text-lg font-bold text-white">{passedCount}/{stats.size}</p><p className="text-[11px] text-slate-400">cleared</p></div>
        </div>
      </div>
      {streak.atRisk && <p className="mt-3 rounded-lg bg-orange-400/10 px-3 py-2 text-sm text-orange-200">Your {streak.days}-day streak ends tonight. One run keeps it alive.</p>}
    </div>
    </div>}

    {tab === "cases" && <div className="space-y-5" role="tabpanel" aria-label="All cases">
    {ACLS_ZONES.map((zone) => <section key={zone.id} aria-label={zone.title}>
      <h3 className="text-base font-semibold text-white">{zone.title}</h3>
      <p className="mb-2 text-xs text-slate-400">{zone.tagline}</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{zone.scenarioIds.map((id) => {
        const s = stats.get(id)!;
        return <button key={id} type="button" onClick={() => onPlay(id)} className={`rounded-xl border p-3 text-left transition hover:border-cyan-300 ${s.qualifyingPassed ? "border-emerald-400/40 bg-emerald-400/10" : "border-slate-700 bg-slate-900"}`}>
          <div className="flex items-center justify-between"><Stars n={s.stars} />{due.has(id) ? <span className="text-[11px] text-violet-300">Refresh due</span> : s.attempts === 0 ? <span className="text-[11px] text-cyan-300">New</span> : <span className="text-[11px] text-slate-400">best {s.best}</span>}</div>
          <p className="mt-1 text-sm font-semibold text-white">{title(id)}</p>
          <p className="text-[11px] text-slate-400">{s.qualifyingPassed ? `Cleared for Phase 2 (${PASS_SCORE}+)` : s.passed ? "Practice passed. Now clear it in Standard mode" : s.attempts ? `${s.attempts} tries, keep going` : "Not tried yet"}</p>
        </button>;
      })}</div>
    </section>)}
    </div>}

    {tab === "team" && <div className="space-y-4" role="tabpanel" aria-label="Team">
    <AclsTeamBoard />
    {teamOpen ? <AclsTeamRoom onClose={() => setTeamOpen(false)} /> : <button type="button" onClick={() => setTeamOpen(true)} className="flex w-full items-center justify-between rounded-2xl border border-cyan-400/40 bg-slate-900 p-4 text-left text-white hover:border-cyan-300" data-testid="acls-team-room-entry"><span><span className="block font-semibold">Run a code with your team</span><span className="block text-xs text-slate-400">Join one room, take a role each, and work the case together.</span></span><span className="text-sm text-cyan-300">Open</span></button>}
    <AclsRoleDrills />
    </div>}

    {tab === "progress" && <div className="space-y-4" role="tabpanel" aria-label="My progress">
    {phase2Status && <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4">
      <p className="text-sm font-semibold text-white">Phase 2 progress: {phase2Status.completedRequirements} of {phase2Status.totalRequirements} done</p>
      <ul className="mt-2 space-y-1 text-sm">{phase2Status.requirements.map((r) => <li key={r.id} className={r.complete ? "text-emerald-300" : "text-slate-300"}>{r.complete ? "✓" : "○"} {r.label} <span className="text-slate-500">{r.exempt ? "(not needed: your Phase 2 was complete before it was added)" : `(${Math.min(r.attempts, r.requiredAttempts)} of ${r.requiredAttempts} cleared${r.bestScore ? `, best ${r.bestScore}` : ""})`}</span></li>)}</ul>
    </div>}
    <section aria-label="Badges">
      <h3 className="text-base font-semibold text-white">Badges <span className="text-xs font-normal text-slate-400">{earned.length} of {badges.length}</span></h3>
      <div className="mt-2 flex flex-wrap gap-2">{badges.map((b) => <span key={b.id} title={b.description} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${b.earned ? "border-amber-300/60 bg-amber-300/15 text-amber-100" : "border-slate-700 text-slate-500"}`}>{!b.earned && <Lock className="h-3 w-3" />}{b.title}</span>)}</div>
    </section>
    <details className="rounded-2xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300" data-testid="acls-evidence">
      <summary className="cursor-pointer font-semibold text-white">What this training is based on</summary>
      <p className="mt-2">Based on the {ACLS_GUIDELINE_BASIS.source}. Clinical review: <strong>{reviewStatus.data ? `${reviewStatus.data.approved} of ${reviewStatus.data.total} items approved${reviewStatus.data.reviewers.length ? ` by ${reviewStatus.data.reviewers.join(", ")}` : ""}` : "in progress"}</strong>. Found something wrong? Flag it on any case or question. This is a training simulation, not a credential, and it does not replace your local protocol or an instructor-led assessment.</p>
      <p className="mt-2 font-medium text-white">Where the simulation is simpler than the guideline:</p>
      <ul className="list-disc pl-5">{ACLS_GUIDELINE_BASIS.knownSimplifications.map((k) => <li key={k}>{k}</li>)}</ul>
      <div className="mt-2"><AclsFlagButton itemId="standard:guideline-basis" label="Flag an error in this guideline summary" /></div>
    </details>
    </div>}
    </>}
  </div>;
}
