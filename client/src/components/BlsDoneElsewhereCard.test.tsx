/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  closable: null as null | { id: number; paymentStatus: string | null; amountPaid: number },
  mutate: vi.fn(),
  succeed: true,
}));

vi.mock("@/lib/trpc", () => {
  const invalidate = vi.fn(async () => undefined);
  return {
    trpc: {
      useUtils: () => ({
        enrollment: { getBlsDoneElsewhere: { invalidate }, getByUserId: { invalidate } },
        trainingJourney: { getMine: { invalidate } },
        payments: { getMyUnifiedPaymentLedger: { invalidate } },
      }),
      enrollment: {
        getBlsDoneElsewhere: { useQuery: () => ({ data: { closable: h.closable, closure: null } }) },
        markBlsDoneElsewhere: {
          useMutation: (opts: { onSuccess?: () => Promise<void> | void }) => ({
            isPending: false,
            mutate: (input: unknown) => {
              h.mutate(input);
              if (h.succeed) void opts.onSuccess?.();
            },
          }),
        },
      },
    },
  };
});
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// Radix measures the checkbox with ResizeObserver, which jsdom does not provide.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

import { BLS_DONE_ELSEWHERE_MESSAGE, BlsDoneElsewhereCard } from "./BlsDoneElsewhereCard";

beforeEach(() => {
  h.closable = { id: 42, paymentStatus: "pending", amountPaid: 0 };
  h.mutate.mockReset();
  h.succeed = true;
});
afterEach(cleanup);

describe("BlsDoneElsewhereCard", () => {
  it("shows nothing when there is no BLS enrolment to close", () => {
    h.closable = null;
    const { container } = render(<BlsDoneElsewhereCard />);
    expect(container.textContent).toBe("");
  });

  it("offers the option, and asks for no card number or code", () => {
    const { container } = render(<BlsDoneElsewhereCard />);
    expect(screen.getByText("Already did BLS somewhere else?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "I did BLS elsewhere" }));
    // The only typed field is the month. No text, number or file field for a card, code or certificate.
    const typed = [...container.querySelectorAll("input")].map((input) => input.type).filter((type) => type !== "checkbox");
    expect(typed).toEqual(["month"]);
    expect(screen.queryByLabelText(/card number|card code|certificate/i)).toBeNull();
    expect(screen.getByLabelText(/When did you do it/)).toBeTruthy();
  });

  it("starts with the marketing box unticked and sends no consent unless it is ticked", () => {
    render(<BlsDoneElsewhereCard />);
    fireEvent.click(screen.getByRole("button", { name: "I did BLS elsewhere" }));
    const box = screen.getByRole("checkbox", { name: "Send me Code Ready news" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Close this enrolment" }));
    expect(h.mutate).toHaveBeenCalledWith({ enrollmentId: 42, month: undefined, marketingOptIn: false });
  });

  it("sends the month and the consent when the learner provides them", () => {
    render(<BlsDoneElsewhereCard />);
    fireEvent.click(screen.getByRole("button", { name: "I did BLS elsewhere" }));
    fireEvent.change(screen.getByLabelText(/When did you do it/), { target: { value: "2025-03" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Send me Code Ready news" }));
    fireEvent.click(screen.getByRole("button", { name: "Close this enrolment" }));
    expect(h.mutate).toHaveBeenCalledWith({ enrollmentId: 42, month: "2025-03", marketingOptIn: true });
  });

  it("afterwards shows the Code Ready message with a link, even once the enrolment is gone", async () => {
    render(<BlsDoneElsewhereCard />);
    fireEvent.click(screen.getByRole("button", { name: "I did BLS elsewhere" }));
    fireEvent.click(screen.getByRole("button", { name: "Close this enrolment" }));
    h.closable = null; // the refetch no longer finds a closable enrolment
    const message = await screen.findByText(BLS_DONE_ELSEWHERE_MESSAGE);
    expect(message.textContent).toBe("Your AHA card proves you passed. Code Ready proves you're ready.");
    const link = screen.getByRole("link", { name: /Code Ready/ });
    expect(link.getAttribute("href")).toBe("/code-ready");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Close this enrolment" })).toBeNull());
  });

  it("keeps the form and shows no message when saving fails", () => {
    h.succeed = false;
    render(<BlsDoneElsewhereCard />);
    fireEvent.click(screen.getByRole("button", { name: "I did BLS elsewhere" }));
    fireEvent.click(screen.getByRole("button", { name: "Close this enrolment" }));
    expect(screen.queryByText(BLS_DONE_ELSEWHERE_MESSAGE)).toBeNull();
    expect(screen.getByRole("button", { name: "Close this enrolment" })).toBeTruthy();
  });
});
