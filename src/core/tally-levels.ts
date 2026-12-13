/**
 * The counts the boards draw, summed out of the level files (design §4.2): the counted players of a
 * level range under a preset of "Ostatnio online", per snapshot, and their professions. A preset
 * is a number of activity classes counted from the first; a `dni` between the presets cannot be
 * read off classes and takes the filtered path instead.
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import {
  ACTIVITY_BUCKET_BOUNDS,
  ACTIVITY_CLASS_BY_BUCKET,
  ACTIVITY_CLASS_COUNT,
  PROFESSIONS,
  type ProfessionId,
} from "@/libs/vocabulary.ts";
import type { WorldLevelClasses, WorldLevels } from "@/src/core/fold-levels.ts";
import type { LevelRange } from "@/src/core/view-state.ts";

/** A world's counts in one range, a series over its snapshots. */
export type WorldCounts = {
  readonly counts: readonly number[];
  /** [profession][snapshot], all six whatever the bar keeps; `null` where the file cannot split this range. */
  readonly professionCounts: readonly (readonly number[])[] | null;
};

export type WorldLevelCounts = WorldCounts & {
  readonly professionCounts: readonly (readonly number[])[];
  /** [profession][snapshot], since the previous snapshot; `null` where the pair carries no `charId`. */
  readonly newCharacters: readonly (readonly (number | null)[])[];
};

export type LevelRow = { readonly level: number; readonly counts: readonly number[] };

/** How many classes, from the first, a `dni` counts; `null` for a `dni` between the presets. */
export function pickClassCount(days: number | null): number | null {
  if (days === null) {
    return ACTIVITY_CLASS_COUNT;
  }
  const bucket = ACTIVITY_BUCKET_BOUNDS.findIndex(([, upper]) => upper === days);
  if (bucket < 0) {
    return null;
  }
  return assertDefined(ACTIVITY_CLASS_BY_BUCKET[bucket], "every bucket has a class") + 1;
}

/** From `levels.json`: every profession together, and split by profession only over every level. */
export function tallyLevelClasses(world: Readonly<WorldLevelClasses>, range: LevelRange | null, classCount: number): WorldCounts {
  verifyClassCount(classCount);
  const counts = world.id.map((_, snapshot) =>
    world.byClass.slice(0, classCount).reduce((sum, byLevel) => sum + tallyRange(byLevel, world.level, range, snapshot), 0),
  );
  const professionCounts =
    range === null
      ? world.byProfession.map((byClass) =>
          world.id.map((_, snapshot) =>
            byClass.slice(0, classCount).reduce((sum, series) => sum + assertDefined(series[snapshot], "a count per snapshot"), 0),
          ),
        )
      : null;
  return { counts, professionCounts };
}

/** From `levels/<world>.json`: the professions the bar keeps, and all six apart. */
export function tallyWorldLevels(
  world: Readonly<WorldLevels>,
  range: LevelRange | null,
  classCount: number,
  professions: readonly ProfessionId[],
): WorldLevelCounts {
  verifyClassCount(classCount);
  assert(professions.length > 0, "the bar keeps one profession at least");
  const professionCounts = world.byProfessionClass.map((byClass) =>
    world.id.map((_, snapshot) =>
      byClass.slice(0, classCount).reduce((sum, byLevel) => sum + tallyRange(byLevel, world.level, range, snapshot), 0),
    ),
  );
  const counts = world.id.map((_, snapshot) =>
    PROFESSIONS.reduce(
      (sum, { id }, index) =>
        professions.includes(id) ? sum + assertDefined(professionCounts[index]?.[snapshot], "a count per profession and snapshot") : sum,
      0,
    ),
  );
  const newCharacters = world.newCharacters.map((byLevel) =>
    world.id.map((_, snapshot) => {
      // A snapshot's new characters are stated in every cell or in none (parseWorldLevels).
      if (assertDefined(byLevel[0], "a world holds a level")[snapshot] === null) {
        return null;
      }
      return world.level.reduce((sum, level, index) => {
        if (isInRange(level, range)) {
          return sum + assertDefined(byLevel[index]?.[snapshot], "a stated count per level");
        }
        return sum;
      }, 0);
    }),
  );
  return { counts, professionCounts, newCharacters };
}

/** Poziomy's table: each level of the range the file holds, its counted players by profession in one snapshot. */
export function tallyLevelRows(world: Readonly<WorldLevels>, range: LevelRange | null, classCount: number, snapshot: number): readonly LevelRow[] {
  verifyClassCount(classCount);
  assert(snapshot >= 0, "a snapshot from the first");
  assert(snapshot < world.id.length, "to the last");
  return world.level.flatMap((level, index) => {
    if (!isInRange(level, range)) {
      return [];
    }
    const counts = world.byProfessionClass.map((byClass) =>
      byClass.slice(0, classCount).reduce((sum, byLevel) => sum + assertDefined(byLevel[index]?.[snapshot], "a count per level"), 0),
    );
    return [{ level, counts }];
  });
}

function verifyClassCount(classCount: number): void {
  assert(Number.isSafeInteger(classCount), "classes are counted whole");
  assert(classCount >= 1, "a preset counts the first class at least");
  assert(classCount <= ACTIVITY_CLASS_COUNT, "and no more than there are");
}

/** One class's players over the levels of a range in one snapshot; `levels` is the file's, ascending. */
function tallyRange(byLevel: readonly (readonly number[])[], levels: readonly number[], range: LevelRange | null, snapshot: number): number {
  let sum = 0;
  for (const [index, level] of levels.entries()) {
    if (isInRange(level, range)) {
      sum += assertDefined(byLevel[index]?.[snapshot], "a count per level and snapshot");
    }
  }
  return sum;
}

function isInRange(level: number, range: LevelRange | null): boolean {
  if (range === null) {
    return true;
  }
  if (level < range.from) {
    return false;
  }
  return level <= range.to;
}
