/**
 * How many rows a published filter file says it holds: the population guard's previous count
 * (AGENTS.md R8). Only `count` is read, and only as a whole number a walk could have written; a file that is
 * not JSON, or holds no such count, is `null`. A round can be cut off mid-write, so the caller
 * must tell this `null` from a world with no snapshot at all, which reads nothing.
 */

import { isJsonRecord, parseJson } from "@/libs/json-text.ts";
import { Caught } from "@/libs/errors.ts";
import { parseIntegerValue } from "@/libs/number-text.ts";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/src/core/parse-ladder-page.ts";

export function parseSnapshotCount(text: string): number | null {
  const value = parseJson(text);
  if (value instanceof Caught) {
    return null;
  }
  if (!isJsonRecord(value)) {
    return null;
  }
  const count = parseIntegerValue(value["count"]);
  if (count === null) {
    return null;
  }
  if (count < 0) {
    return null;
  }
  // Past what a walk can read, the number is not a count this program wrote (S7).
  if (count > ROWS_PER_PAGE * PAGES_MAXIMUM) {
    return null;
  }
  return count;
}
