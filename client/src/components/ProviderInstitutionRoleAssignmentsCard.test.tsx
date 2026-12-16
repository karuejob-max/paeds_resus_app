import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import ProviderInstitutionRoleAssignmentsCard from "./ProviderInstitutionRoleAssignmentsCard";

const { heads, mockUseMutation } = vi.hoisted(() => ({
  heads: vi.fn(),
  mockUseMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({}),
    institutionAccountability: {
      getMyDepartmentHeadAssignments: { useQuery: heads },
      respondToDepartmentHeadAssignment: { useMutation: mockUseMutation },
    },
    institutionLearning: {
      getMyEducationCoordinatorAssignments: { useQuery: () => ({ data: [], isLoading: false }) },
      respondToEducationCoordinatorAssignment: { useMutation: mockUseMutation },
    },
    institution: {
      getMyDepartmentResponseAssignments: { useQuery: () => ({ data: [], isLoading: false }) },
      respondToDepartmentResponseCoordinatorAssignment: { useMutation: mockUseMutation },
    },
  },
}));

const pendingHead = { id: 3, institutionId: 42, institutionName: "Consolata Hospital", departmentName: "Paediatric Ward", roleKey: "department_head", assignmentStatus: "pending_acceptance" };

describe("ProviderInstitutionRoleAssignmentsCard", () => {
  afterEach(cleanup);

  it("answers in place by default", () => {
    heads.mockReturnValue({ data: [pendingHead], isLoading: false });
    render(<ProviderInstitutionRoleAssignmentsCard />);
    expect(screen.getByRole("button", { name: /Accept/ })).toBeTruthy();
  });

  it("in My Shift, sends a pending appointment to that hospital's workspace instead of answering it", () => {
    heads.mockReturnValue({ data: [pendingHead], isLoading: false });
    render(<ProviderInstitutionRoleAssignmentsCard answerInWorkspace />);
    expect(screen.queryByRole("button", { name: /^Accept$/ })).toBeNull();
    const link = screen.getByRole("link", { name: /Answer in hospital workspace/ });
    expect(link.getAttribute("href")).toBe("/institution?institutionId=42&workspace=member&focus=role-offer");
    expect(screen.getByText(/Consolata Hospital's workspace/)).toBeTruthy();
  });
});
