import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { foldComparison, foldProfessionShares } from "@/src/core/fold-comparison.ts";

const DAY = 24 * 60 * 60 * 1000;

describe("a count against its comparison", () => {
  test("change, percent, and percent per week over the real time between the walks", () => {
    // 11 days between, as aether's 2026-12-02 and 2026-12-13 rounds; the second began 6 hours later in its day.
    const startedAt = [0, 11 * DAY + 6 * 60 * 60 * 1000];
    const comparison = foldComparison([8599, 8291], startedAt, 1, 0);
    expect(comparison.count).toBe(8291);
    expect(comparison.baseCount).toBe(8599);
    expect(comparison.change).toBe(-308);
    expect(comparison.percent).toBeCloseTo((-308 / 8599) * 100, 10);
    expect(comparison.percentPerWeek).toBeCloseTo(((-308 / 8599) * 100) / (11.25 / 7), 10);
  });

  test("a comparison of nobody states no percentage, and one player against one states none changed", () => {
    expect(foldComparison([0, 5], [0, DAY], 1, 0)).toEqual({ count: 5, baseCount: 0, change: 5, percent: null, percentPerWeek: null });
    expect(foldComparison([1, 1], [0, DAY], 1, 0)).toEqual({ count: 1, baseCount: 1, change: 0, percent: 0, percentPerWeek: 0 });
    expect(foldComparison([1, 0], [0, 7 * DAY], 1, 0)).toEqual({ count: 0, baseCount: 1, change: -1, percent: -100, percentPerWeek: -100 });
  });

  test("a comparison that is not earlier is a bug of ours", () => {
    expect(() => foldComparison([1, 2], [0, DAY], 1, 1)).toThrow(AssertionFailure);
    expect(() => foldComparison([1, 2], [DAY, DAY], 1, 0)).toThrow(AssertionFailure);
    expect(() => foldComparison([1, 2], [0], 1, 0)).toThrow(AssertionFailure);
  });
});

describe("the professions' shares", () => {
  test("of all six counted, against the comparison's own six", () => {
    const shares = foldProfessionShares([50, 25, 25, 0, 0, 0], [40, 40, 20, 0, 0, 0]);
    expect(shares.map(({ share }) => share)).toEqual([50, 25, 25, 0, 0, 0]);
    expect(shares.map(({ sharePoints }) => sharePoints)).toEqual([10, -15, 5, 0, 0, 0]);
    expect(shares[0]).toEqual({ count: 50, baseCount: 40, percent: 25, share: 50, baseShare: 40, sharePoints: 10 });
  });

  test("nobody counted has no share, and no comparison leaves the comparison's columns unknown", () => {
    expect(foldProfessionShares([0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0])[0]).toEqual({ count: 0, baseCount: 1, percent: -100, share: null, baseShare: 100, sharePoints: null });
    expect(foldProfessionShares([1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0])[0]).toEqual({ count: 1, baseCount: 0, percent: null, share: 100, baseShare: null, sharePoints: null });
    expect(foldProfessionShares([1, 0, 0, 0, 0, 0], null)[0]).toEqual({ count: 1, baseCount: null, percent: null, share: 100, baseShare: null, sharePoints: null });
  });

  test("five professions is a bug of ours", () => {
    expect(() => foldProfessionShares([1, 0, 0, 0, 0], null)).toThrow(AssertionFailure);
    expect(() => foldProfessionShares([1, 0, 0, 0, 0, 0], [1])).toThrow(AssertionFailure);
  });
});
