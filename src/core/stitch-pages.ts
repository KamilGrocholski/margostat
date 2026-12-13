/**
 * The pages of one walk, stitched into one list (AGENTS.md R5).
 *
 * `?page=N` is an offset into a list that moves while the walk reads it, so a character
 * inserted above the current page pushes the tail of it onto the next one. A repeated
 * `charId` is dropped and the first copy kept, because row i is rank i+1. A character the
 * list shifted past leaves nothing to find, so `overlapRows` is never the whole error (R6).
 */

import { assert } from "@/libs/assert.ts";

export type StitchedPages<Row> = {
  readonly rows: readonly Row[];
  readonly overlapRows: number;
  /** Seams at which the list was caught moving: a lower bound on the movement, not a count of what was lost. */
  readonly shiftedBoundaries: number;
};

export const ROWS_PER_PAGE = 100;

// The longest walk on record is 830 pages (design §9.3, measured 2026-12-13).
export const PAGES_MAXIMUM = 2000;

export function stitchPages<Row extends { readonly charId: number }>(
  pages: readonly (readonly Row[])[],
): StitchedPages<Row> {
  assert(pages.length <= PAGES_MAXIMUM, "a walk stays within PAGES_MAXIMUM pages");

  const rows: Row[] = [];
  const charIdsFetched = new Set<number>();
  let overlapRows = 0;
  let shiftedBoundaries = 0;
  let rowsRead = 0;

  for (const [pageIndex, page] of pages.entries()) {
    assert(page.length <= ROWS_PER_PAGE, "a page of the ranking holds at most ROWS_PER_PAGE rows");
    const overlapRowsBefore = overlapRows;
    for (const row of page) {
      rowsRead += 1;
      if (charIdsFetched.has(row.charId)) {
        overlapRows += 1;
        continue;
      }
      charIdsFetched.add(row.charId);
      rows.push(row);
    }
    // The first page has no page before it: a repeat inside it is dropped and counted, but
    // it is no seam, and calling it one would make the other number lie.
    if (pageIndex > 0) {
      if (overlapRows > overlapRowsBefore) {
        shiftedBoundaries += 1;
      }
    }
  }

  assert(rows.length + overlapRows === rowsRead, "every row read is either kept or counted as a repeat");
  assert(shiftedBoundaries <= overlapRows, "a seam is counted only where a repeat was dropped");
  return { rows, overlapRows, shiftedBoundaries };
}
