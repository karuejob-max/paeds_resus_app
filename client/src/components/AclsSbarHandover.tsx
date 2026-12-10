import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Pill, Step } from "@/components/AclsCarePickers";
import type { AdultAclsCommand, AdultAclsState } from "@shared/adult-acls-simulation-world";
import { SBAR_HINT, SBAR_LABEL, SBAR_ANSWER, buildSbarCards, evaluateSbar, sbarScript, type SbarSection } from "@shared/acls-sbar";
import type { Who } from "@shared/acls-narrative";

const SECTIONS: SbarSection[] = ["S", "B", "A", "R", "X"];

/** The handover model: what a strong SBAR sounds like, built from the same cards. */
export function SbarScript({ state, w, comatose }: { state: AdultAclsState; w: Who; comatose: boolean }) {
  const script = sbarScript(buildSbarCards(state, w, comatose));
  return <div className="space-y-2" data-testid="sbar-script">
    {script.map((g) => <div key={g.section}><p className="text-xs font-bold uppercase tracking-wide text-slate-600">{g.section} · {SBAR_LABEL[g.section]}</p><ul className="ml-4 list-disc text-sm text-slate-800">{g.lines.map((l) => <li key={l}>{l}</li>)}</ul></div>)}
  </div>;
}

/**
 * The critical care nurse has arrived. The learner sorts what they know into S, B, A and R, one card at a time,
 * checks the finished handover, and hands over. Wrong cards come back one at a time with the reason.
 */
export function AclsSbarHandover({ state, w, comatose, busy, act, attempts }: { state: AdultAclsState; w: Who; comatose: boolean; busy: boolean; act: (c: AdultAclsCommand) => Promise<unknown>; attempts: number }) {
  const cards = buildSbarCards(state, w, comatose);
  const byId = new Map(cards.map((c) => [c.id, c.text] as const));
  const [placements, setPlacements] = useState<Record<string, SbarSection>>({});
  const [queue, setQueue] = useState<string[]>(() => cards.map((c) => c.id));
  const [size, setSize] = useState(cards.length);
  const [verdict, setVerdict] = useState<{ correct: number; total: number; wrong: { id: string; chosen?: SbarSection; right: SbarSection }[] } | null>(null);
  const place = (section: SbarSection) => { const id = queue[0]; if (!id) return; setPlacements((p) => ({ ...p, [id]: section })); setQueue((q) => q.slice(1)); };
  const handOver = async () => { await act({ type: "handover_sbar", placements }); setVerdict(evaluateSbar(placements)); };

  if (verdict && verdict.wrong.length > 0 && queue.length === 0) {
    return <div className="space-y-3" data-testid="sbar-feedback">
      <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">The nurse stops you. “{verdict.correct} of {verdict.total} items are where I expect them. Let me tell you what I could not use.”</p>
      <ul className="space-y-2 text-sm">{verdict.wrong.map((x) => <li key={x.id} className="rounded border border-slate-200 p-2"><span className="italic">“{byId.get(x.id)}”</span><br /><span className="text-slate-700">You put it under {x.chosen ? SBAR_LABEL[x.chosen] : "nothing"}. It belongs under <strong>{SBAR_LABEL[x.right]}</strong>: {SBAR_HINT[x.right]}</span></li>)}</ul>
      <Button type="button" disabled={busy} onClick={() => { setQueue(verdict.wrong.map((x) => x.id)); setSize(verdict.wrong.length); setVerdict(null); }}>Put those right</Button>
    </div>;
  }
  if (queue.length === 0) {
    return <div className="space-y-3" data-testid="sbar-review">
      <p className="text-sm font-medium">This is the handover you are about to give.</p>
      {(["S", "B", "A", "R"] as const).map((s) => { const ids = Object.keys(placements).filter((id) => placements[id] === s); return <div key={s}><p className="text-xs font-bold uppercase tracking-wide text-slate-600">{s} · {SBAR_LABEL[s]}</p>{ids.length ? <ul className="ml-4 list-disc text-sm">{ids.map((id) => <li key={id}>{byId.get(id)}</li>)}</ul> : <p className="ml-4 text-sm italic text-slate-500">Nothing here yet.</p>}</div>; })}
      <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={() => void handOver()}>Hand over to the nurse</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { setPlacements({}); setSize(cards.length); setQueue(cards.map((c) => c.id)); }}>Start the sort again</Button></div>
    </div>;
  }
  const id = queue[0];
  const done = size - queue.length;
  return <div className="space-y-3" data-testid="sbar-sort">
    <p className="rounded-md border border-slate-300 bg-slate-50 p-3 text-sm italic text-slate-800">The critical care nurse arrives to take {w.name}. “I have two minutes. Give me a handover I can act on: Situation, Background, Assessment, Recommendation.”{attempts > 0 ? " The nurse waits while you fix it." : ""}</p>
    <Step question={`Where does this belong? (${Math.min(done + 1, size)} of ${size})`}>
      <p className="w-full rounded border border-slate-300 bg-white p-3 text-sm font-medium text-slate-900" data-testid="sbar-card">{byId.get(id)}</p>
      {SECTIONS.map((s) => <Pill key={s} disabled={busy} onClick={() => place(s)}>{s === "X" ? "Leave it out" : `${s} · ${SBAR_LABEL[s]}`}</Pill>)}
    </Step>
    <p className="text-xs text-slate-500">S: {SBAR_HINT.S} B: {SBAR_HINT.B} A: {SBAR_HINT.A} R: {SBAR_HINT.R}</p>
  </div>;
}
export const SBAR_SECTIONS_COUNT = Object.keys(SBAR_ANSWER).length;
