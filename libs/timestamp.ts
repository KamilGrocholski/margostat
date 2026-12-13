/**
 * Times read out of text and written back (AGENTS.md C12). It owns `Date.parse` and `new Date(text)`.
 * `Date.parse("nope")` is `NaN`, and `NaN` compares `false` against everything, so a time nobody
 * could read sorts as neither earlier nor later and lands nowhere with no failure reported. A
 * reader here answers `null` instead (E6). A snapshot's id is not a date (`CONTEXT.md`), so
 * nothing here parses one.
 */

import { assert } from "@/libs/assert.ts";

/** JavaScript's time value counts no leap seconds, so every UTC day is exactly this long. */
export const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

// `YYYY-MM-DD`, the head of every time `toISOString` writes between the years 0 and 9999.
const ISO_DAY_LENGTH = 10;

const ISO_DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;

/** Milliseconds since the epoch, from an ISO 8601 time or an HTTP-date, or `null`. */
export function parseTimestamp(text: string): number | null {
  if (text === "") {
    return null;
  }
  const milliseconds = Date.parse(text);
  if (Number.isNaN(milliseconds)) {
    return null;
  }
  return milliseconds;
}

/**
 * The UTC day of a time, `2026-12-13`. A snapshot's day is its `startedAt`'s in UTC, as the mockups
 * took it: the round of 27 May 2026 ran past midnight in Warsaw, and in UTC it is one day.
 */
export function encodeIsoDay(milliseconds: number): string {
  return encodeIsoTime(milliseconds).slice(0, ISO_DAY_LENGTH);
}

/**
 * A day as an address writes it, `2026-12-13`, or `null`. `Date.parse("2026-02-30")` rolls over to
 * 2 March, so a day is taken only if writing it back gives the same text.
 */
export function parseIsoDay(text: string): string | null {
  if (!ISO_DAY_TEXT.test(text)) {
    return null;
  }
  const milliseconds = parseTimestamp(`${text}T00:00:00.000Z`);
  if (milliseconds === null) {
    return null;
  }
  if (encodeIsoDay(milliseconds) !== text) {
    return null;
  }
  return text;
}

/** ISO 8601 in UTC, as `startedAt` is written: `2026-12-13T08:29:29.885Z`. */
export function encodeIsoTime(milliseconds: number): string {
  assert(Number.isSafeInteger(milliseconds), "a time written is a whole number of milliseconds");
  assert(milliseconds >= 0, "since the epoch");
  return new Date(milliseconds).toISOString();
}
