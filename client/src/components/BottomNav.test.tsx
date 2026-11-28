// @vitest-environment jsdom
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getNavModel } from "@/lib/navigation";

const ctxHolder: { value: unknown } = { value: null };

vi.mock("@/components/nav/useNavContext", () => ({
  useNavContext: () => ctxHolder.value,
}));
vi.mock("@/components/nav/MoreSheet", () => ({
  MoreSheet: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="Menu sheet" /> : null),
}));

import { BottomNav } from "./BottomNav";

function setCtx(workspace: "provider" | "institution" | null, isAuthenticated = true) {
  ctxHolder.value = {
    isAuthenticated,
    model: getNavModel({ isAuthenticated, workspace }),
  };
}

function renderAt(path: string) {
  const { hook } = memoryLocation({ path });
  return render(
    <Router hook={hook}>
      <BottomNav />
    </Router>,
  );
}

afterEach(() => {
  cleanup();
  delete document.body.dataset.bottomNav;
});

describe("BottomNav", () => {
  it("renders four destinations plus More, with ResusGPS in the centre", () => {
    setCtx("provider");
    renderAt("/home");
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const items = Array.from(nav.querySelectorAll("a, button")).map((el) => el.textContent?.trim());
    expect(items).toEqual(["Today", "Learn", "ResusGPS", "Report", "More"]);
    expect(screen.getByRole("link", { name: /ResusGPS emergency guidance/ }).getAttribute("href")).toBe("/resus");
  });

  it("marks the current tab with aria-current and reserves space for itself", () => {
    setCtx("provider");
    renderAt("/code-signal");
    expect(screen.getByRole("button", { name: /^Report/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Today" }).getAttribute("aria-current")).toBeNull();
    expect(document.body.dataset.bottomNav).toBe("true");
  });

  it("Report opens a chooser offering both Care Signal and Code Signal", () => {
    setCtx("provider");
    renderAt("/home");
    // the sheet itself is real here (only MoreSheet is mocked)
    fireEvent.click(screen.getByRole("button", { name: /^Report/ }));
    expect(screen.getByRole("link", { name: /Care Signal/ }).getAttribute("href")).toBe("/care-signal");
    expect(screen.getByRole("link", { name: /Code Signal/ }).getAttribute("href")).toBe("/code-signal");
  });

  it("keeps Learn lit inside the learning area and lights More for pages only it holds", () => {
    setCtx("provider");
    const a = renderAt("/fellowship/course/4");
    expect(screen.getByRole("link", { name: "Learn" }).getAttribute("aria-current")).toBe("page");
    a.unmount();
    renderAt("/my-cpd");
    expect(screen.getByRole("button", { name: /More/ }).getAttribute("class")).toContain("text-foreground");
    expect(screen.getByRole("link", { name: "Learn" }).getAttribute("aria-current")).toBeNull();
  });

  it("opens the More sheet", () => {
    setCtx("provider");
    renderAt("/home");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("renders nothing for institution and signed-out visitors", () => {
    setCtx("institution");
    const a = renderAt("/institution");
    expect(a.container.querySelector("nav")).toBeNull();
    a.unmount();
    setCtx(null, false);
    const b = renderAt("/");
    expect(b.container.querySelector("nav")).toBeNull();
    expect(document.body.dataset.bottomNav).toBeUndefined();
  });
});
