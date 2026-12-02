import { patientProfile } from "@shared/acls-patient-profile";
import { useEffect, useMemo, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { ecgSample, alarmLevel } from "@shared/acls-ecg";
import { buildTeamFeed } from "@shared/acls-team-feed";
import type { AdultAclsState } from "@shared/adult-acls-simulation-world";

const W = 600, H = 120, SECONDS = 4;
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A bedside monitor: moving ECG trace, vitals, QRS beep, alarms and the simulated team's callouts. */
export function AclsLiveMonitor({ state, seed }: { state: AdultAclsState; seed?: string }) {
  const who = seed ? patientProfile(seed, state.scenarioId) : null;
  const [sound, setSound] = useState(false);
  const pathRef = useRef<SVGPathElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const audio = useRef<{ ctx: AudioContext; lastBeat: number } | null>(null);
  const p = state.patient;
  const alarm = alarmLevel(p);
  const feed = useMemo(() => buildTeamFeed(state), [state]);
  const recent = feed.slice(-5).reverse();
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    let raf = 0; const start = performance.now();
    const draw = () => {
      const s = stateRef.current.patient; const now = (performance.now() - start) / 1000;
      const pts: string[] = [];
      for (let i = 0; i <= 300; i++) { const t = now - SECONDS + (i / 300) * SECONDS; const v = ecgSample(s.rhythm, Math.max(0, t), s.heartRate); pts.push(`${(i / 300 * W).toFixed(1)},${(H / 2 - v * H * 0.4).toFixed(1)}`); }
      pathRef.current?.setAttribute("d", "M" + pts.join("L"));
      const a = audio.current;
      if (a && ["sinus_rhythm", "sinus_tachycardia", "sinus_bradycardia", "supraventricular_tachycardia", "atrial_fibrillation", "atrial_flutter", "complete_heart_block", "ventricular_tachycardia"].includes(s.rhythm) && s.heartRate > 0 && s.pulse !== "absent") {
        const interval = 60 / Math.max(20, s.heartRate);
        if (now - a.lastBeat >= interval) { a.lastBeat = now; const o = a.ctx.createOscillator(), gn = a.ctx.createGain(); o.frequency.value = s.spo2 < 90 ? 600 : 880; gn.gain.value = 0.04; o.connect(gn).connect(a.ctx.destination); o.start(); o.stop(a.ctx.currentTime + 0.07); }
      }
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    draw();
    if (reduced) { const id = window.setInterval(draw, 1000); return () => window.clearInterval(id); }
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  // Continuous alarm tone on red alarms, only when the learner has turned sound on.
  useEffect(() => {
    if (!sound || alarm !== "red" || !audio.current) return;
    const { ctx } = audio.current; const id = window.setInterval(() => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "square"; o.frequency.value = 1000; g.gain.value = 0.02; o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.18); }, 1000);
    return () => window.clearInterval(id);
  }, [sound, alarm]);

  const toggleSound = () => {
    if (sound) { void audio.current?.ctx.close(); audio.current = null; setSound(false); return; }
    const Ctx = window.AudioContext ?? (window as any).webkitAudioContext; if (!Ctx) return;
    audio.current = { ctx: new Ctx(), lastBeat: 0 }; setSound(true);
  };
  useEffect(() => () => { void audio.current?.ctx.close(); }, []);

  const arrest = p.phase === "cardiac_arrest";
  return <div className={`rounded-2xl border-2 bg-black p-3 text-white ${alarm === "red" ? "border-red-500" : alarm === "amber" ? "border-amber-400" : "border-emerald-500/50"}`} data-testid="acls-live-monitor">
    {who && <p className="mb-1 text-xs text-slate-300" data-testid="acls-patient-line">Patient: <span className="font-semibold text-white">{who.name}</span>, {who.line}</p>}
    <div className="flex items-center justify-between text-xs">
      <span className="font-mono text-lg tabular-nums" aria-label="Simulation clock">{mmss(state.elapsedSeconds)}</span>
      <span className={`rounded px-2 py-0.5 font-semibold ${alarm === "red" ? "animate-pulse bg-red-600" : alarm === "amber" ? "bg-amber-500 text-black" : "bg-emerald-700"}`} role="status">{alarm === "red" ? (arrest ? "CARDIAC ARREST" : "LETHAL RHYTHM") : alarm === "amber" ? "ALARM" : "Monitoring"}</span>
      <button type="button" onClick={toggleSound} className="flex items-center gap-1 rounded border border-slate-600 px-2 py-1" aria-pressed={sound}>{sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}{sound ? "Sound on" : "Sound off"}</button>
    </div>
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`ECG trace: ${p.rhythm.replace(/_/g, " ")}`}><path ref={pathRef} fill="none" stroke="#34d399" strokeWidth="2" /></svg>
    <div className="mt-1 grid grid-cols-4 gap-2 text-center font-mono">
      <div><p className="text-[10px] text-slate-400">HR</p><p className="text-2xl text-emerald-400">{p.pulse === "absent" && arrest ? "--" : p.heartRate}</p></div>
      <div><p className="text-[10px] text-slate-400">BP</p><p className="text-2xl text-rose-300">{arrest ? "--/--" : `${p.systolicBp}/${p.diastolicBp}`}</p></div>
      <div><p className="text-[10px] text-slate-400">SpO₂</p><p className={`text-2xl ${p.spo2 < 90 ? "text-amber-300" : "text-cyan-300"}`}>{arrest ? "--" : `${p.spo2}%`}</p></div>
      <div><p className="text-[10px] text-slate-400">RR</p><p className="text-2xl text-yellow-300">{p.respiratoryRate}</p></div>
    </div>
    <div className="mt-3 rounded-lg bg-slate-900 p-2" aria-live="polite"><p className="text-[10px] uppercase tracking-wide text-slate-400">Your team</p>
      {recent.length === 0 ? <p className="text-sm text-slate-400">Team is ready and waiting for your lead.</p> : <ul className="space-y-1 text-sm">{recent.map((l, i) => <li key={`${l.at}-${i}`} className={l.urgent ? "font-semibold text-amber-300" : "text-slate-200"}><span className="font-mono text-xs text-slate-500">{mmss(l.at)}</span> <strong>{l.who}:</strong> {l.text}</li>)}</ul>}
    </div>
  </div>;
}
