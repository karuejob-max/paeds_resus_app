import { describe, expect, it } from "vitest";
import { planTeammateNotes, TEAMMATE_NOTES_MAX_PER_HOUR } from "./teammate-cleared";

const base = { clearerUserId: 1, clearerFirstName: "Brian", trackId: "bls_world", scenarioId: "choking-adult", situationTitle: "Choking", score: 88, playPath: "/bls-practice?situation=choking-adult" };
const mate = (userId: number, over = {}) => ({ userId, alreadyCleared: false, alreadyToldAbout: false, notesLastHour: 0, ...over });

describe("planTeammateNotes", () => {
  it("tells a teammate who has not cleared it, by first name, with a link to play it", () => {
    const [n] = planTeammateNotes({ ...base, teammates: [mate(2)] });
    expect(n).toMatchObject({ userId: 2, title: "Brian cleared a situation on your team", actionUrl: base.playPath });
    expect(n.body).toContain('"Choking" with 88%');
    expect(n.dedupeKey).toBe("teammate_cleared:2:1:bls_world:choking-adult");
  });
  it("never tells the person who cleared it, a teammate who already cleared it, or one already told", () => {
    const out = planTeammateNotes({ ...base, teammates: [mate(1), mate(2, { alreadyCleared: true }), mate(3, { alreadyToldAbout: true }), mate(4)] });
    expect(out.map((n) => n.userId)).toEqual([4]);
  });
  it("holds back for someone who has had enough of these this hour", () => {
    expect(planTeammateNotes({ ...base, teammates: [mate(2, { notesLastHour: TEAMMATE_NOTES_MAX_PER_HOUR })] })).toEqual([]);
    expect(planTeammateNotes({ ...base, teammates: [mate(2, { notesLastHour: TEAMMATE_NOTES_MAX_PER_HOUR - 1 })] })).toHaveLength(1);
  });
  it("has a safe wording when the name is missing, and nothing to send to nobody", () => {
    expect(planTeammateNotes({ ...base, clearerFirstName: " ", teammates: [mate(2)] })[0].title).toBe("A teammate cleared a situation on your team");
    expect(planTeammateNotes({ ...base, teammates: [] })).toEqual([]);
  });
});
