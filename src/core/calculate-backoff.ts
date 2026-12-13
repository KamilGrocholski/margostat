/**
 * How long the walk waits before it asks for a page again (AGENTS.md R1–R3). Its own pause doubles
 * from a base and stops at a ceiling. The ranking's `Retry-After` may lengthen it and never
 * shorten it: `suggested ?? own` once let `Retry-After: 0` through, because `0 ?? x` is `0`, and
 * four requests went out back to back.
 */

import { assert } from "@/libs/assert.ts";

/** One request and three retries of the same page, as the reference tree has it. */
export const PAGE_ATTEMPTS_MAXIMUM = 4;

export const BACKOFF_BASE_MILLISECONDS = 5_000;

export const BACKOFF_MILLISECONDS_MAXIMUM = 120_000;

export function calculateBackoffMilliseconds(retry: number, suggestedMilliseconds: number | null): number {
  assert(Number.isSafeInteger(retry), "a retry is counted in whole retries");
  assert(retry >= 1, "the first retry is 1");
  assert(retry < PAGE_ATTEMPTS_MAXIMUM, "and none comes after the last attempt");

  const ownMilliseconds = BACKOFF_BASE_MILLISECONDS * 2 ** (retry - 1);
  let backoffMilliseconds = ownMilliseconds;
  if (suggestedMilliseconds !== null) {
    assert(suggestedMilliseconds >= 0, "a server's pause is never below none");
    backoffMilliseconds = Math.max(suggestedMilliseconds, ownMilliseconds);
  }
  return Math.min(backoffMilliseconds, BACKOFF_MILLISECONDS_MAXIMUM);
}
