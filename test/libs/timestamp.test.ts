import { describe, expect, test } from "bun:test";
import { encodeIsoDay, parseIsoDay, parseTimestamp } from "@/libs/timestamp.ts";
import { getMillisecondsFromIsoText } from "@/src/lib/timestamp.ts";

const TEXTS = [
  "2026-12-13T08:29:29.885Z",
  "Tue, 04 Aug 2026 12:00:30 GMT",
  "1970-01-01T00:00:00.000Z",
  "",
  "nope",
  "2026-13-45T99:99:99Z",
];

describe("parseTimestamp", () => {
  test("reads an ISO time and an HTTP-date", () => {
    expect(parseTimestamp("2026-12-13T08:29:29.885Z")).toBe(Date.UTC(2026, 11, 13, 8, 29, 29, 885));
    expect(parseTimestamp("Tue, 04 Aug 2026 12:00:30 GMT")).toBe(Date.UTC(2026, 7, 4, 12, 0, 30));
  });

  // The epoch is a time like any other, not a failed read (W4).
  test("the epoch reads as 0, not as nothing", () => {
    expect(parseTimestamp("1970-01-01T00:00:00.000Z")).toBe(0);
  });

  test.each(["", "nope", "2026-13-45T99:99:99Z"])("%p is null, never NaN", (text) => {
    expect(parseTimestamp(text)).toBeNull();
  });

  test.each(TEXTS)("%p answers what the reference reader answers", (text) => {
    expect(parseTimestamp(text)).toBe(getMillisecondsFromIsoText(text));
  });
});

describe("encodeIsoDay: a snapshot's day is its startedAt's in UTC", () => {
  test.each([
    ["2026-05-27T22:01:05.732Z", "2026-05-27"],
    ["2026-05-27T23:59:59.999Z", "2026-05-27"],
    ["2026-05-28T00:00:00.000Z", "2026-05-28"],
    ["2026-12-13T08:29:29.885Z", "2026-12-13"],
  ])("%s is %s", (time, day) => {
    expect(encodeIsoDay(parseTimestamp(time)!)).toBe(day);
  });
});

describe("parseIsoDay takes only a day that exists", () => {
  test.each([
    ["2026-12-13", "2026-12-13"],
    ["2026-02-28", "2026-02-28"],
    ["2024-02-29", "2024-02-29"],
    ["2026-02-29", null],
    ["2026-02-30", null],
    ["2026-13-01", null],
    ["2026-12-13T00:00:00Z", null],
    ["2026-2-28", null],
    [" 2026-12-13", null],
    ["", null],
  ] as const)("%p → %p", (text, expected) => {
    expect(parseIsoDay(text)).toBe(expected);
  });
});
