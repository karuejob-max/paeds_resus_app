// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PacerPanel } from "@/components/AclsCarePickers";
import { createAdultAclsSimulation, reduceAdultAclsSimulation } from "@shared/adult-acls-simulation-world";

const base = () => reduceAdultAclsSimulation(createAdultAclsSimulation("high-grade-av-block"), { type: "assess", target: "rhythm" });
describe("PacerPanel", () => {
  it("asks for a rate first, then shows the current and the two capture checks", () => {
    const onGive = vi.fn();
    const { rerender } = render(<PacerPanel state={base()} busy={false} onGive={onGive} />);
    fireEvent.click(screen.getByText(/Start pacing at 70/));
    expect(onGive).toHaveBeenCalledWith({ type: "pace", rate: 70 });
    const on = reduceAdultAclsSimulation(base(), { type: "pace" });
    rerender(<PacerPanel state={on} busy={false} onGive={onGive} />);
    expect(screen.getByTestId("pacer-ma").textContent).toContain("20 mA");
    fireEvent.click(screen.getByRole("button", { name: /Turn the current up by/ }));
    expect(onGive).toHaveBeenCalledWith({ type: "adjust_pacer", deltaMa: 10 });
    fireEvent.click(screen.getByText(/Feel for a pulse/));
    expect(onGive).toHaveBeenCalledWith({ type: "check_pacer", kind: "mechanical" });
    fireEvent.click(screen.getByText(/QRS after each spike/));
    expect(onGive).toHaveBeenCalledWith({ type: "check_pacer", kind: "electrical" });
  });
});
