import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { AssertionFailure } from "@/libs/assert.ts";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/src/core/ladder-bounds.ts";
import { stitchPages } from "@/src/core/stitch-pages.ts";
import transcript from "@/test/transcripts/stitch-luvia.json";

type Row = { readonly charId: number };

function composePage(firstCharId: number, rowCount: number): Row[] {
  return Array.from({ length: rowCount }, (_, index) => ({ charId: firstCharId + index }));
}

function composeCharIds(firstCharId: number, rowCount: number): number[] {
  return Array.from({ length: rowCount }, (_, index) => firstCharId + index);
}

describe("a walk nothing moved under", () => {
  test("pages that do not repeat come through whole and in order", () => {
    const stitched = stitchPages([composePage(1, 100), composePage(101, 100), composePage(201, 40)]);

    expect(stitched.rows.map((row) => row.charId)).toEqual(composeCharIds(1, 240));
    expect(stitched.overlapRows).toBe(0);
    expect(stitched.shiftedBoundaries).toBe(0);
  });

  // Zero is a boundary (W4): no pages, then one, then an empty page after a full one.
  test("no pages at all is an empty list, not a failure", () => {
    expect(stitchPages([])).toEqual({ rows: [], overlapRows: 0, shiftedBoundaries: 0 });
  });

  test("one page has no seam to shift on", () => {
    expect(stitchPages([composePage(1, 100)]).shiftedBoundaries).toBe(0);
  });

  test("an empty page is not a seam", () => {
    const stitched = stitchPages([composePage(1, 100), []]);

    expect(stitched.rows).toHaveLength(100);
    expect(stitched.shiftedBoundaries).toBe(0);
  });
});

describe("a walk the ranking moved under", () => {
  test("a single repeated row is dropped and counted, and the first copy is the one kept", () => {
    const repeated = { charId: 100, page: 2 };
    const stitched = stitchPages<{ readonly charId: number; readonly page?: number }>([
      composePage(1, 100),
      [repeated, ...composePage(101, 99)],
    ]);

    expect(stitched.rows.map((row) => row.charId)).toEqual(composeCharIds(1, 199));
    expect(stitched.rows[99]).not.toBe(repeated);
    expect(stitched.overlapRows).toBe(1);
    expect(stitched.shiftedBoundaries).toBe(1);
  });

  test("a repeat inside the first page is dropped and counted, but is no seam", () => {
    const stitched = stitchPages([[...composePage(1, 50), ...composePage(1, 50)]]);

    expect(stitched.rows).toHaveLength(50);
    expect(stitched.overlapRows).toBe(50);
    expect(stitched.shiftedBoundaries).toBe(0);
  });

  test("a page that repeats the previous one whole leaves nothing of itself", () => {
    const stitched = stitchPages([composePage(1, 100), composePage(1, 100)]);

    expect(stitched.rows.map((row) => row.charId)).toEqual(composeCharIds(1, 100));
    expect(stitched.overlapRows).toBe(100);
    expect(stitched.shiftedBoundaries).toBe(1);
  });
});

describe("the bounds", () => {
  test("a page of ROWS_PER_PAGE rows is read, and one more is a broken invariant", () => {
    expect(stitchPages([composePage(1, ROWS_PER_PAGE)]).rows).toHaveLength(ROWS_PER_PAGE);
    expect(() => stitchPages([composePage(1, ROWS_PER_PAGE + 1)])).toThrow(AssertionFailure);
  });

  test("a walk of PAGES_MAXIMUM pages is read, and one more is a broken invariant", () => {
    const pages = Array.from({ length: PAGES_MAXIMUM }, () => []);
    expect(stitchPages(pages).rows).toHaveLength(0);
    expect(() => stitchPages([...pages, []])).toThrow(AssertionFailure);
  });
});

// The truth (W6, W8): luvia's published names files, each cut back into the 100-row pages its
// walk fetched, stitched by the reference and by the new code. Before 2026-08-27 the walk
// concatenated pages, so the early files still carry the repeats (R5).
describe("over every luvia snapshot, as removePageOverlap stitched it", async () => {
  const paths = [...new Glob("public/worlds/luvia/*.n.json").scanSync(".")].sort();
  const snapshots: { path: string; charIds: number[] }[] = [];
  for (const path of paths) {
    const names = (await Bun.file(path).json()) as { charId?: number[] };
    if (names.charId !== undefined) snapshots.push({ path, charIds: names.charId });
  }

  test("the material holds snapshots with repeats in them", () => {
    let overlapRowsTotal = 0;
    for (const { charIds } of snapshots) overlapRowsTotal += charIds.length - new Set(charIds).size;
    expect(snapshots.length).toBeGreaterThan(3);
    expect(overlapRowsTotal).toBeGreaterThan(0);
  });

  // Measured on 2026-08-27 over the same files (docs/2026-08-27-page-boundary-overlap.md).
  test("the three walks before the fix repeat 43, 52 and 27 rows", () => {
    const overlapRowsBySnapshot = snapshots.slice(0, 4).map(({ charIds }) => {
      const pages: Row[][] = [];
      for (let first = 0; first < charIds.length; first += ROWS_PER_PAGE) {
        pages.push(charIds.slice(first, first + ROWS_PER_PAGE).map((charId) => ({ charId })));
      }
      return stitchPages(pages).overlapRows;
    });
    expect(overlapRowsBySnapshot).toEqual([43, 52, 27, 0]);
  });

  // What removePageOverlap kept of each, transcribed on 2026-12-14 before the reference tree was
  // deleted (W8): the rows it dropped, by their place in the file, and its counts.
  test("each snapshot is stitched to the rows and the counts the reference stitched", () => {
    expect(transcript.snapshots.length).toBeGreaterThan(3);
    for (const expected of transcript.snapshots) {
      const { charIds } = snapshots.find(({ path }) => path === expected.file)!;
      const pages: Row[][] = [];
      for (let first = 0; first < charIds.length; first += ROWS_PER_PAGE) {
        pages.push(charIds.slice(first, first + ROWS_PER_PAGE).map((charId) => ({ charId })));
      }
      const stitched = stitchPages(pages);
      const dropped = new Set(expected.droppedIndices);
      expect({ path: expected.file, charIds: stitched.rows.map((row) => row.charId) }).toEqual({
        path: expected.file,
        charIds: charIds.filter((_, index) => !dropped.has(index)),
      });
      expect({ path: expected.file, overlapRows: stitched.overlapRows, shiftedBoundaries: stitched.shiftedBoundaries }).toEqual({
        path: expected.file,
        overlapRows: expected.overlapRows,
        shiftedBoundaries: expected.shiftedBoundaries,
      });
    }
  });
});
