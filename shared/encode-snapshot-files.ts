/**
 * A stitched walk written as the snapshot pair, schema 3 (design §4.1, `CONTEXT.md`): the filter
 * file, columnar, holding everything filtering needs, and the names file, holding nicknames and
 * `charId`. Both keep the same row order, and row i is rank i+1, so rank is never stored. The
 * text is the data contract (AGENTS.md D7): its keys, their order, and `suspect` left out where
 * the guard said nothing, exactly as every published snapshot of this schema has it. A row and a
 * population drop are typed here, with the contract, and not beside the scraper that makes them.
 */

import { assert } from "@/lib/assert.ts";
import { encodeJson } from "@/lib/json-text.ts";
import { encodeIsoTime } from "@/lib/timestamp.ts";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/shared/ladder-bounds.ts";
import type { ProfessionId } from "@/shared/vocabulary.ts";

export type LadderRow = {
  readonly name: string;
  readonly charId: number;
  readonly level: number;
  readonly profession: ProfessionId;
  readonly honor: number;
  /** 0 is less than 24 hours ago; `null` is an account never used (`CONTEXT.md`, days). */
  readonly days: number | null;
};

export type PopulationDrop = {
  readonly reason: string;
  readonly previousCount: number;
  readonly count: number;
  /** The share of characters lost: 0.12 is −12%. */
  readonly drop: number;
};

export type SnapshotMeta = {
  readonly world: string;
  /** The snapshot's id, and the stem of its file names. Not a date (`CONTEXT.md`, id). */
  readonly timestamp: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly pages: number;
  readonly skippedRows: number;
  readonly overlapRows: number;
  readonly suspect: PopulationDrop | null;
};

export type SnapshotFileTexts = {
  readonly filters: string;
  readonly names: string;
};

export const SNAPSHOT_SCHEMA = 3;

export const SNAPSHOT_FILE_KIND = { filter: "filter", names: "names" } as const;

export type SnapshotFileKind = (typeof SNAPSHOT_FILE_KIND)[keyof typeof SNAPSHOT_FILE_KIND];

export const SNAPSHOT_FILE_SUFFIX = { filter: ".f.json", names: ".n.json" } as const;

// The most snapshots one world has on record is 23 (design §9.3, measured 2026-12-13).
export const SNAPSHOTS_MAXIMUM = 1000;

// A snapshot's id as every walk on record wrote it, `2026-12-13T08-29-29`. It stands in a file name.
const SNAPSHOT_ID_TEXT = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/;

export function encodeSnapshotFiles(rows: readonly LadderRow[], meta: SnapshotMeta): SnapshotFileTexts {
  assert(rows.length <= ROWS_PER_PAGE * PAGES_MAXIMUM, "a snapshot holds no more rows than a walk can read");
  assert(meta.world !== "", "a snapshot names its world");
  assert(meta.timestamp !== "", "a snapshot has an id");
  assert(Number.isSafeInteger(meta.pages), "a walk read a whole number of pages");
  assert(meta.pages >= 1, "at least one");
  assert(meta.pages <= PAGES_MAXIMUM, "and no more than PAGES_MAXIMUM");
  assert(Number.isSafeInteger(meta.skippedRows), "rows skipped are a whole count");
  assert(meta.skippedRows >= 0, "of none or more");
  assert(Number.isSafeInteger(meta.overlapRows), "rows fetched twice are a whole count");
  assert(meta.overlapRows >= 0, "of none or more");
  // JSON writes a number that is not finite as `null`, a value nobody wrote (D6).
  for (const row of rows) {
    assert(Number.isSafeInteger(row.charId), "a charId is a whole number");
    assert(Number.isSafeInteger(row.level), "a level is a whole number");
    assert(row.level >= 1, "a level is never below 1");
    assert(Number.isSafeInteger(row.honor), "honor is a whole number");
    if (row.days !== null) {
      assert(Number.isSafeInteger(row.days), "days are a whole number");
      assert(row.days >= 0, "days ago are never below today");
    }
  }

  const head = {
    schema: SNAPSHOT_SCHEMA,
    kind: SNAPSHOT_FILE_KIND.filter,
    world: meta.world,
    timestamp: meta.timestamp,
    startedAt: meta.startedAt,
    finishedAt: meta.finishedAt,
    pages: meta.pages,
    skippedRows: meta.skippedRows,
    overlapRows: meta.overlapRows,
  };
  const columns = {
    count: rows.length,
    level: rows.map((row) => row.level),
    profession: rows.map((row) => row.profession),
    honor: rows.map((row) => row.honor),
    days: rows.map((row) => row.days),
  };
  const suspect = meta.suspect;
  // A snapshot the guard said nothing about carries no `suspect` key at all, never `null`.
  let filters: string;
  if (suspect === null) {
    filters = encodeJson({ ...head, ...columns }, 0);
  } else {
    assert(Number.isFinite(suspect.drop), "a population drop is a share");
    assert(suspect.count === rows.length, "the guard was asked about this snapshot's count");
    filters = encodeJson({
      ...head,
      suspect: {
        reason: suspect.reason,
        previousCount: suspect.previousCount,
        count: suspect.count,
        drop: suspect.drop,
      },
      ...columns,
    }, 0);
  }

  const names = encodeJson({
    schema: SNAPSHOT_SCHEMA,
    kind: SNAPSHOT_FILE_KIND.names,
    world: meta.world,
    timestamp: meta.timestamp,
    count: rows.length,
    name: rows.map((row) => row.name),
    charId: rows.map((row) => row.charId),
  }, 0);

  return { filters, names };
}

/**
 * A snapshot's id from the moment its walk began, in UTC: `2026-12-13T08-29-29`. Colons cannot
 * stand in a file name everywhere, so they become dashes. Ids from before July 2026 carry local
 * time instead (`CONTEXT.md`, id); none is written that way now.
 */
export function encodeSnapshotId(startedAtMilliseconds: number): string {
  const isoTime = encodeIsoTime(startedAtMilliseconds);
  return isoTime.slice(0, "2026-12-13T08:29:29".length).replaceAll(":", "-");
}

export function isSnapshotId(text: string): boolean {
  return SNAPSHOT_ID_TEXT.test(text);
}

export type SnapshotFileName = { readonly id: string; readonly kind: SnapshotFileKind };

/** `2026-12-13T08-29-29.f.json` is the filter file of that id; anything else is `null`. */
export function parseSnapshotFileName(fileName: string): SnapshotFileName | null {
  for (const kind of [SNAPSHOT_FILE_KIND.filter, SNAPSHOT_FILE_KIND.names]) {
    const suffix = SNAPSHOT_FILE_SUFFIX[kind];
    if (fileName.endsWith(suffix)) {
      const id = fileName.slice(0, -suffix.length);
      if (isSnapshotId(id)) {
        return { id, kind };
      }
    }
  }
  return null;
}
