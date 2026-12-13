/**
 * "Świat → Historia" (design §3.1): one world's counted players over its whole history, on whichever
 * path the bar's filter takes (`CONTEXT.md`, **Default path** and **Filtered path**): `trends.json`
 * as it stands, a preset of "Ostatnio online" out of the world file, or a `dni` between the presets
 * out of the filter files. The points, the activity threshold still worth drawing, the change table
 * and the summary come out of `fold-history.ts`; the time axis comes from the aggregate, never from
 * what was read (AGENTS.md U8).
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { parseTimestamp } from "@/libs/timestamp.ts";
import { ACTIVITY_THRESHOLDS, type Threshold } from "@/libs/vocabulary.ts";
import type { WorldLevels } from "@/src/core/fold-levels.ts";
import {
  foldChangeRows,
  foldFilteredHistory,
  foldHistorySummary,
  foldLevelsHistory,
  foldTrendHistory,
  isUnfiltered,
  pickThreshold,
  pickUsableThresholds,
  type ChangeRow,
  type HistorySummary,
  type HistoryTrend,
} from "@/src/core/fold-history.ts";
import type { WorldTrend } from "@/src/core/fold-trends.ts";
import type { FilterFile } from "@/src/core/parse-filter-file.ts";
import { pickClassCount } from "@/src/core/tally-levels.ts";
import type { ViewState } from "@/src/core/view-state.ts";

export const HISTORY_PATH = { aggregate: "aggregate", worldFile: "worldFile", filterFiles: "filterFiles" } as const;

export type HistoryPath = (typeof HISTORY_PATH)[keyof typeof HISTORY_PATH];

/** What a path is folded from, as far as it was read. */
export type HistorySource =
  | { readonly path: typeof HISTORY_PATH.aggregate }
  | { readonly path: typeof HISTORY_PATH.worldFile; readonly levels: WorldLevels }
  /**
   * One per snapshot of the aggregate, in its order; `null` for one not read, which gets no point
   * (U7). `waitingCount` of those are still on their way; the rest failed.
   */
  | { readonly path: typeof HISTORY_PATH.filterFiles; readonly files: readonly (FilterFile | null)[]; readonly waitingCount: number };

export type HistoryPoint = {
  /** The snapshot of the aggregate this point stands on. */
  readonly snapshot: number;
  readonly startedAt: number;
  readonly total: number;
  /** At the threshold drawn; `null` where none still says something. */
  readonly active: number | null;
  /** All six, in `PROFESSIONS`' order. */
  readonly byProfession: readonly number[];
  readonly isSuspect: boolean;
};

export type HistoryReading = {
  readonly path: HistoryPath;
  /** Every snapshot of the aggregate, read or not: the period the charts describe. */
  readonly axis: readonly number[];
  readonly points: readonly HistoryPoint[];
  readonly threshold: Threshold | null;
  readonly usableThresholds: readonly Threshold[];
  /** One per point. */
  readonly changes: readonly ChangeRow[];
  readonly summary: HistorySummary | null;
  /** The snapshots the filter files' path still waits for, and what their reading costs, `~` (U14); 0 on the other paths. */
  readonly waitingCount: number;
  readonly priceBytes: number;
  /** The filter files that failed, each a hole in the history; 0 on the other paths. */
  readonly failedCount: number;
};

export const HISTORY_BOARD = { gap: "gap", drawn: "drawn" } as const;

export const HISTORY_GAP = {
  /** `trends.json` holds no snapshot of the world. */
  notInTrends: "notInTrends",
  /** The world file names a snapshot the aggregate does not: one was published after the other. */
  filesOutOfStep: "filesOutOfStep",
} as const;

export type HistoryGap = (typeof HISTORY_GAP)[keyof typeof HISTORY_GAP];

export type HistoryBoard =
  | { readonly kind: typeof HISTORY_BOARD.gap; readonly gap: HistoryGap }
  | { readonly kind: typeof HISTORY_BOARD.drawn; readonly reading: HistoryReading };

/** Which path the bar's filter takes. */
export function pickHistoryPath(view: Readonly<ViewState>): HistoryPath {
  if (isUnfiltered(view)) {
    return HISTORY_PATH.aggregate;
  }
  return pickClassCount(view.days) === null ? HISTORY_PATH.filterFiles : HISTORY_PATH.worldFile;
}

export function foldHistoryBoard(trend: Readonly<WorldTrend> | null, source: Readonly<HistorySource>, view: Readonly<ViewState>): HistoryBoard {
  assert(source.path === pickHistoryPath(view), "the source is the path the view takes");
  if (trend === null) {
    return { kind: HISTORY_BOARD.gap, gap: HISTORY_GAP.notInTrends };
  }
  if (trend.id.length === 0) {
    return { kind: HISTORY_BOARD.gap, gap: HISTORY_GAP.notInTrends };
  }
  const axis = trend.startedAt.map((text) => assertDefined(parseTimestamp(text), "every snapshot of trends.json began at a time it states"));

  // The path's history, each point carried back to the aggregate's snapshot it stands on
  let history: HistoryTrend;
  let snapshots: readonly number[];
  let waitingCount = 0;
  let failedCount = 0;
  switch (source.path) {
    case HISTORY_PATH.aggregate: {
      history = foldTrendHistory(trend);
      snapshots = history.snapshots;
      break;
    }
    case HISTORY_PATH.worldFile: {
      history = foldLevelsHistory(source.levels, view);
      const indexById = new Map(trend.id.map((id, index) => [id, index]));
      const mapped = history.snapshots.map((snapshot) => indexById.get(assertDefined(source.levels.id[snapshot], "a snapshot of the file has an id")) ?? null);
      if (mapped.includes(null)) {
        return { kind: HISTORY_BOARD.gap, gap: HISTORY_GAP.filesOutOfStep };
      }
      snapshots = mapped.map((snapshot) => assertDefined(snapshot, "every snapshot was found above"));
      break;
    }
    case HISTORY_PATH.filterFiles: {
      assert(source.files.length === trend.id.length, "a filter file, or none, per snapshot of the aggregate");
      history = foldFilteredHistory(source.files, view);
      snapshots = history.snapshots;
      const unread = source.files.filter((file) => file === null).length;
      assert(source.waitingCount >= 0, "none or more on their way");
      assert(source.waitingCount <= unread, "and only of those not read");
      waitingCount = source.waitingCount;
      failedCount = unread - source.waitingCount;
      break;
    }
  }

  const threshold = pickThreshold(view.threshold, view.days);
  const thresholdIndex = threshold === null ? -1 : ACTIVITY_THRESHOLDS.findIndex(({ key }) => key === threshold);
  const points = snapshots.map((snapshot, point) => ({
    snapshot,
    startedAt: assertDefined(axis[snapshot], "a point stands on a snapshot of the aggregate"),
    total: assertDefined(history.total[point], "a total per point"),
    active: thresholdIndex < 0 ? null : assertDefined(history.active[thresholdIndex]?.[point], "a count per threshold and point"),
    byProfession: history.byProfession.map((series) => assertDefined(series[point], "a count per profession and point")),
    isSuspect: trend.suspect[snapshot] === 1,
  }));
  for (const [index, point] of points.entries()) {
    if (index > 0) {
      assert(point.startedAt > assertDefined(points[index - 1], "a point before").startedAt, "points run forward in time");
    }
  }
  const totals = points.map(({ total }) => total);
  const startedAt = points.map(({ startedAt: milliseconds }) => milliseconds);
  return {
    kind: HISTORY_BOARD.drawn,
    reading: {
      path: source.path,
      axis,
      points,
      threshold,
      usableThresholds: pickUsableThresholds(view.days),
      changes: foldChangeRows(totals, startedAt),
      summary: foldHistorySummary(totals, startedAt),
      waitingCount,
      priceBytes: waitingCount * trend.bytes,
      failedCount,
    },
  };
}
