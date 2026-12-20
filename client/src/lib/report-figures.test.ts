import { describe, expect, it } from "vitest";
import { cappedCountLabel, changeBetween, metricCsvValue, metricSource, changeLabel, figureLabel, figureOrNull, shareLabel, shareValue } from "./report-figures";

describe("report figures", () => {
  it("shows no data, not 0%, when there is nothing to divide by", () => {
    expect(shareLabel(0, 0)).toBe("—");
    expect(shareLabel(3, 0)).toBe("—");
    expect(shareLabel(null, 5)).toBe("—");
    expect(shareValue(0, 0)).toBeNull();
  });

  it("keeps a real 0% when there is a denominator", () => {
    expect(shareLabel(0, 8)).toBe("0%");
    expect(shareLabel(5, 8)).toBe("63%");
  });

  it("never turns an unavailable source into a zero", () => {
    expect(figureLabel(0, "unavailable")).toBe("Unavailable");
    expect(figureOrNull(0, "unavailable")).toBeNull();
    expect(figureLabel(0, "empty")).toBe("0");
    expect(figureLabel(4, "available")).toBe("4");
  });

  it("does not report a change that involves an unavailable source", () => {
    expect(changeBetween(5, "available", 2, "available")).toBe(3);
    expect(changeBetween(0, "unavailable", 7, "available")).toBeNull();
    expect(changeBetween(7, "available", 0, "unavailable")).toBeNull();
    expect(changeLabel(null)).toBe("not comparable");
    expect(changeLabel(3)).toBe("+3");
    expect(changeLabel(0)).toBe("0");
    expect(changeLabel(-2)).toBe("-2");
  });

  it("marks a count that hit its query limit as a floor", () => {
    expect(cappedCountLabel(99, 100)).toBe("99");
    expect(cappedCountLabel(100, 100)).toBe("100+");
  });

  it("maps each stored metric to its source and exports an unavailable one as unavailable", () => {
    expect(metricSource("qiOverdueActions")).toBe("quality");
    expect(metricSource("cpdEvents")).toBe("cpd");
    expect(metricSource("lifeSupportMissing")).toBe("credentials");
    expect(metricSource("verifiedCredentials")).toBe("credentials");
    expect(metricSource("activeStaff")).toBeNull();
    expect(metricCsvValue("qiOverdueActions", 0, { quality: "unavailable" })).toBe("unavailable");
    expect(metricCsvValue("qiOverdueActions", 0, { quality: "empty" })).toBe(0);
    expect(metricCsvValue("activeStaff", 12, { quality: "unavailable" })).toBe(12);
  });
});
