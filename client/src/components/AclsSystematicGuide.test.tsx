// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AclsSystematicGuide } from "./AclsSystematicGuide";
import { createAdultAclsSimulation } from "@shared/adult-acls-simulation-world";

const state = () => createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard");
const setup = (s = state()) => {
  const act = vi.fn(async () => undefined);
  const utils = render(<AclsSystematicGuide state={s} mode="standard" busy={false} act={act} commands={new Map()} monitor={<div>MONITOR</div>} lastResult={null} />);
  return { act, ...utils };
};

afterEach(cleanup);
describe("AclsSystematicGuide", () => {
  it("starts at scene safety and shows no clinical findings, rhythm, or monitor", () => {
    setup();
    expect(screen.getByText(/What do you do first/)).toBeTruthy();
    expect(screen.queryByText("MONITOR")).toBeNull();
    expect(screen.queryByText(/Rhythm/i)).toBeNull();
    expect(screen.queryByText(/SpO/i)).toBeNull();
  });
  it("blocks the careless choice and moves on after the safe one", () => {
    setup();
    fireEvent.click(screen.getByText(/Go straight to the patient/));
    expect(screen.getByText(/Your safety comes first/)).toBeTruthy();
    expect(screen.queryByText(/Approach the patient/)).toBeNull();
    fireEvent.click(screen.getByText(/Check the scene is safe/));
    fireEvent.click(screen.getByText(/Approach the patient/));
    expect(screen.getByText(/Tap the shoulders/)).toBeTruthy();
  });
  it("an arrest scenario still starts at scene safety, not at CPR", () => {
    setup(createAdultAclsSimulation("asystole", "team_leader", "standard"));
    expect(screen.getByText(/What do you do first/)).toBeTruthy();
    expect(screen.queryByText(/No pulse: cardiac arrest/)).toBeNull();
  });
  it("a fresh arrest case stays on the breathing + pulse step after the first check, and only then reveals the arrest", () => {
    const fresh = createAdultAclsSimulation("asystole", "team_leader", "standard");
    const act = vi.fn(async () => undefined);
    const props = { mode: "standard" as const, busy: false, act, commands: new Map(), monitor: <div>MONITOR</div>, lastResult: null };
    const { rerender } = render(<AclsSystematicGuide state={fresh} {...props} />);
    for (const label of [/Check the scene is safe/, /Approach the patient/, /Stimulate the patient/, /^Next →$/, /^Shout for help/, /Next: breathing and pulse/]) fireEvent.click(screen.getByText(label));
    const afterBreathing = { ...fresh, observations: { breathing: 1 }, events: [{ timestamp: 2, type: "assessment", code: "assessment.breathing", codes: [], judgement: "ok", description: "", neutralText: "", correct: true }] } as never;
    rerender(<AclsSystematicGuide state={afterBreathing} {...props} />);
    expect(screen.queryByText(/No pulse: cardiac arrest/)).toBeNull();
    expect(screen.getByText(/Check pulse/)).toBeTruthy();
    const afterPulse = { ...(afterBreathing as object), observations: { breathing: 1, pulse: 1 } } as never;
    rerender(<AclsSystematicGuide state={afterPulse} {...props} />);
    fireEvent.click(screen.getByText(/No pulse: this is cardiac arrest/));
    expect(screen.getByText(/No pulse: cardiac arrest/)).toBeTruthy();
  });
  it("in a resumed cardiac arrest shows CPR first, and keeps the monitor and shock choices hidden until the rhythm is checked", () => {
    const s = { ...createAdultAclsSimulation("asystole", "team_leader", "standard"), events: [{ timestamp: 5, type: "assessment", code: "assessment.pulse", codes: [], judgement: "ok", description: "", neutralText: "", correct: true }] } as never;
    const act = vi.fn(async () => undefined);
    const commands = new Map<string, never>([["Start CPR", { type: "start_cpr" } as never], ["Defibrillate", { type: "defibrillate" } as never]]);
    render(<AclsSystematicGuide state={s} mode="standard" busy={false} act={act} commands={commands} monitor={<div>MONITOR</div>} lastResult={null} />);
    expect(screen.getByText(/No pulse: cardiac arrest/)).toBeTruthy();
    expect(screen.getByText("Start CPR")).toBeTruthy();
    expect(screen.queryByText("Defibrillate")).toBeNull();
    expect(screen.queryByText("MONITOR")).toBeNull();
    fireEvent.click(screen.getByText(/Shock \/ drugs/));
    expect(screen.getByText(/Check the rhythm first/)).toBeTruthy();
    expect(screen.queryByText("Defibrillate")).toBeNull();
  });
});
