/**
 * The ranking's `Retry-After`, in milliseconds (RFC 9110 §10.2.3, read 2026-12-13): either
 * delay-seconds, digits and nothing else, or an HTTP-date. `null` is a header that is absent or
 * says neither. `Retry-After: 0` is a real answer and reads as 0; that it never shortens our own
 * pause is the backoff's to hold (AGENTS.md R3), not this reader's.
 */

import { parseInteger } from "@/libs/number-text.ts";
import { parseTimestamp } from "@/libs/timestamp.ts";

const MILLISECONDS_PER_SECOND = 1000;

export function parseRetryAfter(header: string | null, nowMilliseconds: number): number | null {
  if (header === null) {
    return null;
  }
  const seconds = parseInteger(header.trim());
  if (seconds !== null) {
    // A minus is no delay-seconds; RFC 9110 spells them as digits alone.
    if (seconds < 0) {
      return null;
    }
    return seconds * MILLISECONDS_PER_SECOND;
  }
  const retryAtMilliseconds = parseTimestamp(header.trim());
  if (retryAtMilliseconds === null) {
    return null;
  }
  // A date already past asks for no pause, never a negative one.
  return Math.max(0, retryAtMilliseconds - nowMilliseconds);
}
