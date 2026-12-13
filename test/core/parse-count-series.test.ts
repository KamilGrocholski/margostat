import { describe, expect, test } from "bun:test";
import { parseCountSeries, parseNullableCountSeries, parseSeriesTable } from "@/src/core/parse-count-series.ts";

describe("parseCountSeries", () => {
  test("a count from none to what one walk can read", () => {
    expect(parseCountSeries([0, 1, 200_000], 3)).toEqual([0, 1, 200_000]);
  });

  test.each([
    ["one short", [0, 1], 3],
    ["one long", [0, 1, 2, 3], 3],
    ["below none", [0, -1, 2], 3],
    ["past what a walk can read", [0, 200_001, 2], 3],
    ["a fraction", [0, 1.5, 2], 3],
    ["text", [0, "1", 2], 3],
    ["null, which only a nullable series holds", [0, null, 2], 3],
    ["no series at all", 3, 3],
  ])("%s is null", (_, value, length) => {
    expect(parseCountSeries(value as never, length)).toBeNull();
  });
});

describe("parseNullableCountSeries", () => {
  test("null is a count the file could not state, and 0 stays 0", () => {
    expect(parseNullableCountSeries([null, 0, 3], 3)).toEqual([null, 0, 3]);
  });

  test.each([[[null, -1, 3]], [[null, "0", 3]], [[null, 0]]])("%p is null", (value) => {
    expect(parseNullableCountSeries(value as never, 3)).toBeNull();
  });
});

describe("parseSeriesTable", () => {
  const parseTwo = (cell: unknown) => parseCountSeries(cell as never, 2);

  test("width series, each read by the reader it is handed", () => {
    expect(parseSeriesTable([[1, 2], [3, 4]], 2, parseTwo)).toEqual([[1, 2], [3, 4]]);
  });

  test.each([[[[1, 2]]], [[[1, 2], [3, 4], [5, 6]]], [[[1, 2], [3]]], [{ a: [1, 2] }]])("%p is null", (value) => {
    expect(parseSeriesTable(value as never, 2, parseTwo)).toBeNull();
  });
});
