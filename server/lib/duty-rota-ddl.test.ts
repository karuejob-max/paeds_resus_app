import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DUTY_ROTA_DDL } from "./duty-rota-ddl";

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

describe("duty rota DDL", () => {
  it("startup repair matches the migration script", async () => {
    const script = readFileSync("scripts/apply-0207-duty-rota.mjs", "utf8") + readFileSync("scripts/apply-0210-duty-rota-changes.mjs", "utf8");
    for (const statement of DUTY_ROTA_DDL) expect(squash(script)).toContain(squash(statement));
    expect(DUTY_ROTA_DDL).toHaveLength(6);
  });
});
