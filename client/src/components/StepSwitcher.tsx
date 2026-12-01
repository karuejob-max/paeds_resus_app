import { useEffect, useState, type ReactNode } from "react";

export interface SetupStep { key: string; label: string; content: ReactNode; state?: "done" | "attention" | "todo"; hint?: string }

/**
 * One step at a time instead of one very long page. The step in the link's #hash (for example #team-setup-rota) opens itself,
 * so a "fix it here" link from any screen lands on the right step.
 */
export function StepSwitcher({ steps, idPrefix, ariaLabel }: { steps: SetupStep[]; idPrefix: string; ariaLabel: string }) {
  const fromHash = () => steps.find(s => window.location.hash === `#${idPrefix}-${s.key}`)?.key;
  const firstToDo = () => steps.find(s => s.state && s.state !== "done")?.key ?? steps[0].key;
  const [active, setActive] = useState(() => fromHash() ?? firstToDo());
  // Once the status arrives, open the first step that needs work (unless the link asked for a step or the person already chose one).
  const [chosen, setChosen] = useState(() => Boolean(fromHash()));
  const statusKey = steps.map(s => s.state ?? "").join(",");
  useEffect(() => { if (!chosen) setActive(firstToDo()); }, [statusKey]);
  useEffect(() => {
    const onHash = () => {
      const key = fromHash() ?? steps[0].key;
      setChosen(true);
      setActive(key);
      window.setTimeout(() => document.getElementById(`${idPrefix}-${key}`)?.scrollIntoView({ block: "start" }), 50);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  });
  const current = steps.find(s => s.key === active) ?? steps[0];
  return (
    <div className="min-w-0 space-y-4">
      <div role="tablist" aria-label={ariaLabel} className="sticky top-2 z-10 flex min-w-0 flex-wrap gap-2 rounded-lg border bg-background/95 p-2 text-xs shadow-sm backdrop-blur sm:text-sm">
        {steps.map((s, i) => (
          <button key={s.key} type="button" role="tab" aria-selected={s.key === current.key} onClick={() => { setChosen(true); setActive(s.key); }}
            className={`rounded-md px-2 py-1.5 font-medium ${s.key === current.key ? "bg-primary text-primary-foreground" : "text-primary hover:bg-muted"}`}>
            <span aria-hidden className="mr-1">{s.state === "done" ? "✓" : s.state === "attention" ? "!" : ""}</span>Step {i + 1}: {s.label}
          </button>
        ))}
      </div>
      {current.hint ? <p className={`text-xs ${current.state === "attention" ? "text-amber-800" : "text-muted-foreground"}`}>{current.hint}</p> : null}
      <section id={`${idPrefix}-${current.key}`} className="scroll-mt-24 space-y-3">{current.content}</section>
    </div>
  );
}
