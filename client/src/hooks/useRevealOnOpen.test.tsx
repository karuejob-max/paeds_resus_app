import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useRevealOnOpen } from "./useRevealOnOpen";

function Panel({ open }: { open: boolean }) {
  const ref = useRevealOnOpen<HTMLDivElement>(open);
  return open ? <div ref={ref}><textarea data-testid="f" /></div> : null;
}

describe("useRevealOnOpen", () => {
  it("scrolls the opened panel into view and focuses its first field", () => {
    const spy = vi.fn();
    (Element.prototype as any).scrollIntoView = spy;
    const { rerender, getByTestId } = render(<Panel open={false} />);
    expect(spy).not.toHaveBeenCalled();
    rerender(<Panel open />);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(getByTestId("f"));
  });
});
