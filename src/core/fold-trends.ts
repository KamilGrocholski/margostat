/**
 * `trends.json` (schema 2, design §4.1): every world's history folded into a few numbers per
 * snapshot, which the page draws without fetching a snapshot. A summary is the shape the page
 * computes itself when a filter is set, so the two paths cannot be told apart on a chart
 * (AGENTS.md C14). The bytes are the reference tree's, `builtAt` aside.
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { encodeJson } from "@/libs/json-text.ts";
import { compareText } from "@/libs/text-order.ts";
import { ACTIVITY_BUCKET_COUNT, PROFESSIONS, pickActivityBucket } from "@/libs/vocabulary.ts";
import type { FilterFile } from "@/src/core/parse-filter-file.ts";

export type SnapshotSummary = {
  readonly total: number;
  /** Five disjoint activity buckets. */
  readonly act: readonly number[];
  /** Six counts, professions 1–6. */
  readonly byProf: readonly number[];
};

/** One world's history, columnar: row i of every column is the same snapshot. */
export type WorldTrend = {
  readonly id: readonly string[];
  readonly startedAt: readonly string[];
  readonly total: readonly number[];
  readonly act: readonly (readonly number[])[];
  readonly byProf: readonly (readonly number[])[];
  readonly suspect: readonly number[];
  /**
   * The gzip size of the newest `.f.json`: what one more snapshot of this world costs a visitor.
   * Measured over the file, because the raw-to-gzip ratio was 4.18 for one world and 4.85 for
   * another (AGENTS.md D8).
   */
  readonly bytes: number;
};

export type DatedSnapshot = { readonly id: string; readonly filters: FilterFile };

export const TRENDS_SCHEMA = 2;

/**
 * A row with no level, or with a profession outside 1–6, reaches no chart, so it counts towards no
 * population either: the same rule as the page's filter, and the one every aggregate folds by.
 */
export function isCountedRow(level: number, profession: number): boolean {
  if (level < 1) {
    return false;
  }
  if (profession < 1) {
    return false;
  }
  return profession <= PROFESSIONS.length;
}

/**
 * The snapshots an aggregate holds, in the order it holds them. One with no `startedAt` has no
 * place on a time axis and is left out; the caller reports how many. The rest are ordered by when
 * their walk began, never by id: ids from before July 2026 carry local time (`CONTEXT.md`). Every
 * aggregate takes its order from here, so their `id` columns cannot disagree.
 */
export function composeDatedSnapshots<Snapshot extends DatedSnapshot>(
  snapshots: readonly Snapshot[],
): readonly (Snapshot & { readonly startedAt: string })[] {
  return snapshots
    .flatMap((snapshot) => (snapshot.filters.startedAt === null ? [] : [{ ...snapshot, startedAt: snapshot.filters.startedAt }]))
    .sort((left, right) => compareText(left.startedAt, right.startedAt));
}

export function foldSnapshot(filters: FilterFile): SnapshotSummary {
  const act: number[] = new Array(ACTIVITY_BUCKET_COUNT).fill(0);
  const byProf: number[] = new Array(PROFESSIONS.length).fill(0);
  let total = 0;
  for (let index = 0; index < filters.count; index += 1) {
    const level = assertDefined(filters.level[index], "every column holds `count` rows");
    const profession = assertDefined(filters.profession[index], "every column holds `count` rows");
    const days = filters.days[index];
    assert(days !== undefined, "every column holds `count` rows");
    if (!isCountedRow(level, profession)) {
      continue;
    }
    total += 1;
    byProf[profession - 1] = assertDefined(byProf[profession - 1], "professions are 1–6") + 1;
    const bucket = pickActivityBucket(days);
    act[bucket] = assertDefined(act[bucket], "a bucket is one of ACTIVITY_BUCKET_COUNT") + 1;
  }
  assert(total <= filters.count, "a population counts no row twice");
  return { total, act, byProf };
}

export function foldWorldTrend(snapshots: readonly DatedSnapshot[], bytes: number): WorldTrend {
  const dated = composeDatedSnapshots(snapshots);
  const summaries = dated.map(({ filters }) => foldSnapshot(filters));
  return {
    id: dated.map(({ id }) => id),
    startedAt: dated.map(({ startedAt }) => startedAt),
    total: summaries.map(({ total }) => total),
    act: Array.from({ length: ACTIVITY_BUCKET_COUNT }, (_, bucket) =>
      summaries.map(({ act }) => assertDefined(act[bucket], "a summary has one count per bucket")),
    ),
    byProf: Array.from({ length: PROFESSIONS.length }, (_, index) =>
      summaries.map(({ byProf }) => assertDefined(byProf[index], "a summary has one count per profession")),
    ),
    suspect: dated.map(({ filters }) => (filters.isSuspect ? 1 : 0)),
    bytes,
  };
}

export function encodeTrends(builtAt: string, trendByWorld: ReadonlyMap<string, WorldTrend>): string {
  // In the map's order, which is the order the worlds were folded in.
  return encodeJson({ schema: TRENDS_SCHEMA, builtAt, worlds: Object.fromEntries(trendByWorld) }, 0);
}
