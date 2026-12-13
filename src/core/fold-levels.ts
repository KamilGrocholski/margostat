/**
 * The level files (design §4.2): every world's snapshots folded by level, profession and activity
 * class. `levels/<world>.json` holds one world's cells and its new characters; `levels.json` holds
 * every world's cells summed over professions, and its professions summed over levels. Both are
 * summed out of the one fold here, so they cannot disagree, and `verifyLevelsAgainstTrend` holds
 * them to `trends.json` number for number (AGENTS.md C14).
 */

import { assert, assertDefined } from "@/libs/assert.ts";
import { encodeJson } from "@/libs/json-text.ts";
import { ACTIVITY_BUCKET_COUNT, ACTIVITY_CLASS_BY_BUCKET, ACTIVITY_CLASS_COUNT, PROFESSIONS, pickActivityClass } from "@/libs/vocabulary.ts";
import { composeDatedSnapshots, isCountedRow, type DatedSnapshot, type WorldTrend } from "@/src/core/fold-trends.ts";

export type LevelSnapshot = DatedSnapshot & {
  /** Row i of the names file of the same id. `null`: that file has no `charId`, or there is none. */
  readonly charIds: readonly number[] | null;
};

/** `levels/<world>.json`. Every series runs over the snapshots in `id`'s order. */
export type WorldLevels = {
  readonly id: readonly string[];
  /** Every level a counted character stood on in any snapshot of the world, ascending. */
  readonly level: readonly number[];
  /** [profession][class][level][snapshot] */
  readonly byProfessionClass: readonly (readonly (readonly (readonly number[])[])[])[];
  /**
   * [profession][level][snapshot]: characters whose `charId` the previous snapshot does not hold,
   * at their level in this one. `null` where either side of the pair has no `charId`, and in the
   * first snapshot. A character the previous walk missed reads as new, so it is "około" (R6).
   */
  readonly newCharacters: readonly (readonly (readonly (number | null)[])[])[];
};

/** One world of `levels.json`. */
export type WorldLevelClasses = {
  readonly id: readonly string[];
  readonly level: readonly number[];
  /** [class][level][snapshot] */
  readonly byClass: readonly (readonly (readonly number[])[])[];
  /** [profession][class][snapshot], all levels. */
  readonly byProfession: readonly (readonly (readonly number[])[])[];
};

/** One world of `levels.json` as published: its classes, and what its own file costs a visitor. */
export type PublishedLevelClasses = WorldLevelClasses & {
  /**
   * The gzip size of `levels/<world>.json` as the rebuild writes it: what a split by profession
   * pays for this world (AGENTS.md U14). Measured over the file, as `trends.json`'s `bytes` is.
   */
  readonly bytes: number;
};

export const LEVELS_SCHEMA = 1;

export const LEVEL_FILE_KIND = { levels: "levels", worldLevels: "world-levels" } as const;

export function foldWorldLevels(snapshots: readonly LevelSnapshot[]): WorldLevels {
  const dated = composeDatedSnapshots(snapshots);

  // The world's levels: every one a counted character stood on
  const levelSet = new Set<number>();
  for (const { filters } of dated) {
    for (let row = 0; row < filters.count; row += 1) {
      const level = assertDefined(filters.level[row], "every column holds `count` rows");
      if (isCountedRow(level, assertDefined(filters.profession[row], "every column holds `count` rows"))) {
        levelSet.add(level);
      }
    }
  }
  const level = [...levelSet].sort((left, right) => left - right);
  const indexByLevel = new Map(level.map((value, index) => [value, index]));

  const byProfessionClass = PROFESSIONS.map(() =>
    Array.from({ length: ACTIVITY_CLASS_COUNT }, () => level.map(() => new Array<number>(dated.length).fill(0))),
  );
  const newCharacters = PROFESSIONS.map(() => level.map(() => new Array<number | null>(dated.length).fill(null)));

  for (const [snapshot, { filters, charIds }] of dated.entries()) {
    // Its cells: one count per profession, class and level
    for (let row = 0; row < filters.count; row += 1) {
      const rowLevel = assertDefined(filters.level[row], "every column holds `count` rows");
      const profession = assertDefined(filters.profession[row], "every column holds `count` rows");
      const days = filters.days[row];
      assert(days !== undefined, "every column holds `count` rows");
      if (isCountedRow(rowLevel, profession)) {
        const series = byProfessionClass[profession - 1]?.[pickActivityClass(days)]?.[assertDefined(indexByLevel.get(rowLevel), "a counted level is in the world's levels")];
        assert(series !== undefined, "a counted row has a cell");
        series[snapshot] = assertDefined(series[snapshot], "a series has a count per snapshot") + 1;
      }
    }

    // Its new characters, where both sides of the pair carry charId
    const previousCharIds = dated[snapshot - 1]?.charIds ?? null;
    if (previousCharIds === null) {
      continue;
    }
    if (charIds === null) {
      continue;
    }
    assert(charIds.length === filters.count, "a names file holds a charId for every row of its filter file");
    for (const professionSeries of newCharacters) {
      for (const series of professionSeries) {
        series[snapshot] = 0;
      }
    }
    const previous = new Set(previousCharIds);
    // A snapshot fetched before stitching may hold a character twice; it is one new character, at its first row.
    const counted = new Set<number>();
    for (const [row, charId] of charIds.entries()) {
      const rowLevel = assertDefined(filters.level[row], "every column holds `count` rows");
      const profession = assertDefined(filters.profession[row], "every column holds `count` rows");
      if (!isCountedRow(rowLevel, profession)) {
        continue;
      }
      if (previous.has(charId)) {
        continue;
      }
      if (counted.has(charId)) {
        continue;
      }
      counted.add(charId);
      const series = newCharacters[profession - 1]?.[assertDefined(indexByLevel.get(rowLevel), "a counted level is in the world's levels")];
      assert(series !== undefined, "a counted row has a cell");
      series[snapshot] = assertDefined(series[snapshot], "a comparable pair has zeroed its cells") + 1;
    }
  }

  return { id: dated.map(({ id }) => id), level, byProfessionClass, newCharacters };
}

/** One world of `levels.json`, summed out of its world file. */
export function foldLevelClasses(world: Readonly<WorldLevels>): WorldLevelClasses {
  const snapshotCount = world.id.length;
  const byClass = Array.from({ length: ACTIVITY_CLASS_COUNT }, (_, activityClass) =>
    world.level.map((_, levelIndex) =>
      Array.from({ length: snapshotCount }, (_, snapshot) =>
        world.byProfessionClass.reduce(
          (sum, professionCells) => sum + assertDefined(professionCells[activityClass]?.[levelIndex]?.[snapshot], "every cell is a count"),
          0,
        ),
      ),
    ),
  );
  const byProfession = world.byProfessionClass.map((professionCells) =>
    professionCells.map((classCells) =>
      Array.from({ length: snapshotCount }, (_, snapshot) =>
        classCells.reduce((sum, levelSeries) => sum + assertDefined(levelSeries[snapshot], "every cell is a count"), 0),
      ),
    ),
  );
  return { id: world.id, level: world.level, byClass, byProfession };
}

/**
 * The guard of design §4.2, run on every rebuild: summed over levels, a world of `levels.json` is
 * its `trends.json` row, number for number. The classes fold the aggregate's buckets as
 * `ACTIVITY_CLASS_BY_BUCKET` does.
 */
export function verifyLevelsAgainstTrend(levels: Readonly<WorldLevelClasses>, trend: Readonly<WorldTrend>): void {
  assert(levels.id.length === trend.id.length, "the level files and the aggregate hold the same snapshots");
  for (const [snapshot, id] of levels.id.entries()) {
    assert(trend.id[snapshot] === id, "in the same order");
    const classTotals = levels.byClass.map((classCells) =>
      classCells.reduce((sum, levelSeries) => sum + assertDefined(levelSeries[snapshot], "every cell is a count"), 0),
    );
    const bucketTotals = Array.from({ length: ACTIVITY_CLASS_COUNT }, () => 0);
    for (let bucket = 0; bucket < ACTIVITY_BUCKET_COUNT; bucket += 1) {
      const activityClass = assertDefined(ACTIVITY_CLASS_BY_BUCKET[bucket], "every bucket has a class");
      bucketTotals[activityClass] = assertDefined(bucketTotals[activityClass], "a class is one of four") + assertDefined(trend.act[bucket]?.[snapshot], "the aggregate has a count per bucket");
    }
    for (const [activityClass, total] of classTotals.entries()) {
      assert(total === bucketTotals[activityClass], "each class is its buckets' sum in the aggregate");
    }
    assert(classTotals.reduce((sum, total) => sum + total, 0) === trend.total[snapshot], "the classes sum to the aggregate's total");
    for (const [profession, classCells] of levels.byProfession.entries()) {
      const professionTotal = classCells.reduce((sum, series) => sum + assertDefined(series[snapshot], "every cell is a count"), 0);
      assert(professionTotal === trend.byProf[profession]?.[snapshot], "each profession is the aggregate's count of it");
    }
  }
}

export function encodeLevels(builtAt: string, levelsByWorld: ReadonlyMap<string, PublishedLevelClasses>): string {
  for (const { bytes } of levelsByWorld.values()) {
    assert(Number.isSafeInteger(bytes), "a file's size is counted in whole bytes");
    assert(bytes > 0, "and a gzip of any text holds some");
  }
  // In the map's order, which is the order the worlds were folded in.
  return encodeJson({ schema: LEVELS_SCHEMA, kind: LEVEL_FILE_KIND.levels, builtAt, worlds: Object.fromEntries(levelsByWorld) }, 0);
}

export function encodeWorldLevels(world: string, builtAt: string, levels: Readonly<WorldLevels>): string {
  return encodeJson(
    {
      schema: LEVELS_SCHEMA,
      kind: LEVEL_FILE_KIND.worldLevels,
      world,
      builtAt,
      id: levels.id,
      level: levels.level,
      byProfessionClass: levels.byProfessionClass,
      newCharacters: levels.newCharacters,
    },
    0,
  );
}
