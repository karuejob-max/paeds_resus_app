// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AclsSystematicGuide } from "./AclsSystematicGuide";
import { createAdultAclsSimulation, type AdultAclsState } from "@shared/adult-acls-simulation-world";

afterEach(cleanup);
window.scrollTo = vi.fn() as never;
const profile = { name: "Akinyi", age: 34, sex: "female" as const, weightKg: 60, line: "34-year-old woman, about 60 kg" };
const event = (type: string, description = "") => ({ timestamp: 5, type, code: type, codes: [], judgement: "ok", description, neutralText: "", correct: true });
const commands = new Map<string, never>([["Start CPR", { type: "start_cpr" } as never], ["Defibrillate", { type: "defibrillate" } as never], ["Treat hypovolaemia", { type: "treat_reversible_cause", cause: "hypovolaemia" } as never]]);
const base = (state: AdultAclsState, act = vi.fn(async () => undefined as unknown), mode: "guided" | "standard" = "standard") =>
  ({ state, mode, busy: false, act, commands, monitor: <div>MONITOR</div>, profile });

describe("AclsSystematicGuide (story)", () => {
  it("opens as a story with no vitals, rhythm, monitor, diagnosis or step names", () => {
    const state = createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard");
    render(<AclsSystematicGuide {...base(state)} />);
    expect(screen.getByText(/bedside of Akinyi, 34/)).toBeTruthy();
    expect(screen.getByText("What do you do?")).toBeTruthy();
    expect(screen.queryByText("MONITOR")).toBeNull();
    expect(screen.queryByText(/cardiac arrest|bradycardia|rhythm|SpO/i)).toBeNull();
    expect(screen.queryByText(/Airway|Breathing|Circulation/)).toBeNull();
  });

  it("does not let the learner touch the patient before checking the area, and sends nothing to the server", () => {
    const act = vi.fn(async () => undefined as unknown);
    render(<AclsSystematicGuide {...base(createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard"), act)} />);
    fireEvent.click(screen.getByText(/Feel for a pulse at the neck/));
    expect(screen.getByText(/fluid all over the floor/)).toBeTruthy();
    expect(act).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(/Look around the area/));
    expect(screen.getByText(/You scan the area/)).toBeTruthy();
  });

  it("tells a missing pulse as a story, never as a labelled arrest", async () => {
    const fresh = createAdultAclsSimulation("asystole", "team_leader", "standard");
    const checked = { ...fresh, observations: { breathing: 1, pulse: 1 }, events: [event("assessment"), event("assessment")] } as unknown as AdultAclsState;
    const act = vi.fn(async (cmd: unknown) => ({ ...fresh, observations: { breathing: 1, pulse: 1 } }) as unknown);
    const { rerender } = render(<AclsSystematicGuide {...base(fresh, act)} />);
    fireEvent.click(screen.getByText(/Look around the area/));
    fireEvent.click(screen.getByText(/Watch her chest/));
    fireEvent.click(screen.getByText(/Feel for a pulse/));
    await waitFor(() => expect(act).toHaveBeenCalledTimes(2));
    rerender(<AclsSystematicGuide {...base(checked, act)} />);
    expect(screen.getByText(/Everyone is looking at you/)).toBeTruthy();
    fireEvent.click(screen.getByText("Continue"));
    expect(screen.getByText(/is not breathing and has no pulse/)).toBeTruthy();
    expect(screen.queryByText(/cardiac arrest/i)).toBeNull();
    expect(screen.queryByText("Defibrillate")).toBeNull();
    expect(screen.queryByText("MONITOR")).toBeNull();
  });

  it("explains a rejected cause treatment in the team's voice, without naming the right cause", () => {
    const resumed = { ...createAdultAclsSimulation("pea", "team_leader", "standard"), events: [event("assessment"), event("critical_failure", "Assess at least one cue relevant to the selected cause before treating it")] } as unknown as AdultAclsState;
    const { rerender } = render(<AclsSystematicGuide {...base(resumed)} />);
    fireEvent.click(screen.getByText("Move on"));
    fireEvent.click(screen.getByText("Move on"));
    fireEvent.click(screen.getByText("Move on"));
    const later = { ...resumed, events: [...resumed.events, event("critical_failure", "Assess at least one cue relevant to the selected cause before treating it")] } as unknown as AdultAclsState;
    rerender(<AclsSystematicGuide {...base(later)} />);
    expect(screen.getByText(/Do we know why this happened to Akinyi/)).toBeTruthy();
    expect(screen.queryByText(/Assess at least one cue/)).toBeNull();
  });

  it("lets the quietest person on the team speak up in the causes step, and the learner can listen or decline", async () => {
    const resumed = { ...createAdultAclsSimulation("reversible-cause-arrest", "team_leader", "standard"), events: [event("assessment")] } as unknown as AdultAclsState;
    const act = vi.fn(async () => ({ ...resumed, observations: { trachea: "x" } }) as unknown);
    const { rerender } = render(<AclsSystematicGuide {...base(resumed, act)} seed="5" />);
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByText("Move on"));
    expect(screen.queryByText(/speaks up/)).toBeNull();
    const busyLater = { ...resumed, events: [...resumed.events, event("assessment"), event("cause_assessment"), event("assessment")] } as unknown as AdultAclsState;
    rerender(<AclsSystematicGuide {...base(busyLater, act)} seed="5" />);
    const first = screen.getByText(/speaks up/).textContent;
    fireEvent.click(screen.getByText(/Not now, I'm busy/));
    // The same voice is never repeated once heard; nothing is sent to the server for a declined suggestion.
    expect(screen.queryAllByText(/speaks up/).every((n) => n.textContent !== first)).toBe(true);
    expect(act).not.toHaveBeenCalled();
  });

  it("returns to airway, breathing and circulation after a pulse comes back, so post-ROSC actions are reachable", () => {
    const arrest = { ...createAdultAclsSimulation("asystole", "team_leader", "standard"), events: [event("assessment")] } as unknown as AdultAclsState;
    const { rerender } = render(<AclsSystematicGuide {...base(arrest)} />);
    expect(screen.getByText(/is not breathing and has no pulse/)).toBeTruthy();
    const rosc = { ...arrest, patient: { ...arrest.patient, phase: "post_rosc", pulse: "reduced", rhythm: "sinus_rhythm" } } as unknown as AdultAclsState;
    rerender(<AclsSystematicGuide {...base(rosc)} />);
    expect(screen.getByText(/feel a pulse return/)).toBeTruthy();
    expect(screen.getByText(/You look at Akinyi's airway/)).toBeTruthy();
  });

  it("opens at the top of the page and brings each new line of story into view", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView as never;
    render(<AclsSystematicGuide {...base(createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard"))} />);
    expect(window.scrollTo).toHaveBeenCalled();
    scrollIntoView.mockClear();
    fireEvent.click(screen.getByText(/Look around the area/));
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: "center" })));
  });

  it("tells the learner when an action is taking too long, instead of hanging silently", () => {
    vi.useFakeTimers();
    try {
      const state = createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard");
      render(<AclsSystematicGuide {...base(state)} busy />);
      expect(screen.queryByText(/taking longer than usual/)).toBeNull();
      act(() => { vi.advanceTimersByTime(16000); });
      expect(screen.getByText(/taking longer than usual/)).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });

  it("asks what now once after a check, and not again on the next step", () => {
    const fresh = createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard");
    const state = { ...fresh, events: [event("assessment"), event("oxygen"), event("reassessment", "Reassessed")] } as unknown as AdultAclsState;
    render(<AclsSystematicGuide {...base(state)} />);
    fireEvent.click(screen.getByText("Move on"));
    expect(screen.queryByText(/What now for/)).toBeNull();
  });
});
