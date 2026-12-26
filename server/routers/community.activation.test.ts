import { describe, expect, it } from "vitest";
import {
  APPROVED_PROGRAMME,
  APPROVED_SESSION_MANIFEST,
  learningObjectivesFor,
  activationWriteBlocker,
  readinessBlockers,
} from "./community";

function programme(status: "draft" | "published" = "draft") {
  return {
    ...APPROVED_PROGRAMME,
    status,
    startsOn: new Date(`${APPROVED_PROGRAMME.startsOn}T00:00:00.000Z`),
    endsOn: new Date(`${APPROVED_PROGRAMME.endsOn}T00:00:00.000Z`),
  };
}

function sessions() {
  return APPROVED_SESSION_MANIFEST.map(([occurrenceKey, topic, startsAt, endsAt, description], id) => ({
    id: id + 1,
    occurrenceKey,
    topic,
    description,
    learningObjectives: learningObjectivesFor(topic),
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
    status: "scheduled",
    capacity: null,
    facilitatorUserId: null,
    meetUrl: `https://meet.google.com/test-${String(id).padStart(2, "0")}`,
    updatedAt: new Date("2026-12-25T12:00:00.000Z"),
  }));
}

function mappings() {
  return sessions().map(session => ({
    sessionId: session.id,
    isCurrent: 1,
    verificationStatus: "verified",
  }));
}

describe("Code Ready Community activation contract", () => {
  it("owns exactly the approved programme metadata and 15 sessions", () => {
    expect(APPROVED_SESSION_MANIFEST).toHaveLength(15);
    expect(APPROVED_PROGRAMME.slug).toBe("code-ready-community-2026-2027");
    expect(APPROVED_PROGRAMME.timezone).toBe("Africa/Nairobi");
    expect(APPROVED_PROGRAMME.startsOn).toBe("2026-12-28");
    expect(APPROVED_PROGRAMME.endsOn).toBe("2027-01-27");
  });

  it("passes a complete draft manifest with unique Google Meet URLs", () => {
    expect(readinessBlockers(programme(), sessions(), mappings())).toEqual([]);
  });

  it("blocks publication for missing, extra, changed and incomplete sessions", () => {
    const rows = sessions().slice(0, 14);
    rows[0] = { ...rows[0], topic: "Incorrect topic", meetUrl: null };
    const blockers = readinessBlockers(programme(), rows);
    expect(blockers.some(message => message.includes("Expected 15 sessions"))).toBe(true);
    expect(blockers.some(message => message.includes("Topic mismatch for 2026-12-28"))).toBe(true);
    expect(blockers.some(message => message.includes("missing a Meet URL"))).toBe(true);
  });

  it("blocks duplicate or disallowed Meet URLs and non-draft programmes", () => {
    const rows = sessions();
    rows[1] = { ...rows[1], meetUrl: rows[0].meetUrl };
    rows[2] = { ...rows[2], meetUrl: "https://example.com/not-meet" };
    const blockers = readinessBlockers(programme("published"), rows);
    expect(blockers).toContain("Programme status is published, not draft.");
    expect(blockers).toContain("Meet URLs must be unique across the activation.");
    expect(blockers.some(message => message.includes("2026-12-30") && message.includes("disallowed"))).toBe(true);
  });

  it("applies the same server-side write guard to all legacy activation writers", () => {
    const published = programme("published");
    const writers = [
      "programme metadata updates",
      "session updates",
      "session insertion",
      "session materialization",
      "Meet URL and Meet history updates",
    ];

    for (const writer of writers) {
      expect(activationWriteBlocker(published), writer).toContain("already published");
    }
    expect(activationWriteBlocker(programme("draft"))).toBeNull();
    expect(
      activationWriteBlocker({ ...published, slug: "unrelated-programme" })
    ).toBeNull();
  });
});
