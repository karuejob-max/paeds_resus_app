import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { BlsRoom, type BlsRun } from "@/components/BlsRoom";
import { compareBlsChallenge } from "@/lib/challenge-card";
import type { BlsScenarioId } from "@shared/bls-simulation-world";

/**
 * "Beat my score" for BLS. A colleague's link opens here with no account. The situation runs entirely in this browser with the same
 * engine and scoring as the platform; nothing is sent or saved, and the page says so.
 */
export default function BlsChallenge({ token }: { token: string }) {
  // The invite code in the link stays with the visitor through sign-up, so the colleague who shared it is credited.
  const search = typeof window === "undefined" ? "" : window.location.search;
  const ref = new URLSearchParams(search).get("ref") ?? undefined;
  const q = trpc.challenge.verifyBls.useQuery({ token, ref }, { retry: false });
  const claim = q.data;
  const [playing, setPlaying] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const [done, setDone] = useState<BlsRun | null>(null);
  // Best effort: the visitor's result never depends on this. The server replays the actions, so the score the sharer sees is earned.
  const tell = trpc.challenge.recordBlsAttempt.useMutation();

  if (q.isLoading) return <div className="p-6 text-sm text-slate-600">Opening the challenge…</div>;
  if (!claim) {
    return (
      <div className="mx-auto max-w-xl space-y-3 p-6">
        <h1 className="text-xl font-semibold">This challenge link is not valid</h1>
        <p className="text-sm text-slate-600">It may have been copied incorrectly, or the situation has since been updated. Ask your colleague to send a fresh link, or start training on your own.</p>
        <Link href="/register" className="text-indigo-700 underline">Create a free account</Link>
      </div>
    );
  }

  if (!playing) {
    return (
      <div className="mx-auto max-w-xl space-y-4 p-6" data-testid="bls-challenge-start">
        <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">Beat my score</p>
        <h1 className="text-2xl font-semibold">A colleague scored {claim.score}% on this BLS emergency.</h1>
        <p className="text-slate-700">Same emergency, same scoring, though the patient may show something different. About two minutes. No signup needed. You are the trained rescuer, and you decide what happens next.</p>
        {ref && <p className="text-xs text-slate-600" data-testid="bls-challenge-told">When you finish, your colleague is told that someone tried their challenge and how it went. Your name is not shared.</p>}
        {claim.sharerOnCodeReady && <p className="rounded-md border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950" data-testid="bls-challenge-team">Your colleague is getting their team Code Ready, and sent you this to see how you would do. Play it, then join them. If you are not in a team yet you will join theirs; if you already are, nothing about your team changes.</p>}
        <Button size="lg" className="min-h-12" onClick={() => { setDone(null); setRunKey((k) => k + 1); setPlaying(true); }}>Start the challenge</Button>
        <p className="text-xs text-slate-500">Synthetic training simulation. Not a real patient, and it does not prove competence or issue a credential.</p>
      </div>
    );
  }

  return (
    <BlsRoom
      key={runKey}
      scenarioId={claim.scenarioId as BlsScenarioId}
      hideTopExit
      exitLabel="Back to the challenge"
      onExit={() => setPlaying(false)}
      onFinished={(r) => { setDone(r); if (ref) tell.mutate({ token, ref, actions: r.actions, variant: r.variant }); }}
      onReset={() => setDone(null)}
      renderResult={(r) => (
        <div className="space-y-3" data-testid="bls-challenge-result">
          <p className="rounded-md border border-indigo-200 bg-indigo-50 p-3 text-sm font-semibold text-indigo-950">{compareBlsChallenge((done ?? r).score.score, claim.score)}</p>
          <p className="rounded-md border bg-slate-50 p-2 text-xs text-slate-600">This was a practice run in your browser. It was not saved, and it is not a certificate. Create a free account to keep your results, and clear all the BLS situations to unlock your hands-on session.</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="min-h-11"><Link href={`/register${search}`}>{claim.sharerOnCodeReady ? "Create a free account and join your colleague" : "Create a free account to save your results"}</Link></Button>
            {claim.sharerOnCodeReady && <Button asChild variant="outline" className="min-h-11"><Link href="/code-ready">See how Code Ready works</Link></Button>}
          </div>
        </div>
      )}
    />
  );
}
