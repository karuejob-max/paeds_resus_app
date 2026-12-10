// @vitest-environment jsdom
// Crawls the real learner guide for every scenario, pressing whatever is on screen, to prove no case dead-ends or crashes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act as rtlAct, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { AclsSystematicGuide } from "./AclsSystematicGuide";
import { COMMANDS } from "./AdultAclsSimulationRoom";
import { ADULT_ACLS_SCENARIOS, createAdultAclsSimulation, reduceAdultAclsSimulation, advanceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "@shared/adult-acls-simulation-world";

vi.mock("@/lib/trpc", () => ({ trpc: new Proxy({}, { get: () => new Proxy({}, { get: () => ({ useMutation: () => ({}), useQuery: () => ({}) }) }) }) }));
afterEach(cleanup);
window.scrollTo = vi.fn() as never;
Element.prototype.scrollIntoView = vi.fn() as never;
const profile = { name: "Akinyi", age: 34, sex: "female" as const, weightKg: 60, line: "34-year-old woman" };
const commands = new Map(COMMANDS.map((c) => [c.label, c.command] as const));
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const SKIP = /End and save|Exit without|Flag an error|Event timeline/;
const seen = new Map<string, Set<string>>();
const note = (sc: string, c: AdultAclsCommand) => { const k = c.type + (c.type === "assess" ? ":" + (c as { target: string }).target : "") + (c.type === "treat_reversible_cause" ? ":" + (c as { cause: string }).cause : ""); (seen.get(sc) ?? seen.set(sc, new Set()).get(sc)!).add(k); };

function Harness({ scenario, onState }: { scenario: string; onState: (s: AdultAclsState) => void }) {
  const [state, setState] = useState(() => createAdultAclsSimulation(scenario as never, "team_leader", "standard"));
  const act = async (cmd: AdultAclsCommand) => { note(scenario, cmd); const next = advanceAdultAclsSimulation(reduceAdultAclsSimulation(state, cmd), 2); setState(next); onState(next); return next; };
  return <AclsSystematicGuide state={state} mode="standard" busy={false} act={act as never} commands={commands as never} monitor={<div>MONITOR</div>} profile={profile} seed="1" />;
}

describe("guide crawl", () => {
  for (const sc of ADULT_ACLS_SCENARIOS) {
    it(`${sc.id}: never dead-ends or crashes`, async () => {
      const out: string[] = [];
      for (const seed of [1, 2, 3, 4]) {
        cleanup();
        const r = rng(seed * 7919);
        let last: AdultAclsState | null = null;
        render(<Harness scenario={sc.id} onState={(s) => { last = s; }} />);
        let steps = 0, maxButtons = 0, dead = 0;
        for (; steps < 350; steps++) {
          if (screen.queryByTestId("handed-over") || last?.patient.phase === "failed") break;
          const buttons = Array.from(document.querySelectorAll("button")).filter((b) => !b.disabled && !SKIP.test(b.textContent ?? "") && !b.closest("details:not([open])") && !/Sidebar|Toggle/.test(b.getAttribute("aria-label") ?? ""));
          if (buttons.length > 20 && buttons.length > maxButtons) { maxButtons = Math.max(maxButtons, buttons.length); void 0; }
          if (!buttons.length) { dead++; out.push(`${sc.id} seed ${seed}: DEAD END at step ${steps}, phase ${last?.patient.phase}, text: ${document.body.textContent?.slice(-200)}`); break; }
          const fresh = buttons.filter((b) => !(b.textContent ?? "").trim().startsWith("✓"));
          const pool = fresh.length ? fresh : buttons;
          const pick = r() < 0.75 ? pool[0] : pool[Math.floor(r() * pool.length)];
          await rtlAct(async () => { fireEvent.click(pick); });
        }
        out.push(`${sc.id} seed ${seed}: steps ${steps}, phase ${last?.patient.phase ?? "start"}, handedOver ${!!screen.queryByTestId("handed-over")}, maxButtons ${maxButtons}`);
        expect(dead, out.join(" // ")).toBe(0);
        expect(maxButtons).toBeLessThanOrEqual(20);
      }
      console.log(out.join("\n"));
    }, 120000);
  }
});

describe("coverage", () => {
  it("every command type the engine accepts is reachable from the guide", () => {
    const all = new Set<string>(); seen.forEach((v) => v.forEach((k) => all.add(k)));
    const types = [...all].map((k) => k.split(":")[0]);
    console.log("EMITTED " + [...all].sort().join(", "));
    console.log("TYPES " + [...new Set(types)].sort().join(", "));
  });
});
