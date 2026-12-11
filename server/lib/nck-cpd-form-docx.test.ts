import { describe, expect, it } from "vitest";
import { buildNckFormDocx, crc32, escapeXml, readZip, writeZip } from "./nck-cpd-form-docx";
import type { NckFormSession } from "../../shared/cpd-nck-form";

const session: NckFormSession = {
  name: "Management of Hypertensive Patients & <Care>",
  eventDateAt: "2026-12-09",
  scheduledStartTime: "07:30",
  scheduledEndTime: "08:30",
  presenterName: "Elkanah Arabel",
  coPresenterNames: ["Second Presenter"],
  institutionName: "Consolata Hospital Mathari",
  coordinatorName: "Job Karue",
  venue: "Consolata Hospital Mathari, Male Surgical Department",
  mainOutcome: "Learners will be able to provide safe nursing care to patients with hypertension.",
  learningObjectives: ["Measure BP", "Recognise emergencies", "Give medicines safely"],
  targetParticipants: "Nurses in the Male Surgical Department.",
  expectedParticipants: 10,
  teachingStrategy: "Interactive learning",
  deliveryMode: "Lecture with group discussion",
  learnerActivities: "Active listening and participation",
  evaluationMethod: "Question and Answers.",
};

describe("NCK form docx", () => {
  it("computes standard CRC-32", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });

  it("round-trips a zip", () => {
    const zip = writeZip([{ name: "a.txt", data: Buffer.from("hello") }, { name: "b/c.xml", data: Buffer.from("<x/>") }]);
    const entries = readZip(zip);
    expect(entries.map(e => [e.name, e.data.toString()])).toEqual([["a.txt", "hello"], ["b/c.xml", "<x/>"]]);
  });

  it("fills every placeholder in the official template and escapes XML", () => {
    const docx = buildNckFormDocx(session);
    const entries = readZip(docx);
    const xml = entries.find(e => e.name === "word/document.xml")!.data.toString("utf8");
    expect(xml).not.toMatch(/\{\{[A-Z]+\}\}/);
    expect(xml).toContain("Management of Hypertensive Patients &amp; &lt;Care&gt;");
    expect(xml).toContain("Elkanah Arabel, Second Presenter");
    expect(xml).toContain("9th December 2026, 7:30 am – 8:30 am");
    expect(xml).toContain("1 Hour");
    expect(xml).toContain("1. Measure BP</w:t><w:br/><w:t xml:space=\"preserve\">2. Recognise emergencies");
    expect(entries.some(e => e.name === "word/media/image1.png")).toBe(true);
    expect(escapeXml('"a"')).toBe("&quot;a&quot;");
  });
});
