// @vitest-environment jsdom
import { useReducer, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AclsSystematicGuide } from "./AclsSystematicGuide";
import { createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "@shared/adult-acls-simulation-world";

afterEach(cleanup);
window.scrollTo = vi.fn() as never;
const profile = { name: "Akinyi", age: 34, sex: "female" as const, weightKg: 60, line: "34-year-old woman, about 60 kg" };

/** A real engine behind the guide, so what the learner sees is what the server would say. */
function Harness({ mode = "guided" as "guided" | "standard" }) {
  // Resume mid-case at the breathing step: an event already exists so the guide opens past the first checks.
  const ref = useRef<AdultAclsState>(reduceAdultAclsSimulation(createAdultAclsSimulation("rosc-post-arrest", "team_leader", mode), { type: "assess", target: "pulse" }));
  const [, force] = useReducer((n: number) => n + 1, 0);
  const act = async (c: AdultAclsCommand) => { ref.current = reduceAdultAclsSimulation(ref.current, c); force(); return ref.current; };
  return <AclsSystematicGuide state={ref.current} mode={mode} busy={false} act={act} commands={new Map()} monitor={<div />} profile={profile} />;
}

describe("oxygen is told as a device and a flow", () => {
  it("asks which device and how many litres, narrates it, and a different setting reads as a change", async () => {
    render(<Harness />);
    fireEvent.click(screen.getAllByText(/B · Breathing/)[0]);
    // Treating before looking: the team asks first, nothing is applied.
    fireEvent.click(screen.getByText("Give oxygen"));
    fireEvent.click(screen.getByText(/Nasal prongs/));
    fireEvent.click(screen.getByText(/^2 litres a minute/));
    expect(screen.getByText(/Before I change anything/)).toBeTruthy();
    // Look at the saturation, then treat.
    fireEvent.click(screen.getByText(/Put the finger probe on/));
    await waitFor(() => expect(screen.getByText((_, n) => n?.tagName === "P" && /The probe reads oxygen saturation \d+ percent, on room air/.test(n.textContent ?? ""))).toBeTruthy());
    fireEvent.click(screen.getByText("Give oxygen"));
    fireEvent.click(screen.getByText(/Nasal prongs/));
    fireEvent.click(screen.getByText(/^2 litres a minute/));
    await waitFor(() => expect(screen.getByText(/fits nasal prongs to Akinyi and sets the oxygen to 2 litres a minute/)).toBeTruthy());
    // The saturation reading is now out of date, and the button says so.
    expect(screen.getByText(/Put the finger probe on again/)).toBeTruthy();
    expect(screen.getByTestId("check-response-nudge")).toBeTruthy();
    // Turning it up reads as a change, never as "oxygen" a second time.
    fireEvent.click(screen.getByText(/Change the oxygen \(on nasal prongs at 2 litres a minute\)/));
    fireEvent.click(screen.getByText(/Nasal prongs/));
    fireEvent.click(screen.getByText(/^6 litres a minute/));
    await waitFor(() => expect(screen.getByText(/turns the oxygen up to 6 litres a minute/)).toBeTruthy());
  });

  it("guided practice says what the number means and what the next rung is", async () => {
    render(<Harness />);
    fireEvent.click(screen.getAllByText(/B · Breathing/)[0]);
    fireEvent.click(screen.getByText(/Put the finger probe on/));
    await waitFor(() => expect(screen.getByText(/below 94\. Give oxygen: choose a device and a flow rate/)).toBeTruthy());
  });

  it("the airway is told as a sentence, not as a label", () => {
    render(<Harness />);
    fireEvent.click(screen.getByText(/Nasopharyngeal airway \(NPA\)/));
    expect(screen.getByText(/You lubricate a nasopharyngeal airway and pass it gently/)).toBeTruthy();
    fireEvent.click(screen.getByText("Head-tilt chin-lift"));
    expect(screen.getByText(/You tilt Akinyi's head back and lift the chin to open the airway/)).toBeTruthy();
  });
});
