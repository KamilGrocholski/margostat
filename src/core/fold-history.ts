/**
 * "Świat → Historia" (design §3.1): a world's counted players over time, how many of them were seen
 * within each threshold, by profession, and the change from snapshot to snapshot. With no filter
 * the aggregate is the answer; a preset of "Ostatnio online" is summed out of the world file, and a
 * `dni` between the presets out of every filter file (`CONTEXT.md`, **Default path** and
 * **Filtered path**). The drawing cannot tell the three apart (AGENTS.md C14).
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { MILLISECONDS_PER_DAY } from "@/libs/timestamp.ts";
import {
  ACTIVITY_BUCKET_BOUNDS,
  ACTIVITY_CLASS_BY_BUCKET,
  ACTIVITY_THRESHOLDS,
  PROFESSIONS,
  isNeverOnline,
  pickActivityBucket,
  type Threshold,
} from "@/libs/vocabulary.ts";
import type { WorldLevels } from "@/src/core/fold-levels.ts";
import { isCountedRow, type WorldTrend } from "@/src/core/fold-trends.ts";
import { SNAPSHOTS_MAXIMUM } from "@/src/core/encode-snapshot-files.ts";
import type { FilterFile } from "@/src/core/parse-filter-file.ts";
import { pickClassCount, tallyWorldLevels } from "@/src/core/tally-levels.ts";
import type { ViewState } from "@/src/core/view-state.ts";

/** What decides who is counted: the bar's range, days and professions. */
export type Filter = Pick<ViewState, "range" | "days" | "professions">;

export type HistoryTrend = {
  /** The aggregate's snapshots that have a point, ascending. A snapshot that was not read has none (AGENTS.md U7). */
  readonly snapshots: readonly number[];
  readonly total: readonly number[];
  /** [threshold][point], cumulative, in `ACTIVITY_THRESHOLDS`' order. */
  readonly active: readonly (readonly number[])[];
  /** [profession][point], all six whatever the bar keeps. */
  readonly byProfession: readonly (readonly number[])[];
};

/** A row of the change table: the oldest point has no change, which is unknown and not zero. */
export type ChangeRow = {
  readonly total: number;
  readonly change: number | null;
  readonly days: number | null;
  readonly perDay: number | null;
};

export type HistorySummary = {
  readonly points: number;
  readonly total: number;
  readonly change: number;
  /** `null` from a first point of nobody, where `main:web/history.ts` wrote 0 (AGENTS.md U6). */
  readonly percent: number | null;
  readonly days: number;
};

/** The default path: no range, every profession, everyone however long ago seen. */
export function isUnfiltered(filter: Readonly<Filter>): boolean {
  if (filter.range !== null) {
    return false;
  }
  if (filter.days !== null) {
    return false;
  }
  return filter.professions.length === PROFESSIONS.length;
}

export function foldTrendHistory(trend: Readonly<WorldTrend>): HistoryTrend {
  return {
    snapshots: trend.id.map((_, snapshot) => snapshot),
    total: trend.total,
    active: ACTIVITY_THRESHOLDS.map(({ buckets }) =>
      trend.id.map((_, snapshot) =>
        buckets.reduce<number>((sum, bucket) => sum + assertDefined(trend.act[bucket]?.[snapshot], "a count per bucket and snapshot"), 0),
      ),
    ),
    byProfession: trend.byProf,
  };
}

/** A preset of "Ostatnio online", out of the world file. */
export function foldLevelsHistory(world: Readonly<WorldLevels>, filter: Readonly<Filter>): HistoryTrend {
  const classCount = assertDefined(pickClassCount(filter.days), "the world file answers the presets only");
  const { counts, professionCounts } = tallyWorldLevels(world, filter.range, classCount, filter.professions);
  // A threshold is its classes from the first; past the preset's last class the filter has left nobody to add.
  const active = ACTIVITY_THRESHOLDS.map(({ buckets }) => {
    for (const [index, bucket] of buckets.entries()) {
      assert(bucket === index, "a threshold is cumulative from the first bucket");
    }
    const widest = assertDefined(ACTIVITY_CLASS_BY_BUCKET[buckets.length - 1], "every bucket has a class");
    return tallyWorldLevels(world, filter.range, Math.min(widest + 1, classCount), filter.professions).counts;
  });
  return { snapshots: world.id.map((_, snapshot) => snapshot), total: counts, active, byProfession: professionCounts };
}

/** A `dni` between the presets, out of each snapshot's filter file; `null` is one not read, and gets no point. */
export function foldFilteredHistory(files: readonly (Readonly<FilterFile> | null)[], filter: Readonly<Filter>): HistoryTrend {
  assert(files.length <= SNAPSHOTS_MAXIMUM, "a world holds no more snapshots than the bound");
  const everyProfession = { ...filter, professions: PROFESSIONS.map(({ id }) => id) };
  const points = files.flatMap((file, snapshot) => {
    if (file === null) {
      return [];
    }
    const active = ACTIVITY_THRESHOLDS.map(() => 0);
    const byProfession = PROFESSIONS.map(() => 0);
    let total = 0;
    for (let index = 0; index < file.count; index += 1) {
      // All six professions apart, as the world file holds them; the total is the ones the bar keeps
      if (!isMatch(file, index, everyProfession)) {
        continue;
      }
      const profession = assertDefined(file.profession[index], "a row has a profession");
      byProfession[profession - 1] = assertDefined(byProfession[profession - 1], "a counted row's profession is one of six") + 1;
      if (!filter.professions.some((id) => id === profession)) {
        continue;
      }
      const days = file.days[index];
      assert(days !== undefined, "a row has days, or null");
      const bucket = pickActivityBucket(days);
      total += 1;
      for (const [threshold, { buckets }] of ACTIVITY_THRESHOLDS.entries()) {
        if (buckets.some((covered) => covered === bucket)) {
          active[threshold] = assertDefined(active[threshold], "a count per threshold") + 1;
        }
      }
    }
    return [{ snapshot, total, active, byProfession }];
  });
  return {
    snapshots: points.map(({ snapshot }) => snapshot),
    total: points.map(({ total }) => total),
    active: ACTIVITY_THRESHOLDS.map((_, threshold) => points.map(({ active }) => assertDefined(active[threshold], "a count per threshold"))),
    byProfession: PROFESSIONS.map((_, profession) =>
      points.map(({ byProfession }) => assertDefined(byProfession[profession], "a count per profession")),
    ),
  };
}

/**
 * The filtered path's rule, `main:web/filters.ts`' `isMatch` without honor. Never online is checked
 * before the days, because a sentinel would pass every comparison (AGENTS.md U9).
 */
export function isMatch(file: Readonly<FilterFile>, index: number, filter: Readonly<Filter>): boolean {
  assert(index >= 0, "a row from the first");
  assert(index < file.count, "to the last");
  const level = assertDefined(file.level[index], "a row has a level");
  const profession = assertDefined(file.profession[index], "a row has a profession");
  if (!isCountedRow(level, profession)) {
    return false;
  }
  if (filter.range !== null) {
    if (level < filter.range.from) {
      return false;
    }
    if (level > filter.range.to) {
      return false;
    }
  }
  if (!filter.professions.some((id) => id === profession)) {
    return false;
  }
  if (filter.days === null) {
    return true;
  }
  const days = file.days[index];
  assert(days !== undefined, "a row has days, or null");
  if (isNeverOnline(days)) {
    return false;
  }
  return assertDefined(days, "never online is out above") <= filter.days;
}

/**
 * The thresholds that still say something under "Ostatnio online": one as wide as the filter or
 * wider counts every match, and three lines on top of each other look like confirmation (AGENTS.md U11).
 */
export function pickUsableThresholds(days: number | null): readonly Threshold[] {
  return ACTIVITY_THRESHOLDS.flatMap(({ key, buckets }) => {
    const widest = assertDefined(buckets[buckets.length - 1], "a threshold covers a bucket");
    const bound = assertDefined(ACTIVITY_BUCKET_BOUNDS[widest], "a bucket has bounds")[1];
    if (days === null) {
      return [key];
    }
    return bound < days ? [key] : [];
  });
}

/**
 * The chosen threshold if it still says something, else the widest left; `null` where none is.
 * `main:web/history.ts` tried the default before the widest. The usable thresholds are always the
 * narrowest ones, so wherever the default is usable and the choice is not, the widest left is the
 * default.
 */
export function pickThreshold(threshold: Threshold, days: number | null): Threshold | null {
  const usable = pickUsableThresholds(days);
  if (usable.includes(threshold)) {
    return threshold;
  }
  return usable[usable.length - 1] ?? null;
}

/** Each point against the one before it, per day of the real time between them. */
export function foldChangeRows(total: readonly number[], startedAt: readonly number[]): readonly ChangeRow[] {
  assert(total.length === startedAt.length, "a time per point");
  return total.map((count, index) => {
    if (index === 0) {
      return { total: count, change: null, days: null, perDay: null };
    }
    const change = count - assertDefined(total[index - 1], "a point before this one");
    const days = (assertDefined(startedAt[index], "a time per point") - assertDefined(startedAt[index - 1], "a time per point")) / MILLISECONDS_PER_DAY;
    assert(days > 0, "a later point began later");
    return { total: count, change, days, perDay: change / days };
  });
}

/** From the first point to the last; `null` where there is none. */
export function foldHistorySummary(total: readonly number[], startedAt: readonly number[]): HistorySummary | null {
  assert(total.length === startedAt.length, "a time per point");
  const first = total[0];
  const last = total[total.length - 1];
  if (first === undefined) {
    return null;
  }
  const count = assertDefined(last, "a history with a first point has a last");
  const change = count - first;
  return {
    points: total.length,
    total: count,
    change,
    // In `main:web/history.ts`' order of operations, so the two agree to the last bit.
    percent: first > 0 ? (change / first) * 100 : null,
    days: (assertDefined(startedAt[startedAt.length - 1], "a time per point") - assertDefined(startedAt[0], "a time per point")) / MILLISECONDS_PER_DAY,
  };
}
