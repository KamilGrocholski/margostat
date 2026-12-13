import { describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import {
  BACKOFF_BASE_MILLISECONDS,
  BACKOFF_MILLISECONDS_MAXIMUM,
  calculateBackoffMilliseconds,
  PAGE_ATTEMPTS_MAXIMUM,
} from "@/src/core/calculate-backoff.ts";
import { BACKOFF_BASE_MS, getBackoffMs, MAX_BACKOFF_MS, MAX_PAGE_RETRIES } from "@/src/retry.ts";

describe("against the reference", () => {
  test("the bounds are the reference's", () => {
    expect(BACKOFF_BASE_MILLISECONDS).toBe(BACKOFF_BASE_MS);
    expect(BACKOFF_MILLISECONDS_MAXIMUM).toBe(MAX_BACKOFF_MS);
    expect(PAGE_ATTEMPTS_MAXIMUM).toBe(MAX_PAGE_RETRIES + 1);
  });

  test.each([1, 2, 3])("retry %p answers the reference's pause for every hint", (retry) => {
    for (const suggested of [null, 0, 1, 1_000, 5_000, 60_000, 999_999]) {
      expect(`${suggested}: ${calculateBackoffMilliseconds(retry, suggested)}`).toBe(
        `${suggested}: ${getBackoffMs(retry, suggested ?? undefined)}`,
      );
    }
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
