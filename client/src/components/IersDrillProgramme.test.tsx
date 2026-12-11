/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const stats = (median: number | null, measured: number, events: number, pct: number | null) => ({ events, measured, medianSeconds: median, p90Seconds: median, withinTargetPct: pct });

const data = vi.hoisted(() => ({
  schedules: {
    schedules: [] as any[],
    departments: [{ id: 1, departmentName: "PICU", isActive: true }],
    summary: { active: 0, overdue: 0, dueSoon: 0 },
  },
  trends: null as any,
  createSchedule: vi.fn(),
}));

// jsdom has no ResizeObserver; recharts' ResponsiveContainer needs one.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ iers: { listDrillSchedules: { invalidate: vi.fn() }, listDrills: { invalidate: vi.fn() }, getPilotReadiness: { invalidate: vi.fn() } } }),
    iers: {
      listDrillSchedules: { useQuery: () => ({ data: data.schedules, isLoading: false }) },
      createDrillSchedule: { useMutation: () => ({ mutate: data.createSchedule, isPending: false }) },
      setDrillScheduleActive: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      getResponseTrends: { useQuery: () => ({ data: data.trends, isLoading: false, error: null }) },
    },
  },
}));

import { IersDrillRhythmPanel } from "./IersDrillRhythmPanel";
import { IersResponseTrendsPanel } from "./IersResponseTrendsPanel";

afterEach(cleanup);

describe("IersDrillRhythmPanel", () => {
  it("lists each rhythm with its unit, scenario and overdue state", () => {
    data.schedules = {
      ...data.schedules,
      schedules: [{
        id: 5, departmentName: "PICU", scenarioType: "code_blue", cadence: "monthly", targetResponseSeconds: 180,
        isActive: true, status: "overdue", openDrill: { id: 9, status: "planned", scheduledAt: new Date("2026-12-01T08:00:00Z") },
        completedCount: 2, cancelledCount: 0, lastCompletedAt: new Date("2026-11-01T09:00:00Z"),
      }],
      summary: { active: 1, overdue: 1, dueSoon: 0 },
    };
    render(<IersDrillRhythmPanel institutionId={3} />);
    expect(screen.getByText("PICU · Code Blue")).toBeTruthy();
    expect(screen.getByText("Overdue")).toBeTruthy();
    expect(screen.getByText("1 overdue")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Pause/ })).toBeTruthy();
  });

  it("keeps the rhythm button disabled until the safety statement is confirmed", () => {
    render(<IersDrillRhythmPanel institutionId={3} />);
    const button = screen.getByRole("button", { name: /Set drill rhythm/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });
});

describe("IersResponseTrendsPanel", () => {
  it("shows an empty state when nothing has happened", () => {
    data.trends = { targetSeconds: 180, months: [], overall: { drill: stats(null, 0, 0, null), activation: stats(null, 0, 0, null) }, byUnit: [], departments: [] };
    render(<IersResponseTrendsPanel institutionId={3} />);
    expect(screen.getByText(/No completed drills or activations/)).toBeTruthy();
  });

  it("puts drills and real activations side by side, with a table view", () => {
    data.trends = {
      targetSeconds: 180,
      months: [{ month: "2026-12", drill: stats(95, 2, 2, 100), activation: stats(250, 1, 1, 0) }],
      overall: { drill: stats(95, 2, 2, 100), activation: stats(250, 1, 1, 0) },
      byUnit: [{ departmentId: 1, departmentName: "PICU", scenario: "code_blue", drill: stats(95, 2, 2, 100), activation: stats(250, 1, 1, 0) }],
      departments: [{ id: 1, departmentName: "PICU" }],
    };
    render(<IersResponseTrendsPanel institutionId={3} />);
    expect(screen.getAllByText("Drills").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Real activations").length).toBeGreaterThan(0);
    expect(screen.getByText("1m 35s")).toBeTruthy();
    expect(screen.getByText("4m 10s")).toBeTruthy();
    const row = screen.getByRole("row", { name: /PICU/ });
    expect(row.textContent).toContain("Code Blue");
    expect(row.textContent).toContain("4m 10s (4m 10s) · 0%");
  });
});
