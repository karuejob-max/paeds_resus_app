// @vitest-environment jsdom
import { useReducer, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AclsSystematicGuide } from "./AclsSystematicGuide";
import { createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "@shared/adult-acls-simulation-world";

afterEach(cleanup);
window.scrollTo = vi.fn() as never;
const profile = { name: "Daniel", age: 50, sex: "male" as const, weightKg: 76, line: "50-year-old man, about 76 kg" };

/** Arrest with CPR running, resumed mid-case, behind the real engine. */
function Harness() {
  const ref = useRef<AdultAclsState>([{ type: "start_cpr" }, { type: "resume_cpr" }, { type: "resume_cpr" }].reduce((st, c) => reduceAdultAclsSimulation(st, c as AdultAclsCommand), createAdultAclsSimulation("pea", "team_leader", "standard")));
  const [, force] = useReducer((n: number) => n + 1, 0);
  const act = async (c: AdultAclsCommand) => { ref.current = reduceAdultAclsSimulation(ref.current, c); force(); return ref.current; };
  return <AclsSystematicGuide state={ref.current} mode="standard" busy={false} act={act} commands={new Map()} monitor={<div />} profile={profile} />;
}
const p = (re: RegExp) => screen.getByText((_, n) => n?.tagName === "P" && re.test(n.textContent ?? ""));

describe("breaths and the advanced airway in a cardiac arrest", () => {
  it("offers a compression ratio before an airway, never the asynchronous rates", () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("Give breaths with a bag-mask and oxygen"));
    expect(screen.getByText(/30 compressions, then 2 breaths/)).toBeTruthy();
    expect(screen.queryByText(/One breath every 6 seconds/)).toBeNull();
  });

  it("walks airway, capnography, a flat trace, the fix and the rate, and marks only the latest reading", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("Place an endotracheal tube"));
    await waitFor(() => expect(p(/passes a tube between the cords/)).toBeTruthy());
    fireEvent.click(screen.getByText("Attach waveform capnography"));
    fireEvent.click(await screen.findByText("Read the capnography trace"));
    await waitFor(() => expect(p(/0 mmHg: No waveform at all/)).toBeTruthy());
    expect(screen.getAllByText("Latest")).toHaveLength(1);
    fireEvent.click(screen.getByText(/No trace at all: the tube is not in the trachea/));
    await waitFor(() => expect(p(/Correct read/)).toBeTruthy());
    fireEvent.click(screen.getByText("Pull the tube back and reposition it"));
    await waitFor(() => expect(p(/pulled back and repositioned|pulls the tube back/)).toBeTruthy());
    fireEvent.click(screen.getByText("Read the capnography trace again"));
    await waitFor(() => expect(p(/9 mmHg: A waveform is there but it is low/)).toBeTruthy());
    // The first reading is now marked as superseded; exactly one line is the latest.
    expect(screen.getAllByText(/Earlier reading, now updated/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Latest")).toHaveLength(1);
    fireEvent.click(screen.getByText("Give breaths through the airway at a set rate"));
    expect(screen.getByText(/One breath every 6 seconds/)).toBeTruthy();
  });
});
