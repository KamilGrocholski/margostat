import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/lib/assert.ts";
import {
  BACKOFF_BASE_MILLISECONDS,
  BACKOFF_MILLISECONDS_MAXIMUM,
  calculateBackoffMilliseconds,
  PAGE_ATTEMPTS_MAXIMUM,
} from "@/scraper/calculate-backoff.ts";
// What main:src/retry.ts answered, transcribed on 2026-12-14 before the reference tree was deleted (W8).
describe("as the reference answered", () => {
  test("the bounds: 5 s doubling, 2 min at most, four attempts of a page", () => {
    expect(BACKOFF_BASE_MILLISECONDS).toBe(5_000);
    expect(BACKOFF_MILLISECONDS_MAXIMUM).toBe(120_000);
    expect(PAGE_ATTEMPTS_MAXIMUM).toBe(4);
  });

  test.each([
    [1, [5_000, 5_000, 5_000, 5_000, 5_000, 60_000, 120_000]],
    [2, [10_000, 10_000, 10_000, 10_000, 10_000, 60_000, 120_000]],
    [3, [20_000, 20_000, 20_000, 20_000, 20_000, 60_000, 120_000]],
  ])("retry %p, for every hint", (retry, pauses) => {
    expect([null, 0, 1, 1_000, 5_000, 60_000, 999_999].map((suggested) => calculateBackoffMilliseconds(retry, suggested))).toEqual(pauses);
  });
});

describe("the server may lengthen a pause and never shorten it (R3)", () => {
  test("Retry-After: 0 is a real answer and still waits our own floor", () => {
    expect(calculateBackoffMilliseconds(1, 0)).toBe(BACKOFF_BASE_MILLISECONDS);
    expect(calculateBackoffMilliseconds(1, null)).toBe(BACKOFF_BASE_MILLISECONDS);
  });

  test("a longer hint is honoured up to the ceiling, and ours doubles", () => {
    expect(calculateBackoffMilliseconds(1, 60_000)).toBe(60_000);
    expect(calculateBackoffMilliseconds(2, null)).toBe(BACKOFF_BASE_MILLISECONDS * 2);
    expect(calculateBackoffMilliseconds(3, 1_000)).toBe(BACKOFF_BASE_MILLISECONDS * 4);
    expect(calculateBackoffMilliseconds(1, 999_999)).toBe(BACKOFF_MILLISECONDS_MAXIMUM);
  });

  test("no retry 0, none after the last attempt, and no hint below none", () => {
    expect(() => calculateBackoffMilliseconds(0, null)).toThrow(AssertionFailure);
    expect(() => calculateBackoffMilliseconds(PAGE_ATTEMPTS_MAXIMUM, null)).toThrow(AssertionFailure);
    expect(() => calculateBackoffMilliseconds(1, -1)).toThrow(AssertionFailure);
  });
});
