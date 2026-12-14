import { describe, expect, test } from "bun:test";
import { parseRetryAfter } from "@/scraper/parse-retry-after.ts";

const NOW = Date.UTC(2026, 7, 4, 12, 0, 0);

// What main:src/retry.ts answered, transcribed on 2026-12-14 before the reference tree was deleted (W8);
// it answered `undefined` where this answers `null`.
describe("as the reference answered", () => {
  test.each([
    ["0", 0], ["1", 1_000], ["7", 7_000], [" 7 ", 7_000], ["120", 120_000], ["-1", null], ["1e3", null], ["0x10", null],
    ["", null], ["nonsense", null],
    ["Tue, 04 Aug 2026 12:00:30 GMT", 30_000], ["Tue, 04 Aug 2026 11:00:00 GMT", 0], ["Tue, 04 Aug 2026 12:00:00 GMT", 0],
  ] as const)("%p → %p", (header, milliseconds) => {
    expect(parseRetryAfter(header, NOW)).toBe(milliseconds);
  });

  test("no header at all", () => {
    expect(parseRetryAfter(null, NOW)).toBeNull();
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
