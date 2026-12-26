/**
 * "Wszystkie światy" (design §3.1): every world against its own comparison, ranked by its change
 * per week, the sums over the worlds that stand on the most common day, and each world's counts
 * over time as an index. A world whose snapshot stands on another day is marked "inny okres" and
 * left out of every sum, so a sum never adds two different moments (`CONTEXT.md`, **Day**). The
 * counts come from `levels.json`, or from every world's own file where the board must split a
 * range by profession (design §4.2). The behaviour is the board's `renderVals`
 * (`design/2026-12-13-redesign/Wszystkie-swiaty-2.dc.html`).
 */

import { assert, assertDefined } from "@/lib/assert.ts";
import { encodeIsoDay } from "@/lib/timestamp.ts";
import { compareText } from "@/lib/text-order.ts";
import { PROFESSIONS } from "@/shared/vocabulary.ts";
import { foldComparison, foldProfessionShares, type Comparison, type ProfessionShare } from "@/web/fold-comparison.ts";
import { foldSnapshotDays, LEVEL_BAR_GAP, type LevelBarGap } from "@/web/fold-level-bar.ts";
import type { PublishedLevelClasses, WorldLevels } from "@/shared/fold-levels.ts";
import { isProfessionSplitNeeded } from "@/web/page-files.ts";
import { pickStartedAt, type Manifest } from "@/shared/parse-manifest.ts";
import { pickBase, pickCommonDay, pickSnapshot } from "@/web/pick-snapshot.ts";
import { pickClassCount, tallyLevelClasses, tallyWorldLevels, type WorldCounts } from "@/web/tally-levels.ts";
import type { Base, ViewState } from "@/web/view-state.ts";
import { WORLDS_MAXIMUM } from "@/shared/tracked-worlds.ts";

export type WorldSeries = {
  readonly world: string;
  /** Each snapshot's `startedAt`, in the aggregate's order. */
  readonly startedAt: readonly number[];
  readonly counts: WorldCounts;
};

export type WorldRow = Comparison & {
  readonly world: string;
  readonly atIndex: number;
  readonly baseIndex: number;
  readonly atDay: string;
  readonly baseDay: string;
  /** Fewer than `SMALL_COUNT` on either side: a percentage of a few players, not a trend. */
  readonly isSmall: boolean;
  /** Stands on another day than the common one, or is compared with another: its change is in no sum. */
  readonly isOtherPeriod: boolean;
};

export const MISSING_REASON = {
  notTracked: "notTracked",
  noBase: "noBase",
  /** Its own file, which a narrowed profession filter counts from, did not arrive. */
  unread: "unread",
} as const;

export type MissingReason = (typeof MISSING_REASON)[keyof typeof MISSING_REASON];

export type MissingWorld = { readonly world: string; readonly reason: MissingReason };

export type AllWorldsReading = {
  readonly commonDay: string | null;
  /** The day most of the worlds on the common day are compared with. */
  readonly commonBaseDay: string | null;
  /** By change per week, the largest first; then by count. */
  readonly rows: readonly WorldRow[];
  readonly missing: readonly MissingWorld[];
  readonly total: {
    /** Over every world on the common day. */
    readonly count: number;
    readonly worldCount: number;
    /** Over those of them compared with the common day too: the two sides of the summed change. */
    readonly comparedCount: number;
    readonly baseCount: number;
    readonly comparedWorldCount: number;
  };
  /** Over the compared worlds; `null` where one of them cannot split the range by profession. */
  readonly professions: readonly ProfessionShare[] | null;
};

/** One world's counts over time, up to its picked snapshot. */
/** One snapshot of a world on the index chart: when it began, its count, and the figure drawn. */
export type IndexPoint = { readonly startedAt: number; readonly count: number; readonly value: number };

/** A world's points from its first snapshot to the picked one, and the last of them, where its name stands. */
export type IndexSeries = { readonly points: readonly IndexPoint[]; readonly last: IndexPoint };

export type IndexLine = {
  readonly world: string;
  /** The count itself. */
  readonly sizes: IndexSeries;
  /** The players gained since the world's first snapshot, 0 at it. */
  readonly changes: IndexSeries;
  /** The change in percent of the world's first snapshot, 0 at it; `null` where that one counted nobody, which no percent starts from. */
  readonly percents: IndexSeries | null;
  readonly isOtherPeriod: boolean;
};

/** One round on the index chart: when it started, and each drawn world's snapshot in it, the highest value first. */
export type IndexRound = {
  readonly startedAt: number;
  readonly points: readonly { readonly world: string; readonly count: number; readonly value: number }[];
};

// A round walks every world in a little over an hour, and two rounds stood two days apart at the
// closest (2026-09-12 and 2026-09-14, measured 2026-12-14 over manifest.json): a gap this long
// between two snapshots starts a new round.
export const ROUND_SPAN_MILLISECONDS = 12 * 60 * 60 * 1000;

export type IndexChart = {
  /** The axis runs from the first walk of any world to the newest picked one, whatever is drawn (AGENTS.md U8). */
  readonly start: number;
  readonly end: number;
  /** In the table's order. */
  readonly lines: readonly IndexLine[];
  /** The fastest riser and faller per week, among the worlds counting `SMALL_COUNT` or more. */
  readonly riser: string | null;
  readonly faller: string | null;
  /** The world that gained the most players and the one that lost the most, among those over the common period. */
  readonly gainer: string | null;
  readonly loser: string | null;
};

/** The world files a split board stands on: how many it needs, how many came, which failed, and the price of the rest. */
export type WorldFilesProgress = {
  readonly needed: number;
  readonly read: number;
  readonly unread: readonly string[];
  /** The gzip size of the files still on their way, as `levels.json` prices each one (AGENTS.md U14). */
  readonly remainingBytes: number;
};

export const ALL_WORLDS_BOARD = { gap: "gap", waiting: "waiting", drawn: "drawn" } as const;

export type AllWorldsBoard =
  | { readonly kind: typeof ALL_WORLDS_BOARD.gap; readonly gap: LevelBarGap }
  /** A narrowed profession filter counts nothing until every world's file is in. */
  | { readonly kind: typeof ALL_WORLDS_BOARD.waiting; readonly files: WorldFilesProgress }
  | {
      readonly kind: typeof ALL_WORLDS_BOARD.drawn;
      readonly reading: AllWorldsReading;
      /** `null` where no world has a snapshot to compare. */
      readonly chart: IndexChart | null;
      readonly files: WorldFilesProgress;
    };

/** A row before the common day is known, holding what the sums need. */
type PickedRow = Omit<WorldRow, "isOtherPeriod"> & { readonly professionCounts: readonly (readonly number[])[] | null };

/** The board's `SMALL`: under it, the table marks a world's percentage "*". */
export const SMALL_COUNT = 50;

/**
 * The board as the bar decides it. `worldLevels` holds each world file read, `null` for one that
 * failed, and nothing for one still on its way. `levels.json` answers every level range with the
 * professions together; a narrowed profession filter, and the professions panel at a narrowed
 * range, take every world's own file (design §4.2).
 */
export function foldAllWorldsBoard(
  manifest: Readonly<Manifest>,
  levels: ReadonlyMap<string, PublishedLevelClasses>,
  worldLevels: ReadonlyMap<string, WorldLevels | null>,
  view: Readonly<ViewState>,
): AllWorldsBoard {
  assert(levels.size <= WORLDS_MAXIMUM, "no more worlds than are tracked");
  const classCount = pickClassCount(view.days);
  if (classCount === null) {
    return { kind: ALL_WORLDS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets };
  }
  const at = view.day ?? foldSnapshotDays(manifest, null).at(-1) ?? null;
  if (at === null) {
    return { kind: ALL_WORLDS_BOARD.gap, gap: LEVEL_BAR_GAP.notTrackedYet };
  }

  // Which world files the board stands on, and how many of them came
  const isProfessionFiltered = view.professions.length < PROFESSIONS.length;
  const isSplitNeeded = isProfessionSplitNeeded(view);
  const names = isSplitNeeded ? [...levels.keys()] : [];
  const files = {
    needed: names.length,
    read: names.filter((name) => (worldLevels.get(name) ?? null) !== null).length,
    unread: names.filter((name) => worldLevels.get(name) === null),
    remainingBytes: names.reduce((sum, name) => (worldLevels.has(name) ? sum : sum + assertDefined(levels.get(name), "a name is levels.json's").bytes), 0),
  };
  const isEveryFileIn = files.read + files.unread.length === files.needed;
  if (isProfessionFiltered) {
    if (!isEveryFileIn) {
      return { kind: ALL_WORLDS_BOARD.waiting, files };
    }
  }
  // A narrowed range alone keeps levels.json's table unless every file came, and came whole.
  const isEveryFileWhole = isEveryFileIn ? files.unread.length === 0 : false;
  const isFromWorldFiles = isProfessionFiltered ? true : isSplitNeeded ? isEveryFileWhole : false;

  // Each world's counts over its snapshots, dated through the manifest
  const series: WorldSeries[] = [];
  for (const [name, world] of levels) {
    const file = isFromWorldFiles ? (worldLevels.get(name) ?? null) : null;
    if (isFromWorldFiles) {
      if (file === null) {
        continue;
      }
    }
    const ids = file === null ? world.id : file.id;
    const startedAt = pickStartedAt(manifest, name, ids);
    if (startedAt === null) {
      return { kind: ALL_WORLDS_BOARD.gap, gap: LEVEL_BAR_GAP.filesOutOfStep };
    }
    const counts =
      file === null ? tallyLevelClasses(world, view.range, classCount) : tallyWorldLevels(file, view.range, classCount, view.professions);
    series.push({ world: name, startedAt, counts });
  }
  const folded = foldAllWorlds(series, at, view.base);
  const reading = isFromWorldFiles
    ? { ...folded, missing: [...folded.missing, ...files.unread.map((world) => ({ world, reason: MISSING_REASON.unread }))] }
    : folded;
  return { kind: ALL_WORLDS_BOARD.drawn, reading, chart: foldIndexChart(series, reading.rows), files };
}

export function foldIndexChart(series: readonly WorldSeries[], rows: readonly WorldRow[]): IndexChart | null {
  if (rows.length === 0) {
    return null;
  }
  const seriesByWorld = new Map(series.map((world) => [world.world, world]));
  const lines = rows.map((row) => {
    const world = assertDefined(seriesByWorld.get(row.world), "a row is a world's series");
    const counts = world.counts.counts.slice(0, row.atIndex + 1);
    const first = assertDefined(counts[0], "a picked world has a first snapshot");
    assert(world.startedAt.length >= counts.length, "a time per count");
    const composeSeries = (calculateValue: (count: number) => number) => {
      const points = counts.map((count, index) => ({ startedAt: assertDefined(world.startedAt[index], "a time per count"), count, value: calculateValue(count) }));
      return { points, last: assertDefined(points.at(-1), "a picked world has a first snapshot") };
    };
    return {
      world: row.world,
      sizes: composeSeries((count) => count),
      changes: composeSeries((count) => count - first),
      percents: first > 0 ? composeSeries((count) => (100 * count) / first - 100) : null,
      isOtherPeriod: row.isOtherPeriod,
    };
  });
  // A handful of players makes any percentage; the table marks those "*" and the chart names none of them.
  const ranked = rows.filter(({ isSmall, percentPerWeek }) => (isSmall ? false : percentPerWeek !== null));
  const riser = ranked.find(({ percentPerWeek }) => assertDefined(percentPerWeek, "a ranked world has a rate") > 0) ?? null;
  const faller = ranked.findLast(({ percentPerWeek }) => assertDefined(percentPerWeek, "a ranked world has a rate") < 0) ?? null;
  // A world over another period changed over another length of time, and is no peer in players; a tie keeps the table's order
  const peers = rows.filter(({ isOtherPeriod }) => !isOtherPeriod);
  const gainer = peers.reduce<WorldRow | null>((best, row) => (row.change > (best?.change ?? 0) ? row : best), null);
  const loser = peers.reduce<WorldRow | null>((worst, row) => (row.change < (worst?.change ?? 0) ? row : worst), null);
  return {
    start: Math.min(...series.map(({ startedAt }) => assertDefined(startedAt[0], "a world in levels.json has a snapshot"))),
    end: Math.max(...lines.map(({ sizes }) => sizes.last.startedAt)),
    lines,
    riser: riser?.world ?? null,
    faller: faller?.world ?? null,
    gainer: gainer?.world ?? null,
    loser: loser?.world ?? null,
  };
}

export function foldAllWorlds(worlds: readonly WorldSeries[], at: string, base: Readonly<Base>): AllWorldsReading {
  assert(worlds.length <= WORLDS_MAXIMUM, "no more worlds than are tracked");

  // Each world's snapshot on the day, and its comparison
  const readings = worlds.map((series): { missing: MissingWorld | null; row: PickedRow | null } => {
    assert(series.counts.counts.length === series.startedAt.length, "a count per snapshot");
    const days = series.startedAt.map(encodeIsoDay);
    const atIndex = pickSnapshot(days, at);
    if (atIndex === null) {
      return { missing: { world: series.world, reason: MISSING_REASON.notTracked }, row: null };
    }
    const baseIndex = pickBase(days, atIndex, base);
    if (baseIndex === null) {
      return { missing: { world: series.world, reason: MISSING_REASON.noBase }, row: null };
    }
    const comparison = foldComparison(series.counts.counts, series.startedAt, atIndex, baseIndex);
    const row = {
      ...comparison,
      world: series.world,
      atIndex,
      baseIndex,
      atDay: assertDefined(days[atIndex], "the picked snapshot has a day"),
      baseDay: assertDefined(days[baseIndex], "the comparison has a day"),
      isSmall: Math.max(comparison.count, comparison.baseCount) < SMALL_COUNT,
      professionCounts: series.counts.professionCounts,
    };
    return { missing: null, row };
  });
  const missing = readings.flatMap(({ missing }) => (missing === null ? [] : [missing]));
  const picked = readings.flatMap(({ row }) => (row === null ? [] : [row]));

  // The common day, the day most worlds on it are compared with, and the sums. A world that joined
  // later would add the growth of a shorter period, so it is counted and its change is not.
  const commonDay = pickCommonDay(picked.map(({ atDay }) => atDay));
  const common = picked.filter(({ atDay }) => atDay === commonDay);
  const commonBaseDay = pickCommonDay(common.map(({ baseDay }) => baseDay));
  const compared = common.filter(({ baseDay }) => baseDay === commonBaseDay);
  const total = {
    count: common.reduce((sum, row) => sum + row.count, 0),
    worldCount: common.length,
    comparedCount: compared.reduce((sum, row) => sum + row.count, 0),
    baseCount: compared.reduce((sum, row) => sum + row.baseCount, 0),
    comparedWorldCount: compared.length,
  };
  const isSplit = compared.every(({ professionCounts }) => professionCounts !== null);
  const professions = isSplit
    ? foldProfessionShares(
        PROFESSIONS.map((_, profession) => compared.reduce((sum, row) => sum + tallyProfession(row, profession, row.atIndex), 0)),
        PROFESSIONS.map((_, profession) => compared.reduce((sum, row) => sum + tallyProfession(row, profession, row.baseIndex), 0)),
      )
    : null;

  const rows = picked
    .map(({ professionCounts: _, ...row }) => ({ ...row, isOtherPeriod: row.atDay !== commonDay || row.baseDay !== commonBaseDay }))
    .sort(compareWorldRows);
  return { commonDay, commonBaseDay, rows, missing, total, professions };
}

function tallyProfession(
  row: Readonly<PickedRow>,
  profession: number,
  snapshot: number,
): number {
  const series = assertDefined(row.professionCounts, "a world split by profession")[profession];
  return assertDefined(series?.[snapshot], "a count per profession and snapshot");
}

function compareWorldRows(left: Readonly<WorldRow>, right: Readonly<WorldRow>): number {
  const leftWeek = left.percentPerWeek ?? -Infinity;
  const rightWeek = right.percentPerWeek ?? -Infinity;
  if (leftWeek !== rightWeek) {
    return rightWeek > leftWeek ? 1 : -1;
  }
  if (left.count !== right.count) {
    return right.count - left.count;
  }
  return compareText(left.world, right.world);
}

/**
 * The rounds among the lines drawn, each with every world's snapshot in it, the highest first as
 * the lines stand at that round. A round runs on while no two snapshots stand more than
 * `ROUND_SPAN_MILLISECONDS` apart; a world walked twice in one is told by its later snapshot.
 */
export function foldIndexRounds(lines: readonly { readonly world: string; readonly series: Readonly<IndexSeries> }[]): readonly IndexRound[] {
  const times = lines.flatMap(({ series }) => series.points.map(({ startedAt }) => startedAt)).toSorted((left, right) => left - right);
  const starts = times.filter((time, at) => (at === 0 ? true : time - assertDefined(times[at - 1], "a time before") > ROUND_SPAN_MILLISECONDS));
  return starts.map((start, round) => {
    const next = starts[round + 1] ?? Infinity;
    const points = lines.flatMap(({ world, series }) => {
      const point = series.points.findLast(({ startedAt }) => (startedAt < start ? false : startedAt < next));
      return point === undefined ? [] : [{ world, count: point.count, value: point.value }];
    });
    assert(points.length > 0, "a round holds the snapshot that started it");
    return { startedAt: start, points: points.toSorted((left, right) => right.value - left.value) };
  });
}
