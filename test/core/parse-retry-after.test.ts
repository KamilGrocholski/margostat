import { describe, expect, test } from "bun:test";
import { parseRetryAfter } from "@/src/core/parse-retry-after.ts";
import { parseRetryAfter as parseRetryAfterReference } from "@/src/retry.ts";

const NOW = Date.UTC(2026, 7, 4, 12, 0, 0);

describe("against the reference", () => {
  // The reference answers `undefined` where this answers `null`.
  test.each([
    "0", "1", "7", " 7 ", "120", "-1", "1e3", "0x10", "", "nonsense",
    "Tue, 04 Aug 2026 12:00:30 GMT", "Tue, 04 Aug 2026 11:00:00 GMT", "Tue, 04 Aug 2026 12:00:00 GMT",
  ])("%p", (header) => {
    expect(parseRetryAfter(header, NOW)).toBe(parseRetryAfterReference(header, NOW) ?? null);
  });

  test("no header at all", () => {
    expect(parseRetryAfter(null, NOW)).toBeNull();
    expect(parseRetryAfterReference(null, NOW)).toBeUndefined();
  });
});

describe("both sides of zero (W4)", () => {
  test("Retry-After: 0 is a real answer of no seconds, and 1 is a second", () => {
    expect(parseRetryAfter("0", NOW)).toBe(0);
    expect(parseRetryAfter("1", NOW)).toBe(1000);
    expect(parseRetryAfter("-1", NOW)).toBeNull();
  });

  test("a date now or past asks for no pause, never a negative one, and a second ahead is a second", () => {
    expect(parseRetryAfter("Tue, 04 Aug 2026 12:00:00 GMT", NOW)).toBe(0);
    expect(parseRetryAfter("Tue, 04 Aug 2026 11:00:00 GMT", NOW)).toBe(0);
    expect(parseRetryAfter("Tue, 04 Aug 2026 12:00:01 GMT", NOW)).toBe(1000);
  });
});
