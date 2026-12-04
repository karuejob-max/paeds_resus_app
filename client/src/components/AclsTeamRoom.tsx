import { useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { AclsFlagButton } from "@/components/AclsFlagButton";
import { AclsLiveMonitor } from "@/components/AclsLiveMonitor";
import { createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsScenarioId } from "@shared/adult-acls-simulation-world";
import type { TeamRoomRole } from "@shared/acls-team-room";

type Feedback = { correct: boolean; answer: number; why: string; chosen: number; step: number };

/** Real-team simulation: join a code, take a role, and move the case together. */
export function AclsTeamRoom({ onClose }: { onClose: () => void }) {
  const utils = trpc.useUtils();
  const catalog = trpc.aclsTeam.catalog.useQuery();
  const [code, setCode] = useState<string | null>(() => { try { return sessionStorage.getItem("acls-team-code"); } catch { return null; } });
  const [mode, setMode] = useState<"choose" | "create" | "join">("choose");
  const [scenarioId, setScenarioId] = useState(""); const [role, setRole] = useState<TeamRoomRole | "">(""); const [joinCode, setJoinCode] = useState("");
  const create = trpc.aclsTeam.create.useMutation(); const join = trpc.aclsTeam.join.useMutation();
  const start = trpc.aclsTeam.start.useMutation(); const answer = trpc.aclsTeam.answer.useMutation(); const skip = trpc.aclsTeam.skip.useMutation();
  const [fb, setFb] = useState<Feedback | null>(null);
  const remember = (c: string | null) => { setCode(c); try { c ? sessionStorage.setItem("acls-team-code", c) : sessionStorage.removeItem("acls-team-code"); } catch { /* optional */ } };
  const st = trpc.aclsTeam.state.useQuery({ code: code ?? "" }, { enabled: !!code, refetchInterval: (q) => (q.state.data?.status === "done" ? false : 2000), retry: 2 });
  const d = st.data;
  useEffect(() => { if (d && fb && fb.step !== d.step) setFb(null); }, [d, fb]);
  // Only a definite answer (room gone, or not a member) sends the learner back; a dropped connection keeps the room and retries.
  useEffect(() => { const c = st.error?.data?.code; if (code && (c === "NOT_FOUND" || c === "FORBIDDEN")) remember(null); }, [st.error]); // eslint-disable-line react-hooks/exhaustive-deps
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");

  const monitorState = useMemo(() => {
    if (!d) return null;
    let s = createAdultAclsSimulation(d.scenarioId as AdultAclsScenarioId, "team_leader", "guided");
    for (const c of d.appliedCommands) s = reduceAdultAclsSimulation(s, c as never);
    return s;
  }, [d]);

  const roleOptions = catalog.data?.roles ?? [];
  const wrap = "space-y-3 rounded-2xl border border-cyan-400/40 bg-slate-900 p-4 text-white";

  if (!code || !d) return <div className={wrap} data-testid="acls-team-room">
    <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-cyan-300"><Users className="h-4 w-4" /> Run a code with your team</p>
    <p className="text-sm text-slate-300">Everyone joins one room on their own phone or laptop. Each person takes a different role. The case moves on when everyone who is called has answered. Roles nobody takes are covered by the simulation.</p>
    {mode === "choose" && <div className="flex flex-wrap gap-2"><Button onClick={() => setMode("create")}>Host a room</Button><Button variant="outline" onClick={() => setMode("join")}>Join with a code</Button><Button variant="ghost" onClick={onClose}>Back</Button></div>}
    {mode === "create" && <div className="space-y-2"><label className="block text-xs text-slate-400">Case<select className="mt-1 block w-full rounded border border-slate-600 bg-slate-800 p-2 text-sm text-white" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}><option value="">Choose a case</option>{(catalog.data?.scenarios ?? []).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      <label className="block text-xs text-slate-400">Your role<select className="mt-1 block w-full rounded border border-slate-600 bg-slate-800 p-2 text-sm text-white" value={role} onChange={(e) => setRole(e.target.value as TeamRoomRole)}><option value="">Choose your role</option>{roleOptions.map((r) => <option key={r.role} value={r.role}>{r.title}</option>)}</select></label>
      <div className="flex gap-2"><Button disabled={!scenarioId || !role || create.isPending} onClick={() => create.mutate({ scenarioId, role: role as TeamRoomRole }, { onSuccess: (r) => remember(r.code), onError: fail })}>Create room</Button><Button variant="ghost" onClick={() => setMode("choose")}>Back</Button></div></div>}
    {mode === "join" && <div className="space-y-2"><label className="block text-xs text-slate-400">Room code<input className="mt-1 block w-full rounded border border-slate-600 bg-slate-800 p-2 font-mono text-lg uppercase tracking-widest text-white" maxLength={8} value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} /></label>
      <label className="block text-xs text-slate-400">Your role<select className="mt-1 block w-full rounded border border-slate-600 bg-slate-800 p-2 text-sm text-white" value={role} onChange={(e) => setRole(e.target.value as TeamRoomRole)}><option value="">Choose your role</option>{roleOptions.map((r) => <option key={r.role} value={r.role}>{r.title}</option>)}</select></label>
      <div className="flex gap-2"><Button disabled={joinCode.length < 4 || !role || join.isPending} onClick={() => join.mutate({ code: joinCode, role: role as TeamRoomRole }, { onSuccess: (r) => remember(r.code), onError: fail })}>Join</Button><Button variant="ghost" onClick={() => setMode("choose")}>Back</Button></div></div>}
    {st.isLoading && code && <p className="text-xs text-slate-400">Connecting…</p>}
  </div>;

  const leave = () => { remember(null); onClose(); };
  if (d.status === "lobby") return <div className={wrap} data-testid="acls-team-lobby">
    <p className="text-xs font-semibold uppercase tracking-wide text-cyan-300">{d.scenarioTitle}</p>
    <p className="text-sm text-slate-300">Share this code with your team:</p><p className="text-center font-mono text-4xl font-bold tracking-[0.3em]" aria-label="Room code">{d.code}</p>
    <ul className="space-y-1 text-sm">{d.members.map((m) => <li key={m.role} className="flex justify-between rounded bg-slate-800 px-3 py-1.5"><span>{m.name}{m.you ? " (you)" : ""}</span><span className="text-slate-400">{m.roleTitle}</span></li>)}</ul>
    {d.standIn.length > 0 && <p className="text-xs text-slate-400">Simulation covers: {d.standIn.join(", ")}.</p>}
    <div className="flex gap-2">{d.isHost ? <Button disabled={d.members.length < d.minPlayers || start.isPending} onClick={() => start.mutate({ code: d.code }, { onError: fail })}>{d.members.length < d.minPlayers ? `Waiting for ${d.minPlayers - d.members.length} more` : "Start the code"}</Button> : <p className="text-sm text-slate-300">Waiting for the host to start…</p>}<Button variant="ghost" onClick={leave}>Leave</Button></div>
  </div>;

  if (d.status === "done") return <div className={wrap} data-testid="acls-team-result">
    <p className="text-lg font-semibold">Code complete: {d.scenarioTitle}</p>
    <ul className="space-y-1 text-sm">{(d.results ?? []).map((r) => <li key={r.userId} className="flex justify-between rounded bg-slate-800 px-3 py-1.5"><span>{r.name} · {r.roleTitle}</span><span className={r.passed ? "text-emerald-300" : "text-amber-300"}>{r.correct}/{r.total} {r.passed ? "role cleared" : "not yet"}</span></li>)}</ul>
    <p className="text-xs text-slate-400">A cleared role counts toward Phase 2, just like a solo live run. Debrief together: what did the team do well, and what would you change?</p>
    <Button onClick={() => { void utils.aclsDrills.myProgress.invalidate(); void utils.practiceLab.getPhase2AutomationStatus.invalidate(); leave(); }}>Done</Button>
  </div>;

  const q = d.myQuestion;
  const waitingFor = d.members.filter((m) => m.needed && !m.answered).map((m) => m.name);
  return <div className="space-y-3" data-testid="acls-team-running">
    {monitorState && <AclsLiveMonitor state={monitorState} seed={d.code} />}
    <div className={wrap}>
      <p className="text-xs text-slate-400">Order {d.step + 1} of {d.totalSteps} · you are {d.members.find((m) => m.you)?.roleTitle}</p>
      {d.leaderLine ? <p className="text-base font-semibold">{d.leaderLine}</p> : <p className="text-base font-semibold text-cyan-200">Waiting for the team leader to give the next order…</p>}
      {q ? <div className="space-y-2"><p className="text-sm text-slate-200">{q.prompt}</p>
        {q.options.map((o, oi) => <button key={oi} type="button" disabled={answer.isPending} className="block min-h-11 w-full rounded-lg border border-slate-600 px-3 py-2 text-left text-sm hover:border-cyan-400" onClick={() => answer.mutate({ code: d.code, step: d.step, choice: oi }, { onSuccess: (r) => setFb({ ...r, chosen: oi, step: d.step }), onError: fail })}>{o}</button>)}
        <AclsFlagButton itemId={q.itemId} label="Flag an error in this question" /></div>
        : fb ? <div className="space-y-1"><p className={`text-sm ${fb.correct ? "text-emerald-300" : "text-amber-300"}`}>{fb.correct ? "Correct. " : "Not quite. "}{fb.why}</p><p className="text-xs text-slate-400">{waitingFor.length ? `Waiting for ${waitingFor.join(", ")}…` : "Moving on…"}</p></div>
        : <p className="text-sm text-slate-400">{d.members.some((m) => m.you && m.needed) ? "Moving on…" : "This one is not yours. Watch the monitor and back up your teammates."}{waitingFor.length > 0 && ` Waiting for ${waitingFor.join(", ")}.`}</p>}
      {d.previous.length > 0 && <p className="text-xs text-slate-500">Previous order: {d.previous.map((p) => `${p.roleTitle} ${p.correct ? "✓" : "✗"}`).join(" · ")}</p>}
      <div className="flex gap-2">{d.isHost && <Button size="sm" variant="outline" disabled={skip.isPending} onClick={() => skip.mutate({ code: d.code }, { onError: fail })}>Skip this order (someone is away)</Button>}<Button size="sm" variant="ghost" onClick={leave}>Leave</Button></div>
    </div>
  </div>;
}
