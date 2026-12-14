/**
 * What the sticky bar reads out of the data (design §3.2): the days a snapshot stands on, and the
 * histogram of counted players per level on the day the page stands on, from the file the visible
 * board stands on. A snapshot's day is its `startedAt`'s, through the manifest, never its id's
 * (`CONTEXT.md`, **Id**). The histogram is the mockups' `rangePicker` counts
 * (`design/2026-12-13-redesign/gen/picker.py`).
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { encodeIsoDay, parseTimestamp } from "@/libs/timestamp.ts";
import { PROFESSIONS } from "@/libs/vocabulary.ts";
import type { WorldLevelClasses, WorldLevels } from "@/src/core/fold-levels.ts";
import { pickStartedAt, type Manifest } from "@/src/core/parse-manifest.ts";
import { LEVEL_MAXIMUM } from "@/src/core/parse-level-files.ts";
import { pickBase, pickCommonDay, pickSnapshot } from "@/src/core/pick-snapshot.ts";
import { pickClassCount } from "@/src/core/tally-levels.ts";
import { WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import type { ViewState } from "@/src/core/view-state.ts";

/** Why the histogram has no counts. */
export const LEVEL_BAR_GAP = {
  /** A `dni` between the presets cannot be read off the level files' classes (design §4.2). */
  daysBetweenPresets: "daysBetweenPresets",
  /** No world had a snapshot on or before the day. */
  notTrackedYet: "notTrackedYet",
  /** A level file names a snapshot the manifest does not: one of the two was published after the other. */
  filesOutOfStep: "filesOutOfStep",
} as const;

export type LevelBarGap = (typeof LEVEL_BAR_GAP)[keyof typeof LEVEL_BAR_GAP];

export type LevelBar = {
  /** The highest level the file holds: the range "every level" reaches to. */
  readonly top: number;
  /** Counted players at each level, index 0 for level 1, up to `top`; `null` with the gap that says why. */
  readonly counts: readonly number[] | null;
  /**
   * Each level's counted players by profession, all six whatever the bar keeps, in `counts`' order;
   * `null` where the file sums the professions by level (`levels.json`) or `counts` is.
   */
  readonly professionCounts: readonly (readonly number[])[] | null;
  readonly gap: LevelBarGap | null;
  /** `levels.json` sums every profession by level, so a narrowed bar is not what it counts there. */
  readonly isProfessionSplit: boolean;
  /** The day the counted snapshots stand on: the world's, or the one most worlds share. */
  readonly atDay: string | null;
  /** A world's comparison; `null` on every world, where each world has its own, and for a world's first. */
  readonly baseDay: string | null;
  /** The worlds summed: one for a world, those on the common day for every world. */
  readonly worldCount: number;
};

/** Every day a snapshot of the world, or of any world, stands on: ascending, none twice. */
export function foldSnapshotDays(manifest: Readonly<Manifest>, world: string | null): readonly string[] {
  assert(manifest.worlds.length <= WORLDS_MAXIMUM, "no more worlds than are tracked");
  const days = new Set<string>();
  for (const manifestWorld of manifest.worlds) {
    if (world !== null) {
      if (manifestWorld.name !== world) {
        continue;
      }
    }
    for (const { startedAt } of manifestWorld.entries) {
      // A snapshot without `startedAt` has no day, and no level file holds it.
      const milliseconds = startedAt === null ? null : parseTimestamp(startedAt);
      if (milliseconds !== null) {
        days.add(encodeIsoDay(milliseconds));
      }
    }
  }
  return [...days].sort();
}

/** One world, from `levels/<world>.json`: the professions the bar keeps, at the picked snapshot. */
export function foldWorldLevelBar(manifest: Readonly<Manifest>, levels: Readonly<WorldLevels>, world: string, view: Readonly<ViewState>): LevelBar {
  const top = calculateTop(levels.level);
  const empty = { top, counts: null, professionCounts: null, isProfessionSplit: true, atDay: null, baseDay: null, worldCount: 1 };
  const days = pickWorldDays(manifest, world, levels.id);
  if (days === null) {
    return { ...empty, gap: LEVEL_BAR_GAP.filesOutOfStep };
  }
  const classCount = pickClassCount(view.days);
  if (classCount === null) {
    return { ...empty, gap: LEVEL_BAR_GAP.daysBetweenPresets };
  }
  const atIndex = pickSnapshot(days, view.day ?? assertDefined(days.at(-1), "a world file holds a snapshot"));
  if (atIndex === null) {
    return { ...empty, gap: LEVEL_BAR_GAP.notTrackedYet };
  }
  const baseIndex = pickBase(days, atIndex, view.base);

  // Every profession by level, and the bar's counts of the kept ones
  const professionCounts = Array.from({ length: top }, () => new Array<number>(PROFESSIONS.length).fill(0));
  const counts = new Array<number>(top).fill(0);
  for (const [professionIndex, { id }] of PROFESSIONS.entries()) {
    const isKept = view.professions.includes(id);
    const byClass = assertDefined(levels.byProfessionClass[professionIndex], "a table per profession");
    for (const byLevel of byClass.slice(0, classCount)) {
      for (const [levelIndex, level] of levels.level.entries()) {
        const count = assertDefined(byLevel[levelIndex]?.[atIndex], "a count per level and snapshot");
        const atLevel = assertDefined(professionCounts[level - 1], "a level up to the top");
        atLevel[professionIndex] = assertDefined(atLevel[professionIndex], "a count per profession") + count;
        if (isKept) {
          counts[level - 1] = assertDefined(counts[level - 1], "a level up to the top") + count;
        }
      }
    }
  }
  return {
    ...empty,
    counts,
    professionCounts,
    gap: null,
    atDay: assertDefined(days[atIndex], "the picked snapshot has a day"),
    baseDay: baseIndex === null ? null : assertDefined(days[baseIndex], "the comparison has a day"),
  };
}

/**
 * Every world, from `levels.json`: the worlds whose snapshot stands on the day most of them share,
 * as "Wszystkie światy" sums them (`foldAllWorlds`).
 */
export function foldAllWorldsLevelBar(manifest: Readonly<Manifest>, worlds: ReadonlyMap<string, WorldLevelClasses>, view: Readonly<ViewState>): LevelBar {
  assert(worlds.size <= WORLDS_MAXIMUM, "no more worlds than are tracked");
  const top = calculateTop([...worlds.values()].flatMap(({ level }) => level.slice(-1)));
  const isProfessionSplit = view.professions.length === PROFESSIONS.length;
  const empty = { top, counts: null, professionCounts: null, isProfessionSplit, atDay: null, baseDay: null, worldCount: 0 };
  const classCount = pickClassCount(view.days);
  if (classCount === null) {
    return { ...empty, gap: LEVEL_BAR_GAP.daysBetweenPresets };
  }

  // Each world's snapshot on the day, and the day most of them share
  const allDays = foldSnapshotDays(manifest, null);
  const at = view.day ?? allDays.at(-1) ?? null;
  const picked: { world: WorldLevelClasses; atIndex: number; day: string }[] = [];
  for (const [name, world] of worlds) {
    const days = pickWorldDays(manifest, name, world.id);
    if (days === null) {
      return { ...empty, gap: LEVEL_BAR_GAP.filesOutOfStep };
    }
    const atIndex = at === null ? null : pickSnapshot(days, at);
    if (atIndex !== null) {
      picked.push({ world, atIndex, day: assertDefined(days[atIndex], "the picked snapshot has a day") });
    }
  }
  const commonDay = pickCommonDay(picked.map(({ day }) => day));
  if (commonDay === null) {
    return { ...empty, gap: LEVEL_BAR_GAP.notTrackedYet };
  }

  const counts = new Array<number>(top).fill(0);
  const common = picked.filter(({ day }) => day === commonDay);
  for (const { world, atIndex } of common) {
    for (const byLevel of world.byClass.slice(0, classCount)) {
      for (const [levelIndex, level] of world.level.entries()) {
        const count = assertDefined(byLevel[levelIndex]?.[atIndex], "a count per level and snapshot");
        counts[level - 1] = assertDefined(counts[level - 1], "a level up to the top") + count;
      }
    }
  }
  return { ...empty, counts, gap: null, atDay: commonDay, worldCount: common.length };
}

/** The highest of the levels a file holds, and level 1 where it holds none. */
export function calculateTop(levels: readonly number[]): number {
  const top = Math.max(1, ...levels);
  assert(top <= LEVEL_MAXIMUM, "a level file holds no level past the game's cap");
  return top;
}

/** The day of each snapshot a level file names, in its order; `null` where the manifest does not know one. */
function pickWorldDays(manifest: Readonly<Manifest>, world: string, ids: readonly string[]): readonly string[] | null {
  return pickStartedAt(manifest, world, ids)?.map(encodeIsoDay) ?? null;
}
