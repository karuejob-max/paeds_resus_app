import { useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AclsSystematicGuide } from "@/components/AclsSystematicGuide";
import { AclsLiveMonitor } from "@/components/AclsLiveMonitor";
import { COMMANDS } from "@/components/AdultAclsSimulationRoom";
import { patientProfile } from "@shared/acls-patient-profile";
import { buildDebrief } from "@shared/acls-debrief";
import { formatRunTime } from "@/lib/challenge-card";
import {
  ADULT_ACLS_MAX_ACTION_ADVANCE_SECONDS, advanceAdultAclsSimulation, canEndAdultAclsSimulation, createAdultAclsSimulation,
  getAdultAclsScoreBreakdown, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsScenarioId, type AdultAclsScoreBreakdown, type AdultAclsState,
} from "@shared/adult-acls-simulation-world";

/** Pure comparison line, so what the visitor is told is always true to the two numbers. */
export function compareToChallenge(mine: number, theirs: number): string {
  if (mine > theirs) return `You beat the challenge: ${mine}% to ${theirs}%.`;
  if (mine === theirs) return `You matched the challenge: ${mine}% each.`;
  return `The challenge was ${theirs}% and you scored ${mine}%. One more run?`;
}

/** "Run my code": a colleague's link. The case runs entirely in this browser with the same scoring as the platform; nothing is saved and no account is needed. */
export default function Challenge({ token }: { token: string }) {
  // The invite code in the link stays with the visitor through sign-up, so the colleague who shared it is credited and, if the visitor has no team yet, they join the sharer's.
  const search = typeof window === "undefined" ? "" : window.location.search;
  const ref = new URLSearchParams(search).get("ref") ?? undefined;
  const q = trpc.challenge.verify.useQuery({ token, ref }, { retry: false });
  // Best effort: the visitor's result never depends on this. No score is sent: an ACLS run is real-time and is not replayed on the server.
  const tell = trpc.challenge.recordAclsAttempt.useMutation();
  const claim = q.data;
  const [state, setState] = useState<AdultAclsState | null>(null);
  const [result, setResult] = useState<{ state: AdultAclsState; breakdown: AdultAclsScoreBreakdown } | null>(null);
  const stateRef = useRef<AdultAclsState | null>(null);
  const startedAt = useRef(0);
  const commands = useMemo(() => new Map(COMMANDS.map((c) => [c.label, c.command] as const)), []);

  if (q.isLoading) return <div className="p-6 text-sm text-slate-600">Opening the challenge…</div>;
  if (!claim) return <div className="mx-auto max-w-xl space-y-3 p-6"><h1 className="text-xl font-semibold">This challenge link is not valid</h1><p className="text-sm text-slate-600">It may have been copied incorrectly. Ask your colleague to send it again, or start training on your own.</p><Link href="/register" className="text-indigo-700 underline">Create a free account</Link></div>;

  const begin = () => {
    const fresh = createAdultAclsSimulation(claim.scenarioId as AdultAclsScenarioId, "team_leader", "standard");
    stateRef.current = fresh; startedAt.current = Date.now(); setResult(null); setState(fresh);
  };
  // Same order of work as the platform: apply the command, then the real time that passed (bounded), so a slow tap is not a clinical error.
  const act = async (command: AdultAclsCommand) => {
    const cur = stateRef.current; if (!cur) return undefined;
    const commanded = reduceAdultAclsSimulation(cur, command);
    const wall = Math.min(ADULT_ACLS_MAX_ACTION_ADVANCE_SECONDS, Math.max(0, (Date.now() - startedAt.current) / 1000 - commanded.elapsedSeconds));
    const next = wall > 0 ? advanceAdultAclsSimulation(commanded, wall) : commanded;
    stateRef.current = next; setState(next); return next;
  };
  const finish = async () => {
    const next = await act({ type: "end_rehearsal" });
    if (!next || (next.patient.phase !== "ended" && next.patient.phase !== "failed")) return;
    setResult({ state: next, breakdown: getAdultAclsScoreBreakdown(next) });
    if (ref) tell.mutate({ token, ref });
    setState(null);
  };

  const seed = token;
  if (result) {
    const mine = result.breakdown.score;
    const d = buildDebrief({ state: result.state, breakdown: result.breakdown, score: mine });
    return <div className="mx-auto max-w-2xl space-y-4 p-4" data-testid="challenge-result">
      <Card><CardHeader><CardTitle>{compareToChallenge(mine, claim.score)}</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
        <p>Your run: <strong>{mine}%</strong> in {formatRunTime(result.state.elapsedSeconds)}. Their run: <strong>{claim.score}%</strong> in {formatRunTime(claim.seconds)}.</p>
        <p className="font-semibold">{d.headline}</p>
        <ul className="space-y-1">{d.checks.map((c) => <li key={c.id} className="flex gap-2"><span aria-hidden>{c.met ? "✅" : "❌"}</span><span><strong>{c.label}.</strong> <span className="text-slate-600">{c.detail}</span></span></li>)}</ul>
        {d.nextTime.length > 0 && <div><p className="font-semibold">Next time</p><ul className="list-disc pl-5">{d.nextTime.map((t) => <li key={t}>{t}</li>)}</ul></div>}
        <p className="rounded-md border bg-slate-50 p-2 text-xs text-slate-600">This was a practice run in your browser. It was not saved, and it is not a certificate. Create a free account to keep your results and train on the full set of cases.</p>
        <div className="flex flex-wrap gap-2"><Button asChild><Link href={`/register${search}`}>{claim.sharerOnCodeReady ? "Create a free account and join your colleague" : "Create a free account to save your results"}</Link></Button>{claim.sharerOnCodeReady && <Button asChild variant="outline"><Link href="/code-ready">See how Code Ready works</Link></Button>}<Button variant="outline" onClick={begin}>Run it again</Button></div>
      </CardContent></Card>
    </div>;
  }
  if (!state) return <div className="mx-auto max-w-xl space-y-4 p-6" data-testid="challenge-start">
    <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">Run my code</p>
    <h1 className="text-2xl font-semibold">A colleague scored {claim.score}% on this case in {formatRunTime(claim.seconds)}.</h1>
    <p className="text-slate-700">Same patient, same rhythm, same scoring. About two minutes. No signup needed. You lead the team and decide what happens next.</p>
    {claim.sharerOnCodeReady && <p className="rounded-md border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950" data-testid="challenge-team">Your colleague is getting their team Code Ready, and sent you this to see how you would do. Play it, then join them. If you are not in a team yet you will join theirs; if you already are, nothing about your team changes.</p>}
    {ref && <p className="text-xs text-slate-600" data-testid="challenge-told">When you finish, your colleague is told that someone ran their case. Your name and your score are not shared.</p>}
    <Button size="lg" onClick={begin}>Start the challenge</Button>
    <p className="text-xs text-slate-500">Synthetic training simulation. Not a real patient, and it does not prove competence or issue a credential.</p>
  </div>;
  return <div className="mx-auto max-w-3xl space-y-4 p-3">
    <AclsSystematicGuide state={state} mode="standard" busy={false} act={act} commands={commands} monitor={<AclsLiveMonitor state={state} seed={seed} />} profile={patientProfile(seed, state.scenarioId)} seed={seed} />
    <div className="flex flex-wrap items-center gap-3 border-t pt-3"><Button className="bg-indigo-600 text-white hover:bg-indigo-700" onClick={() => void finish()} disabled={!canEndAdultAclsSimulation(state)}>See how I did</Button>{!canEndAdultAclsSimulation(state) && <span className="text-xs text-slate-600">The case ends when your patient is safe. Keep caring for them.</span>}</div>
  </div>;
}
