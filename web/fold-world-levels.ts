/**
 * "Świat → Poziomy" (design §3.1): one world's range level by level against the comparison, the
 * professions of the range or of one level in it, the range over time, and every named range in
 * one table, each against the comparison and against the world's first snapshot. Counted from
 * `levels/<world>.json`. The behaviour is the board's `renderVals`
 * (`design/2026-12-13-redesign/Swiat-poziomy.dc.html`). A named range comes as two numbers: core
 * knows none of the game's names.
 */

import { assert, assertDefined } from "@/lib/assert.ts";
import { encodeIsoDay } from "@/lib/timestamp.ts";
import { PROFESSIONS, type ProfessionId } from "@/shared/vocabulary.ts";
import { foldProfessionShares, type ProfessionShare } from "@/web/fold-comparison.ts";
import { calculateTop, LEVEL_BAR_GAP, type LevelBarGap } from "@/web/fold-level-bar.ts";
import type { WorldLevels } from "@/shared/fold-levels.ts";
import { pickStartedAt, type Manifest } from "@/shared/parse-manifest.ts";
import { LEVEL_MAXIMUM } from "@/shared/parse-level-files.ts";
import { calculateDayNumber, pickBase, pickSnapshot } from "@/web/pick-snapshot.ts";
import { pickClassCount, tallyLevelRows, tallyWorldLevels } from "@/web/tally-levels.ts";
import type { ViewState } from "@/web/view-state.ts";

/** A range asked for by the board's table; `to` is `null` when it is open upwards, to the data's top. */
export type AskedRange = { readonly from: number; readonly to: number | null };

/** One profession at one level, at the picked snapshot and at the comparison; `null` with no comparison. */
export type LevelProfession = { readonly id: ProfessionId; readonly name: string; readonly count: number; readonly baseCount: number | null };

/** One level of the range. */
export type LevelCounts = {
  readonly level: number;
  /** The professions the bar keeps, summed, at the picked snapshot and at the comparison. */
  readonly total: number;
  readonly baseTotal: number | null;
  /** All six, in `PROFESSIONS`' order. */
  readonly professions: readonly LevelProfession[];
};

/** One asked range, handed back with its counts: the professions the bar keeps, summed. */
export type RangeCounts<Range extends AskedRange> = {
  readonly range: Range;
  readonly count: number;
  readonly baseCount: number | null;
  /** At the world's first snapshot. */
  readonly firstCount: number;
};

export type WorldLevelsReading<Range extends AskedRange = AskedRange> = {
  readonly atDay: string;
  readonly firstDay: string;
  /**
   * The compared snapshot's day, the whole days between the two snapshots' days, and the range's
   * count there; `null` at the world's first snapshot, or where no snapshot stands on or before a chosen day.
   */
  readonly comparison: { readonly day: string; readonly elapsedDays: number; readonly count: number } | null;
  /** The board's highest level: an open range runs to it. */
  readonly top: number;
  /** The range, cut to the top. */
  readonly from: number;
  readonly to: number;
  /** The professions the bar keeps over the range, at every snapshot from the first to the picked one (AGENTS.md U8). */
  readonly series: readonly number[];
  readonly count: number;
  readonly firstCount: number;
  /** The level of the range holding the most counted players at the picked snapshot, the lowest of a tie. */
  readonly peakLevel: number;
  /** Every level from `from` to `to`, a level nobody stood on included. */
  readonly levels: readonly LevelCounts[];
  /** The level whose professions the board shows, or `null` for the whole range. */
  readonly focus: number | null;
  /** All six of the range or of the focused level, whatever the bar keeps: a share is of all six (AGENTS.md U10). */
  readonly professions: readonly ProfessionShare[];
  /** All six count fewer than `LEVEL_SMALL_COUNT`: a share's change is a few players, not a trend. */
  readonly isSmall: boolean;
  /** One per asked range, in its order. */
  readonly ranges: readonly RangeCounts<Range>[];
};

export const WORLD_LEVELS_BOARD = { gap: "gap", drawn: "drawn" } as const;

export type WorldLevelsBoard<Range extends AskedRange = AskedRange> =
  | { readonly kind: typeof WORLD_LEVELS_BOARD.gap; readonly gap: LevelBarGap }
  | { readonly kind: typeof WORLD_LEVELS_BOARD.drawn; readonly reading: WorldLevelsReading<Range> };

/** The mockup's bound for a selection too small to read a share's change in. */
export const LEVEL_SMALL_COUNT = 100;

/** "Otchłań" lets in nobody below level 40 (https://pomoc.margonem.pl/index/view,372, section 4.1, read 2026-12-13). */
export const ABYSS_LEVEL_MINIMUM = 40;

/** Above this level "Otchłań" counts a character as this level (the same section). */
export const ABYSS_LEVEL_CAP = 300;

/** The mockup's level for "Otchłań" before a player types one. */
export const ABYSS_LEVEL_DEFAULT = 100;

export function foldWorldLevelsBoard<Range extends AskedRange>(
  manifest: Readonly<Manifest>,
  levels: Readonly<WorldLevels>,
  world: string,
  view: Readonly<ViewState>,
  focus: number | null,
  askedRanges: readonly Range[],
): WorldLevelsBoard<Range> {
  const startedAt = pickStartedAt(manifest, world, levels.id);
  if (startedAt === null) {
    return { kind: WORLD_LEVELS_BOARD.gap, gap: LEVEL_BAR_GAP.filesOutOfStep };
  }
  const classCount = pickClassCount(view.days);
  if (classCount === null) {
    return { kind: WORLD_LEVELS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets };
  }
  const days = startedAt.map(encodeIsoDay);
  const atIndex = pickSnapshot(days, view.day ?? assertDefined(days.at(-1), "a world file holds a snapshot"));
  if (atIndex === null) {
    return { kind: WORLD_LEVELS_BOARD.gap, gap: LEVEL_BAR_GAP.notTrackedYet };
  }
  const baseIndex = pickBase(days, atIndex, view.base);
  const top = calculateTop(levels.level);
  const from = Math.min(top, view.range?.from ?? 1);
  const to = Math.min(top, view.range?.to ?? top);
  assert(from <= to, "a range runs upwards");
  const atDay = assertDefined(days[atIndex], "the picked snapshot has a day");

  // The range over time: the professions the bar keeps
  const series = tallyWorldLevels(levels, { from, to }, classCount, view.professions).counts.slice(0, atIndex + 1);

  // Every level of the range, all six professions, at the picked snapshot, the comparison and the first
  const denseAt = (snapshot: number): readonly (readonly number[])[] => {
    const dense = Array.from({ length: top }, () => PROFESSIONS.map(() => 0));
    for (const row of tallyLevelRows(levels, null, classCount, snapshot)) {
      dense[row.level - 1] = [...row.counts];
    }
    return dense;
  };
  const atLevels = denseAt(atIndex);
  const baseLevels = baseIndex === null ? null : denseAt(baseIndex);
  const firstLevels = denseAt(0);
  const isKept = PROFESSIONS.map(({ id }) => view.professions.includes(id));
  const keptTotal = (counts: readonly number[]) => counts.reduce((sum, count, index) => (isKept[index] ? sum + count : sum), 0);
  const sumRange = (dense: readonly (readonly number[])[], low: number, high: number) => {
    let sum = 0;
    for (let level = low; level <= high; level += 1) {
      sum += keptTotal(assertDefined(dense[level - 1], "a level up to the top"));
    }
    return sum;
  };
  const rangeLevels = Array.from({ length: to - from + 1 }, (_, index) => {
    const level = from + index;
    return {
      level,
      counts: assertDefined(atLevels[level - 1], "a level up to the top"),
      baseCounts: baseLevels === null ? null : assertDefined(baseLevels[level - 1], "a level up to the top"),
    };
  });
  let peakLevel = from;
  for (const { level, counts } of rangeLevels) {
    if (keptTotal(counts) > keptTotal(assertDefined(atLevels[peakLevel - 1], "the peak is a level"))) {
      peakLevel = level;
    }
  }

  // The professions of the range, or of one level of it
  const focused = focus === null ? null : focus < from ? null : focus > to ? null : focus;
  const selection = focused === null ? rangeLevels : rangeLevels.filter(({ level }) => level === focused);
  const sixAt = PROFESSIONS.map((_, profession) => selection.reduce((sum, { counts }) => sum + assertDefined(counts[profession], "a count per profession"), 0));
  const sixBase =
    baseLevels === null
      ? null
      : PROFESSIONS.map((_, profession) =>
          selection.reduce((sum, { baseCounts }) => sum + assertDefined(baseCounts?.[profession], "a compared count per profession"), 0),
        );

  // Every asked range, cut to the top
  const ranges = askedRanges.map((range) => {
    const low = range.from;
    assert(Number.isSafeInteger(low), "a range starts at a level");
    assert(low >= 1, "from level 1");
    const cutHigh = Math.min(top, range.to ?? top);
    if (low > cutHigh) {
      return { range, count: 0, baseCount: baseLevels === null ? null : 0, firstCount: 0 };
    }
    return {
      range,
      count: sumRange(atLevels, low, cutHigh),
      baseCount: baseLevels === null ? null : sumRange(baseLevels, low, cutHigh),
      firstCount: sumRange(firstLevels, low, cutHigh),
    };
  });

  const count = assertDefined(series.at(-1), "a count per snapshot");
  const composeComparison = (index: number) => {
    const day = assertDefined(days[index], "the comparison has a day");
    return { day, elapsedDays: calculateDayNumber(atDay) - calculateDayNumber(day), count: assertDefined(series[index], "a count per snapshot") };
  };
  assert(count === sumRange(atLevels, from, to), "the range over time ends on the levels summed");
  return {
    kind: WORLD_LEVELS_BOARD.drawn,
    reading: {
      atDay,
      firstDay: assertDefined(days[0], "a world file holds a snapshot"),
      comparison: baseIndex === null ? null : composeComparison(baseIndex),
      top,
      from,
      to,
      series,
      count,
      firstCount: assertDefined(series[0], "a count per snapshot"),
      peakLevel,
      levels: rangeLevels.map(({ level, counts, baseCounts }) => ({
        level,
        total: keptTotal(counts),
        baseTotal: baseCounts === null ? null : keptTotal(baseCounts),
        professions: PROFESSIONS.map(({ id, name }, profession) => ({
          id,
          name,
          count: assertDefined(counts[profession], "a count per profession"),
          baseCount: baseCounts === null ? null : assertDefined(baseCounts[profession], "a compared count per profession"),
        })),
      })),
      focus: focused,
      professions: foldProfessionShares(sixAt, sixBase),
      isSmall: sixAt.reduce((sum, value) => sum + value, 0) < LEVEL_SMALL_COUNT,
      ranges,
    },
  };
}

/**
 * The opponents "Otchłań" can pair a level with: the page states the upper side, at most 110% of the
 * level, the gap never under 5 nor over 15, and above 300 counted as 300. The lower side is ours,
 * derived from the same rule: every level whose own upper side reaches this one. Its upper side
 * matches all four of the page's examples (40→45, 75→83, 100→110, 250→265).
 */
export function calculateAbyssRange(level: number): { readonly from: number; readonly to: number; readonly isOpen: boolean } {
  assert(Number.isSafeInteger(level), "a level is whole");
  assert(level >= ABYSS_LEVEL_MINIMUM, "the abyss lets in nobody below its minimum");
  assert(level <= LEVEL_MAXIMUM, "and nobody past the game's cap");
  const calculateGap = (of: number) => Math.min(15, Math.max(5, Math.round(0.1 * Math.min(of, ABYSS_LEVEL_CAP))));
  const counted = Math.min(level, ABYSS_LEVEL_CAP);
  let from = level;
  for (let step = 0; step < LEVEL_MAXIMUM; step += 1) {
    if (from <= ABYSS_LEVEL_MINIMUM) {
      break;
    }
    if (from - 1 + calculateGap(from - 1) < counted) {
      break;
    }
    from -= 1;
  }
  const upper = counted + calculateGap(level);
  return upper >= ABYSS_LEVEL_CAP ? { from, to: LEVEL_MAXIMUM, isOpen: true } : { from, to: upper, isOpen: false };
}
