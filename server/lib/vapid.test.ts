import { describe, expect, it } from "vitest";
import { ENV } from "../_core/env";
import { ensureVapidKeys } from "./vapid";

function fakeDb() {
  let stored: any = null;
  return {
    execute: async (query: any) => {
      const text = JSON.stringify(query);
      if (text.includes("INSERT IGNORE")) { stored ??= { subject: "mailto:x@y", publicKey: "pub", privateKey: "priv" }; return [[], []]; }
      return [stored ? [stored] : [], []];
    },
  };
}

describe("ensureVapidKeys", () => {
  it("does nothing without a database", async () => {
    expect(await ensureVapidKeys(null)).toBe("unavailable");
  });
  it("creates the keys once, then reuses them", async () => {
    const saved = { ...ENV };
    try {
      const db = fakeDb();
      expect(await ensureVapidKeys(db)).toBe("created");
      expect(ENV.iersVapidPublicKey).toBe("pub");
      Object.assign(ENV, { iersVapidSubject: "", iersVapidPublicKey: "", iersVapidPrivateKey: "" });
      expect(await ensureVapidKeys(db)).toBe("database");
    } finally {
      Object.assign(ENV, saved);
    }
  });
});
