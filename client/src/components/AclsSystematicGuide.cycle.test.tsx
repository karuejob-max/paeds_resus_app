// @vitest-environment jsdom
import { useReducer, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AclsSystematicGuide } from "./AclsSystematicGuide";
import { createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsScenarioId, type AdultAclsState } from "@shared/adult-acls-simulation-world";

afterEach(cleanup);
window.scrollTo = vi.fn() as never;
Element.prototype.scrollIntoView = vi.fn() as never;
const profile = { name: "Daniel", age: 50, sex: "male" as const, weightKg: 76, line: "50-year-old man" };
const commands = new Map<string, AdultAclsCommand>([["Start CPR", { type: "start_cpr" }], ["Defibrillate", { type: "defibrillate" }], ["Epinephrine", { type: "give_epinephrine" }], ["Antiarrhythmic", { type: "give_antiarrhythmic" }]]);

function Harness({ scenario }: { scenario: AdultAclsScenarioId }) {
  const ref = useRef<AdultAclsState>(createAdultAclsSimulation(scenario, "team_leader", "standard"));
  const [, force] = useReducer((n: number) => n + 1, 0);
  const act = async (c: AdultAclsCommand) => { ref.current = reduceAdultAclsSimulation(ref.current, c); force(); return ref.current; };
  return <AclsSystematicGuide state={{ ...ref.current, events: ref.current.events }} mode="standard" busy={false} act={act} commands={commands} monitor={<div>MONITOR</div>} profile={profile} />;
}
// The case starts mid-arrest (resumed), so the guide opens on the compressions beat.
const resumedArrest = (scenario: AdultAclsScenarioId) => <Harness scenario={scenario} />;
const click = (t: string | RegExp) => fireEvent.click(screen.getByText(t));
// Testing Library's default wait is 1 second. A busy CI machine can take longer than that to re-render the guide, which made this file fail once in a while with nothing wrong in the code. A longer wait costs nothing when the screen is quick.
const waitSlow = (check: () => void) => waitFor(check, { timeout: 8000 });

describe("the arrest runs in cycles", () => {
  it("VF: compressions, rhythm check, shock, resume, then drugs and the airway while the chest keeps moving", async () => {
    // Put the guide into the arrest by checking pulse first, as a learner would.
    render(resumedArrest("vf-pulseless-vt"));
    click(/Look around the area/); click(/Feel for a pulse/); click(/Watch his chest|Watch her chest/);
    await waitSlow(() => expect(screen.getByText("Continue")).toBeTruthy());
    click("Continue");
    expect(screen.getByTestId("cycle-ribbon").textContent).toMatch(/Cycle 1 · compressions running/);
    click("Start CPR");
    await waitSlow(() => expect((screen.getByText(/Two minutes are up/) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText("Epinephrine")).toBeNull();
    click(/Two minutes are up/);
    expect(screen.getByTestId("cycle-ribbon").textContent).toMatch(/Cycle 1 · rhythm check/);
    expect(screen.queryByText("Defibrillate")).toBeNull();
    click(/Attach the monitor|Put the monitor on/);
    await waitSlow(() => expect(screen.getByText("Defibrillate")).toBeTruthy());
    click("Defibrillate");
    await waitSlow(() => expect(screen.getByText("Resume CPR now")).toBeTruthy());
    expect(screen.queryByText("Defibrillate")).toBeNull();
    click("Resume CPR now");
    await waitSlow(() => expect(screen.getByTestId("cycle-ribbon").textContent).toMatch(/Cycle 2 · compressions running/));
    expect(screen.getByText("Epinephrine")).toBeTruthy();
    expect(screen.getByTestId("airway-during-arrest")).toBeTruthy();
    expect(screen.getByTestId("cause-focus").textContent).toMatch(/the H's/);
  });

  it("non-shockable: no shock button press is needed, the check ends with 'No shock: resume CPR', and the airway waits until cycle 3", async () => {
    render(resumedArrest("asystole"));
    click(/Look around the area/); click(/Feel for a pulse/); click(/Watch his chest|Watch her chest/);
    await waitSlow(() => expect(screen.getByText("Continue")).toBeTruthy());
    click("Continue"); click("Start CPR");
    await waitSlow(() => expect((screen.getByText(/Two minutes are up/) as HTMLButtonElement).disabled).toBe(false));
    click(/Two minutes are up/);
    click(/Attach the monitor|Put the monitor on/);
    await waitSlow(() => expect(screen.getByText("No shock: resume CPR")).toBeTruthy());
    click("No shock: resume CPR");
    await waitSlow(() => expect(screen.getByTestId("cycle-ribbon").textContent).toMatch(/Cycle 2/));
    expect(screen.queryByTestId("airway-during-arrest")).toBeNull();
    click(/Two minutes are up/); click(/Attach the monitor|Put the monitor on/);
    await waitSlow(() => expect(screen.getByText("No shock: resume CPR")).toBeTruthy());
    click("No shock: resume CPR");
    await waitSlow(() => expect(screen.getByTestId("cycle-ribbon").textContent).toMatch(/Cycle 3/));
    expect(screen.getByTestId("airway-during-arrest")).toBeTruthy();
    expect(screen.getByTestId("cause-focus").textContent).toMatch(/T's in the chest/);
  });
});
