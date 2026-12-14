import { describe, expect, test } from "bun:test";
import { calculateLabelHeights, calculateLabelPlaces, calculateValueAxis } from "@/web/chart-layout.ts";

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
