/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { IersActivationPanel } from "./IersActivationPanel";

const { mutate, activations } = vi.hoisted(() => ({
  mutate: vi.fn(),
  activations: [] as Array<Record<string, unknown>>,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 1 } }) }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ iers: { listInstitutionActivations: { invalidate: vi.fn() }, listActions: { invalidate: vi.fn() } } }),
    iers: {
      listInstitutionActivations: { useQuery: () => ({ data: activations, isLoading: false }) },
      triggerActivation: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      advance: { useMutation: () => ({ mutate, isPending: false }) },
      listActionOwners: { useQuery: () => ({ data: [] }) },
    },
  },
}));

const live = (status: string) => ({ id: 7, activationType: "code_blue", location: "Ward 3", department: null, status, triggeredAt: new Date().toISOString() });

describe("IersActivationPanel call-off", () => {
  it("calls off a live activation only with a reason, and sends the chosen kind", () => {
    activations.splice(0, activations.length, live("responding"));
    render(<IersActivationPanel institutionId={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Call off this activation" }));
    const confirm = screen.getByRole("button", { name: "Call off and stand the team down" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Why is it being called off?"), { target: { value: "false_alarm" } });
    fireEvent.change(screen.getByLabelText("Reason for calling off"), { target: { value: "Monitor lead fell off, child well." } });
    fireEvent.click(screen.getByRole("button", { name: "Mark as false alarm" }));
    expect(mutate).toHaveBeenCalledWith({ institutionId: 3, activationEventId: 7, state: "false_alarm", note: "Monitor lead fell off, child well." });
  });

  it("does not offer a call-off once the patient is stabilized", () => {
    activations.splice(0, activations.length, live("stabilized"));
    render(<IersActivationPanel institutionId={3} />);
    expect(screen.queryByRole("button", { name: "Call off this activation" })).toBeNull();
  });
});
