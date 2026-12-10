// @vitest-environment jsdom
import { useReducer, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AclsSbarHandover } from "./AclsSbarHandover";
import { SBAR_ANSWER, SBAR_LABEL, buildSbarCards } from "@shared/acls-sbar";
import { adultAclsComatose, createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "@shared/adult-acls-simulation-world";
import { getAdultAclsCaseDefinition } from "@shared/adult-acls-case-definitions";

afterEach(cleanup);
const w = { name: "Mercy", he: "she", He: "She", his: "her", him: "her", His: "Her" };
const start = () => {
  const base = [...getAdultAclsCaseDefinition("pea").honestPath.filter((c) => c.type !== "end_rehearsal"), { type: "obtain_ecg" }, { type: "assess", target: "mental_status" }].reduce((a, c) => reduceAdultAclsSimulation(a, c as AdultAclsCommand), createAdultAclsSimulation("pea", "team_leader", "standard"));
  const items = adultAclsComatose(base) ? ["icu_transfer", "temperature_control", "glucose", "eeg", "ct_head", "seizures", "neuro_review", "pci"] : ["icu_transfer", "glucose", "pci"];
  return reduceAdultAclsSimulation(base, { type: "plan_critical_care", items: items as never });
};
function Harness({ wrongFirst }: { wrongFirst?: boolean }) {
  const ref = useRef<AdultAclsState>(start());
  const [, force] = useReducer((n: number) => n + 1, 0);
  const act = async (c: AdultAclsCommand) => { ref.current = reduceAdultAclsSimulation(ref.current, c); force(); return ref.current; };
  void wrongFirst;
  return <AclsSbarHandover state={ref.current} w={w} comatose={adultAclsComatose(ref.current)} busy={false} act={act} attempts={ref.current.events.filter((e) => e.type === "sbar_handover").length} />;
}
const sortAll = (flip?: string) => {
  const s = start();
  const cards = buildSbarCards(s, w, adultAclsComatose(s));
  for (let i = 0; i < cards.length; i++) {
    const text = screen.queryByTestId("sbar-card")?.textContent; if (!text) break;
    const id = cards.find((c) => c.text === text)!.id;
    const section = id === flip ? "S" : SBAR_ANSWER[id];
    fireEvent.click(screen.getByText(section === "X" ? "Leave it out" : `${section} · ${SBAR_LABEL[section]}`));
  }
};

describe("SBAR handover card sort", () => {
  it("never shows more than a handful of buttons at once", () => {
    render(<Harness />);
    expect(document.querySelectorAll("button").length).toBeLessThanOrEqual(6);
  });
  it("a correct sort reaches the review and the handover is accepted", async () => {
    render(<Harness />);
    sortAll();
    expect(screen.getByTestId("sbar-review")).toBeTruthy();
    fireEvent.click(screen.getByText("Hand over to the nurse"));
    await waitFor(() => expect(screen.queryByTestId("sbar-feedback")).toBeNull());
  });
  it("a wrong card comes back with the reason, and only that card is re-asked", async () => {
    render(<Harness />);
    sortAll("a_vitals");
    fireEvent.click(screen.getByText("Hand over to the nurse"));
    await waitFor(() => expect(screen.getByTestId("sbar-feedback")).toBeTruthy());
    expect(screen.getByTestId("sbar-feedback").textContent).toMatch(/belongs under Assessment/);
    fireEvent.click(screen.getByText("Put those right"));
    expect(screen.getByTestId("sbar-card").textContent).toMatch(/heart rate/);
    expect(screen.getByText(/1 of 1/)).toBeTruthy();
  });
});
