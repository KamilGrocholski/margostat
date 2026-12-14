/**
 * "Świat → Historia" (design §3.1): one world's counted players over its whole history, on whichever
 * path the bar's filter takes (`CONTEXT.md`, **Default path** and **Filtered path**): `trends.json`
 * as it stands, a preset of "Ostatnio online" out of the world file, or a `dni` between the presets
 * out of the filter files. The points, the activity threshold still worth drawing, the change table
 * and the summary come out of `fold-history.ts`; the time axis comes from the aggregate, never from
 * what was read (AGENTS.md U8).
 */

import { assert, assertDefined } from "@/lib/assert.ts";
import { parseTimestamp } from "@/lib/timestamp.ts";
import { ACTIVITY_THRESHOLDS, PROFESSIONS, type ProfessionId, type Threshold } from "@/shared/vocabulary.ts";
import type { WorldLevels } from "@/shared/fold-levels.ts";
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
} from "@/web/fold-history.ts";
import type { WorldTrend } from "@/shared/fold-trends.ts";
import type { FilterFile } from "@/shared/parse-filter-file.ts";
import { pickClassCount } from "@/web/tally-levels.ts";
import type { ViewState } from "@/web/view-state.ts";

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
  readonly isSuspect: boolean;
  /** Against the point before; the first one's change is unknown, not zero (U6). */
  readonly change: ChangeRow;
};

export type TimedCount = { readonly startedAt: number; readonly count: number };

export type HistoryReading = {
  readonly path: HistoryPath;
  /** Every snapshot of the aggregate, read or not: the period the charts describe (U8). */
  readonly axis: readonly number[];
  readonly axisMinimum: number;
  readonly axisMaximum: number;
  readonly points: readonly HistoryPoint[];
  /** The threshold drawn and its count per point; `null` where none still says something (U11). */
  readonly active: { readonly threshold: Threshold; readonly counts: readonly TimedCount[] } | null;
  /** All six, in `PROFESSIONS`' order, each with its count per point. */
  readonly professionLines: readonly { readonly id: ProfessionId; readonly name: string; readonly counts: readonly TimedCount[] }[];
  readonly usableThresholds: readonly Threshold[];
  readonly summary: { readonly firstStartedAt: number; readonly figures: HistorySummary } | null;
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

  assert(history.total.length === snapshots.length, "a total per point");
  const startedAt = snapshots.map((snapshot) => assertDefined(axis[snapshot], "a point stands on a snapshot of the aggregate"));
  for (const [index, milliseconds] of startedAt.entries()) {
    if (index > 0) {
      assert(milliseconds > assertDefined(startedAt[index - 1], "a point before"), "points run forward in time");
    }
  }
  const changes = foldChangeRows(history.total, startedAt);
  const points = snapshots.map((snapshot, point) => ({
    snapshot,
    startedAt: assertDefined(startedAt[point], "a time per point"),
    total: assertDefined(history.total[point], "a total per point"),
    isSuspect: trend.suspect[snapshot] === 1,
    change: assertDefined(changes[point], "a change row per point"),
  }));
  const countAt = (series: readonly number[] | undefined) =>
    points.map(({ startedAt: milliseconds }, point) => ({ startedAt: milliseconds, count: assertDefined(series?.[point], "a count per point") }));
  const threshold = pickThreshold(view.threshold, view.days);
  const summary = foldHistorySummary(history.total, startedAt);
  return {
    kind: HISTORY_BOARD.drawn,
    reading: {
      path: source.path,
      axis,
      axisMinimum: assertDefined(axis[0], "the aggregate holds a snapshot"),
      axisMaximum: assertDefined(axis.at(-1), "the aggregate holds a snapshot"),
      points,
      active:
        threshold === null
          ? null
          : { threshold, counts: countAt(history.active[ACTIVITY_THRESHOLDS.findIndex(({ key }) => key === threshold)]) },
      professionLines: PROFESSIONS.map(({ id, name }, index) => ({ id, name, counts: countAt(history.byProfession[index]) })),
      usableThresholds: pickUsableThresholds(view.days),
      summary: summary === null ? null : { firstStartedAt: assertDefined(startedAt[0], "a summary has a first point"), figures: summary },
      waitingCount,
      priceBytes: waitingCount * trend.bytes,
      failedCount,
    },
  };
}
