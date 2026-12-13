/**
 * A published filter file (`<id>.f.json`, design §4.1) read into what the rebuild folds. A
 * truncated file once became a snapshot with `undefined` columns through `JSON.parse(…) as
 * FilterFile` (AGENTS.md C11), so every column is read, its length held to `count`, and every
 * cell the folds read held to a whole number. A file that fails any of it is `null`, and the
 * rebuild stops on it rather than substituting anything (design §6.3).
 */

import { Caught } from "@/libs/errors.ts";
import { isJsonRecord, parseJson, type JsonValue } from "@/libs/json-text.ts";
import { parseIntegerValue } from "@/libs/number-text.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/src/core/ladder-bounds.ts";

export type FilterFile = {
  readonly count: number;
  readonly level: readonly number[];
  readonly profession: readonly number[];
  /** `null` is an account never used. */
  readonly days: readonly (number | null)[];
  /** `null` where the file states none: such a snapshot has no place on a time axis. */
  readonly startedAt: string | null;
  readonly isSuspect: boolean;
  /** Rows the walk fetched twice and dropped; `null` in a file written before anything counted them (CONTEXT.md). */
  readonly overlapRows: number | null;
};

/** A file under `public/worlds/` this program cannot read as what its name says it is. */
export class PublishedFileUnreadable extends MargoStatToolError {
  constructor(filePath: string, reason: string) {
    super(TOOL_FAILURE_CODE.publishedFileUnreadable, `${filePath}: ${reason}`, {});
  }
}

export function parseFilterFile(text: string): FilterFile | null {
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

  // Honor is not folded, so only its length is held.
  const honor = value["honor"];
  if (!Array.isArray(honor)) {
    return null;
  }
  if (honor.length !== count) {
    return null;
  }

  const levelCells = value["level"];
  const professionCells = value["profession"];
  const daysCells = value["days"];
  if (!Array.isArray(levelCells)) {
    return null;
  }
  if (!Array.isArray(professionCells)) {
    return null;
  }
  if (!Array.isArray(daysCells)) {
    return null;
  }
  if (levelCells.length !== count) {
    return null;
  }
  if (professionCells.length !== count) {
    return null;
  }
  if (daysCells.length !== count) {
    return null;
  }

  const level: number[] = [];
  const profession: number[] = [];
  const days: (number | null)[] = [];
  for (let index = 0; index < count; index += 1) {
    const levelCell = parseIntegerValue(levelCells[index]);
    const professionCell = parseIntegerValue(professionCells[index]);
    const daysCell: JsonValue | undefined = daysCells[index];
    if (levelCell === null) {
      return null;
    }
    if (professionCell === null) {
      return null;
    }
    level.push(levelCell);
    profession.push(professionCell);
    if (daysCell === null) {
      days.push(null);
    } else {
      const daysAgo = parseIntegerValue(daysCell);
      if (daysAgo === null) {
        return null;
      }
      days.push(daysAgo);
    }
  }

  const startedAtValue = value["startedAt"];
  const startedAt = typeof startedAtValue === "string" ? startedAtValue : null;
  // The guard writes a record or leaves the key out; anything the reference tree would read as
  // set is read as set, so a snapshot it marked stays marked.
  const isSuspect = isSet(value["suspect"]);

  // Absent is not zero: a file written before anything counted repeats says nothing about how many it had.
  const overlapRows = parseIntegerValue(value["overlapRows"]);

  return { count, level, profession, days, startedAt: startedAt === "" ? null : startedAt, isSuspect, overlapRows };
}

/** JavaScript's truthiness, spelled out for a JSON value: what the reference tree's `? 1 : 0` took as set. */
function isSet(value: JsonValue | undefined): boolean {
  if (value === undefined) {
    return false;
  }
  if (value === null) {
    return false;
  }
  if (value === false) {
    return false;
  }
  if (value === 0) {
    return false;
  }
  return value !== "";
}
