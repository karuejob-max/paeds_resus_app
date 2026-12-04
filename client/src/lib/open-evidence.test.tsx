// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEvidenceOpener } from "./open-evidence";

afterEach(() => vi.restoreAllMocks());

describe("useEvidenceOpener", () => {
  it("opens the tab on the click and points it at the file", async () => {
    const tab = { location: { href: "" }, close: vi.fn(), opener: {} } as unknown as Window;
    const open = vi.spyOn(window, "open").mockReturnValue(tab);
    const { result } = renderHook(() => useEvidenceOpener());
    await act(async () => { await result.current.open(async () => "https://files.example/a.pdf"); });
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(tab.location.href).toBe("https://files.example/a.pdf");
    expect(result.current.error).toBeNull();
  });

  it("offers a link when the browser blocks the tab", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const { result } = renderHook(() => useEvidenceOpener());
    await act(async () => { await result.current.open(async () => "https://files.example/a.pdf"); });
    expect(result.current.fallbackUrl).toBe("https://files.example/a.pdf");
    expect(result.current.error).toMatch(/blocked/i);
  });

  it("shows the failure and closes the blank tab instead of failing silently", async () => {
    const tab = { location: { href: "" }, close: vi.fn(), opener: {} } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(tab);
    const { result } = renderHook(() => useEvidenceOpener());
    await act(async () => { await result.current.open(async () => { throw new Error("Storage is unavailable"); }); });
    expect(result.current.error).toBe("Storage is unavailable");
    expect(tab.close).toHaveBeenCalled();
  });
});
