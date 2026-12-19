/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    enrollment: {
      adminMarkBlsDoneElsewhere: {
        useMutation: (opts: { onSuccess?: () => void }) => ({ isPending: false, mutate: (input: unknown) => { h.mutate(input); opts.onSuccess?.(); } }),
      },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { AdminBlsDoneElsewhereButton, DoneElsewhereBadge } from "./AdminBlsDoneElsewhere";

beforeEach(() => h.mutate.mockReset());
afterEach(cleanup);

describe("AdminBlsDoneElsewhereButton", () => {
  it("closes the enrolment with an optional month, and has no marketing option at all", () => {
    const onDone = vi.fn();
    render(<AdminBlsDoneElsewhereButton enrollmentId={7} onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark BLS done elsewhere" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText(/not added to any marketing list/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Month done/), { target: { value: "2025-06" } });
    fireEvent.click(screen.getByRole("button", { name: "Close enrolment" }));
    expect(h.mutate).toHaveBeenCalledWith({ enrollmentId: 7, month: "2025-06" });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("works without a month", () => {
    render(<AdminBlsDoneElsewhereButton enrollmentId={7} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark BLS done elsewhere" }));
    fireEvent.click(screen.getByRole("button", { name: "Close enrolment" }));
    expect(h.mutate).toHaveBeenCalledWith({ enrollmentId: 7, month: undefined });
  });
});

describe("DoneElsewhereBadge", () => {
  it("labels the closed enrolment, with the month when known", () => {
    const { rerender } = render(<DoneElsewhereBadge month="2025-03" />);
    expect(screen.getByText("BLS done elsewhere · 2025-03")).toBeTruthy();
    rerender(<DoneElsewhereBadge />);
    expect(screen.getByText("BLS done elsewhere")).toBeTruthy();
  });
});
