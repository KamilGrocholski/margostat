import { describe, expect, test } from "bun:test";
import { formatBytes, formatCount, formatFraction, formatShortDay, formatSignedCount, formatSignedFraction, formatWorldCount } from "@/src/ui/count-text.ts";

describe("counts as a Polish reader writes them", () => {
  test("thousands are grouped from five digits on, with a space that does not break, as toLocaleString writes them", () => {
    for (const count of [0, 7, 8291, 9999, 10_000, 180_009, 1_234_567, -308, -12_345]) {
      expect(formatCount(count)).toBe(count.toLocaleString("pl-PL").replace("-", "−"));
    }
    expect(formatCount(180_009)).toBe("180 009");
  });

  test("a change carries its sign, and no change is ±0, never an empty cell", () => {
    expect([formatSignedCount(1234), formatSignedCount(12_345), formatSignedCount(-308), formatSignedCount(0)]).toEqual(["+1234", "+12 345", "−308", "±0"]);
  });

  test("a fraction takes a decimal comma, and one that rounds to nothing is ±", () => {
    expect([formatFraction(26.64, 1), formatFraction(-1.25, 2), formatFraction(0, 1)]).toEqual(["26,6", "−1,25", "0,0"]);
    expect([formatSignedFraction(1.24, 1), formatSignedFraction(-0.44, 1), formatSignedFraction(-0.04, 1), formatSignedFraction(0.004, 2), formatSignedFraction(0.006, 2)]).toEqual([
      "+1,2",
      "−0,4",
      "±0,0",
      "±0,00",
      "+0,01",
    ]);
  });

  test("a transfer in whole kilobytes, rounded up, and in megabytes from 1024 of them", () => {
    expect([formatBytes(1), formatBytes(1024), formatBytes(1025), formatBytes(1024 * 1024 - 1), formatBytes(1024 * 1024), formatBytes(1.46 * 1024 * 1024)]).toEqual([
      "1 KB",
      "1 KB",
      "2 KB",
      "1024 KB",
      "1,0 MB",
      "1,5 MB",
    ]);
  });

  test("a day as a column abbreviates it", () => {
    expect(formatShortDay("2026-12-02")).toBe("02.12");
  });

  test.each([
    [1, "1 świat"],
    [2, "2 światy"],
    [4, "4 światy"],
    [5, "5 światów"],
    [11, "11 światów"],
    [12, "12 światów"],
    [14, "14 światów"],
    [21, "21 światów"],
    [22, "22 światy"],
    [112, "112 światów"],
    [0, "0 światów"],
  ])("%d worlds read as %s", (count, text) => {
    expect(formatWorldCount(count)).toBe(text);
  });
});
