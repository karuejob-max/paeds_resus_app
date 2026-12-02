import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * React error #310 ("rendered more hooks than the previous render") happens when a hook is called after an
 * early `return`. This guard fails if any useState/useEffect/useMemo in SimulationHub appears after the first
 * top-level early return of the component.
 */
describe("SimulationHub hook order", () => {
  it("declares every hook before the component's first early return", () => {
    const src = readFileSync(path.resolve(process.cwd(), "client/src/pages/SimulationHub.tsx"), "utf8");
    const start = src.indexOf("export default function SimulationHub");
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start);
    const firstEarlyReturn = body.search(/\n  (if \([^\n]*\) )?return[ (]/);
    expect(firstEarlyReturn).toBeGreaterThan(-1);
    const afterReturn = body.slice(firstEarlyReturn);
    const lateHooks = afterReturn.match(/\n  (const [^\n]*= )?use(State|Effect|Memo|Callback|Ref)\(/g) ?? [];
    expect(lateHooks).toEqual([]);
  });
});
