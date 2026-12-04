import { describe, expect, it, vi } from "vitest";

const pushNotice = vi.fn();
vi.mock("./notice", () => ({ pushNotice: (...a: unknown[]) => pushNotice(...a) }));
vi.mock("../email", () => ({ sendEmail: vi.fn(async () => ({ success: true })) }));

import { runBeforeStartSweep, runEveningBeforeSweep } from "./shift-reminders";

function fakeDb(entries: any[]) {
  const claimed = new Set<string>();
  return {
    execute: async (query: any) => {
      const text = (query?.queryChunks ?? []).map((c: any) => (typeof c === "string" ? c : c?.value ?? "")).join("");
      if (text.includes("INSERT IGNORE INTO shift_reminder_log")) {
        const key = JSON.stringify((query.queryChunks ?? []).filter((c: any) => c && typeof c === "object" && "value" in c).map((c: any) => c.value));
        if (claimed.has(key)) return [{ affectedRows: 0 }, []];
        claimed.add(key);
        return [{ affectedRows: 1 }, []];
      }
      if (text.includes("FROM institution_duty_entries")) return [entries, []];
      return [[], []];
    },
  };
}

const entry = { id: 1, userId: 9, dutyDate: "2026-12-07", label: "Night", startTime: "17:30", endTime: "07:30", email: "n@x.org", department: "OPD", ertRole: null };

describe("shift reminders", () => {
  it("reminds once the evening before, and not twice", async () => {
    pushNotice.mockResolvedValue({ sent: 1, skipped: null });
    const db = fakeDb([entry]);
    const now = new Date("2026-12-06T14:00:00Z"); // 17:00 on the 6th in Nairobi
    expect((await runEveningBeforeSweep(db, now)).sent).toBe(1);
    expect((await runEveningBeforeSweep(db, now)).sent).toBe(0);
    expect(pushNotice.mock.calls[0][2].tier).toBe("important");
  });
  it("short-notice reminders go only to emergency-team members, in the last 90 minutes", async () => {
    pushNotice.mockClear();
    pushNotice.mockResolvedValue({ sent: 1, skipped: null });
    const now = new Date("2026-12-07T13:30:00Z"); // 16:30 Nairobi, shift 17:30
    expect((await runBeforeStartSweep(fakeDb([entry]), now)).sent).toBe(0);
    expect((await runBeforeStartSweep(fakeDb([{ ...entry, ertRole: "airway" }]), now)).sent).toBe(1);
    expect(pushNotice.mock.calls[0][2].tier).toBe("critical");
    expect((await runBeforeStartSweep(fakeDb([{ ...entry, ertRole: "airway" }]), new Date("2026-12-07T10:00:00Z"))).sent).toBe(0);
  });
});
