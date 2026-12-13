/**
 * A published names file (`<id>.n.json`, design §4.1) read for what the rebuild folds: its count,
 * and the `charId` column where it has one. Files written before 2026-08-16 carry no `charId`, and
 * that is a fact the file states (`null`), not a failure. A file that cannot be read whole is
 * `null`, and the rebuild stops on it (design §6.3). The names themselves never leave the build.
 */

import { Caught } from "@/libs/errors.ts";
import { isJsonRecord, parseJson } from "@/libs/json-text.ts";
import { parseIntegerValue } from "@/libs/number-text.ts";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/src/core/parse-ladder-page.ts";

export type NamesFile = {
  readonly count: number;
  /** Row i is row i of the filter file of the same id. `null`: the file has no `charId` column. */
  readonly charIds: readonly number[] | null;
};

export function parseNamesFile(text: string): NamesFile | null {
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
  if (count > ROWS_PER_PAGE * PAGES_MAXIMUM) {
    return null;
  }

  const names = value["name"];
  if (!Array.isArray(names)) {
    return null;
  }
  if (names.length !== count) {
    return null;
  }

  const charIdCells = value["charId"];
  if (charIdCells === undefined) {
    return { count, charIds: null };
  }
  if (!Array.isArray(charIdCells)) {
    return null;
  }
  if (charIdCells.length !== count) {
    return null;
  }
  const charIds: number[] = [];
  for (const cell of charIdCells) {
    const charId = parseIntegerValue(cell);
    if (charId === null) {
      return null;
    }
    // The ranking's character ids start at 1; a walk refuses a row without one (R4).
    if (charId < 1) {
      return null;
    }
    charIds.push(charId);
  }
  return { count, charIds };
}
