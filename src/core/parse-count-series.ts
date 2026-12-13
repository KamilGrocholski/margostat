/**
 * The columns of the aggregates the page reads (`trends.json`, the level files, design §4): series
 * of counts, one per snapshot, nested a fixed number of times. A count is a whole number of
 * characters, from none to what one walk can read; a series is exactly as long as the world's
 * snapshots. Anything else is `null`, and the file that held it is refused whole (design §5.3).
 */

import type { JsonValue } from "@/libs/json-text.ts";
import { parseIntegerValue } from "@/libs/number-text.ts";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/src/core/parse-ladder-page.ts";

/** A series of counts, `length` long. */
export function parseCountSeries(value: JsonValue | undefined, length: number): readonly number[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  if (value.length !== length) {
    return null;
  }
  const counts: number[] = [];
  for (const cell of value) {
    const count = parseCountCell(cell);
    if (count === null) {
      return null;
    }
    counts.push(count);
  }
  return counts;
}

/** A series of counts where `null` is a count the file could not state. */
export function parseNullableCountSeries(value: JsonValue | undefined, length: number): readonly (number | null)[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  if (value.length !== length) {
    return null;
  }
  const counts: (number | null)[] = [];
  for (const cell of value) {
    if (cell === null) {
      counts.push(null);
    } else {
      const count = parseCountCell(cell);
      if (count === null) {
        return null;
      }
      counts.push(count);
    }
  }
  return counts;
}

/**
 * `width` series of `length` counts each: a column folded by a closed set, as `act` is by the five
 * buckets. `parseSeries` reads one series, so a table of tables nests one call in another.
 */
export function parseSeriesTable<Series>(
  value: JsonValue | undefined,
  width: number,
  parseSeries: (cell: JsonValue) => Series | null,
): readonly Series[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  if (value.length !== width) {
    return null;
  }
  const table: Series[] = [];
  for (const cell of value) {
    const series = parseSeries(cell);
    if (series === null) {
      return null;
    }
    table.push(series);
  }
  return table;
}

function parseCountCell(cell: JsonValue): number | null {
  const count = parseIntegerValue(cell);
  if (count === null) {
    return null;
  }
  if (count < 0) {
    return null;
  }
  if (count > ROWS_PER_PAGE * PAGES_MAXIMUM) {
    return null;
  }
  return count;
}
