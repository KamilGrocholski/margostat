import { describe, expect, test } from "bun:test";
import { calculateLabelHeights, calculateLabelPlaces, calculateMonthTicks, calculateValueAxis } from "@/web/chart-layout.ts";
import { AssertionFailure } from "@/lib/assert.ts";

describe("the value axis", () => {
  test("a round step around what is drawn, and 0 to 100 around nothing", () => {
    expect(calculateValueAxis([52.7, 60])).toEqual({ floor: 52, ceiling: 60, step: 2, lineCount: 5 });
    expect(calculateValueAxis([])).toEqual({ floor: 0, ceiling: 100, step: 20, lineCount: 6 });
    // One value still spans a step, so a flat line has an axis.
    expect(calculateValueAxis([100])).toEqual({ floor: 100, ceiling: 100.2, step: 0.2, lineCount: 2 });
  });
});

describe("the names right of a plot", () => {
  test("stand at their ends in the order given, pushed apart, and back up from the bottom", () => {
    expect(calculateLabelHeights([300, 100, 105], 20, 10, 290)).toEqual([290, 90, 110]);
    expect(calculateLabelHeights([100, 200], 20, 10, 290)).toEqual([100, 200]);
    expect(calculateLabelHeights([0, 5], 20, 10, 290)).toEqual([10, 20]);
    expect(calculateLabelHeights([], 20, 10, 290)).toEqual([]);
  });
});

describe("the names placed beside what they name", () => {
  test("each item keeps its own fields and gets the height its end was placed at", () => {
    expect(calculateLabelPlaces([{ name: "a", endY: 300 }, { name: "b", endY: 100 }, { name: "c", endY: 105 }], 20, 10, 290)).toEqual([
      { name: "a", endY: 300, labelY: 290 },
      { name: "b", endY: 100, labelY: 90 },
      { name: "c", endY: 105, labelY: 110 },
    ]);
    expect(calculateLabelPlaces([], 20, 10, 290)).toEqual([]);
  });
});

describe("the months under a time axis", () => {
  const NAMES = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const day = (text: string) => Date.parse(`${text}T00:00:00.000Z`);

  test("the first of every month after the start, up to the end, named in order across a year's turn", () => {
    expect(calculateMonthTicks(day("2026-11-15"), day("2027-02-01"), NAMES)).toEqual([
      { startedAt: day("2026-12-01"), name: "XII" },
      { startedAt: day("2027-01-01"), name: "I" },
      { startedAt: day("2027-02-01"), name: "II" },
    ]);
  });

  test("a start on the first of a month does not tick it, and an end before the next first ticks nothing", () => {
    expect(calculateMonthTicks(day("2026-04-01"), day("2026-04-30"), NAMES)).toEqual([]);
    expect(calculateMonthTicks(day("2026-04-01"), day("2026-05-01"), NAMES)).toEqual([{ startedAt: day("2026-05-01"), name: "V" }]);
  });

  test("names that are not twelve, and a span past the bound, are bugs of ours", () => {
    expect(() => calculateMonthTicks(day("2026-01-01"), day("2026-12-31"), NAMES.slice(1))).toThrow(AssertionFailure);
    // 240 months is the bound: February 2026 to January 2046 stands, one month more does not.
    expect(calculateMonthTicks(day("2026-01-01"), day("2046-01-01"), NAMES)).toHaveLength(240);
    expect(() => calculateMonthTicks(day("2026-01-01"), day("2046-02-01"), NAMES)).toThrow(AssertionFailure);
  });
});
