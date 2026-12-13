import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import path from "node:path";
import { AssertionFailure } from "@/libs/assert.ts";
import {
  encodeLevels,
  encodeWorldLevels,
  foldLevelClasses,
  foldWorldLevels,
  verifyLevelsAgainstTrend,
  type LevelSnapshot,
} from "@/src/core/fold-levels.ts";
import { foldWorldTrend } from "@/src/core/fold-trends.ts";
import { parseFilterFile, type FilterFile } from "@/src/core/parse-filter-file.ts";
import { parseNamesFile } from "@/src/core/parse-names-file.ts";

const WORLDS = "public/worlds";

const trends = Bun.file("public/trends.json").json();

// The classes as CONTEXT.md states them, written out here rather than read from the vocabulary.
function classOf(days: number | null): number {
  if (days === null || days < 0) return 3;
  if (days === 0) return 0;
  if (days <= 7) return 1;
  if (days <= 30) return 2;
  return 3;
}

async function readWorld(world: string) {
  const directory = path.join(WORLDS, world);
  const snapshots: LevelSnapshot[] = [];
  const raw: { id: string; startedAt: string | undefined; filters: any; names: any }[] = [];
  for (const fileName of readdirSync(directory).filter((name) => name.endsWith(".f.json"))) {
    const id = fileName.slice(0, -".f.json".length);
    const filtersText = await Bun.file(path.join(directory, fileName)).text();
    const namesText = await Bun.file(path.join(directory, `${id}.n.json`)).text();
    snapshots.push({ id, filters: parseFilterFile(filtersText)!, charIds: parseNamesFile(namesText)!.charIds });
    const filters = JSON.parse(filtersText);
    raw.push({ id, startedAt: filters.startedAt || undefined, filters, names: JSON.parse(namesText) });
  }
  const dated = raw.filter((snapshot) => snapshot.startedAt !== undefined).sort((left, right) => (left.startedAt! < right.startedAt! ? -1 : 1));
  return { snapshots, dated };
}

describe("against the files themselves, every published world", () => {
  test.each(readdirSync(WORLDS))("%s: every cell and every new character counted again from the raw JSON, and the guard of design §4.2", async (world) => {
    const { snapshots, dated } = await readWorld(world);
    const levels = foldWorldLevels(snapshots);
    expect(levels.id).toEqual(dated.map((snapshot) => snapshot.id));

    // Counted again, in the test's own spelling
    const expectedLevels = [
      ...new Set(
        dated.flatMap(({ filters }) =>
          (filters.level as number[]).filter((level, row) => level >= 1 && filters.profession[row] >= 1 && filters.profession[row] <= 6),
        ),
      ),
    ].sort((left, right) => left - right);
    expect(levels.level).toEqual(expectedLevels);
    const indexOf = new Map(expectedLevels.map((level, index) => [level, index]));
    const cells = [1, 2, 3, 4, 5, 6].map(() => [0, 1, 2, 3].map(() => expectedLevels.map(() => new Array(dated.length).fill(0))));
    const fresh = [1, 2, 3, 4, 5, 6].map(() => expectedLevels.map(() => new Array<number | null>(dated.length).fill(null)));
    dated.forEach(({ filters, names }, snapshot) => {
      const previous = dated[snapshot - 1]?.names.charId;
      const isComparable = Array.isArray(previous) && Array.isArray(names.charId);
      if (isComparable) fresh.forEach((series) => series.forEach((counts) => (counts[snapshot] = 0)));
      const previousIds = new Set<number>(isComparable ? previous : []);
      const seen = new Set<number>();
      for (let row = 0; row < filters.count; row++) {
        const level = filters.level[row];
        const profession = filters.profession[row];
        if (!(level >= 1 && profession >= 1 && profession <= 6)) continue;
        cells[profession - 1]![classOf(filters.days[row])]![indexOf.get(level)!]![snapshot] += 1;
        if (!isComparable) continue;
        const charId = names.charId[row];
        if (previousIds.has(charId) || seen.has(charId)) continue;
        seen.add(charId);
        fresh[profession - 1]![indexOf.get(level)!]![snapshot]! += 1;
      }
    });
    expect(levels.byProfessionClass).toEqual(cells);
    expect(levels.newCharacters).toEqual(fresh);

    // The guard: summed over levels, the world is the committed trends.json, number for number
    const trend = (await trends).worlds[world];
    const classes = foldLevelClasses(levels);
    expect(classes.id).toEqual(trend.id);
    const sumAt = (series: readonly (readonly number[])[], snapshot: number) => series.reduce((sum, counts) => sum + counts[snapshot]!, 0);
    classes.id.forEach((_, snapshot) => {
      const byClass = classes.byClass.map((levelSeries) => sumAt(levelSeries, snapshot));
      const act = trend.act.map((series: number[]) => series[snapshot]);
      expect(byClass).toEqual([act[0], act[1], act[2], act[3] + act[4]]);
      expect(byClass.reduce((sum, count) => sum + count, 0)).toBe(trend.total[snapshot]);
      expect(classes.byProfession.map((classSeries) => sumAt(classSeries, snapshot))).toEqual(
        trend.byProf.map((series: number[]) => series[snapshot]),
      );
    });
    verifyLevelsAgainstTrend(classes, foldWorldTrend(snapshots, 0));
  });
});

function compose(fields: Partial<FilterFile>): FilterFile {
  return { count: 0, level: [], profession: [], days: [], startedAt: "2026-12-13T08:29:29.885Z", isSuspect: false, overlapRows: null, ...fields };
}

const FIRST = compose({ count: 3, level: [10, 10, 20], profession: [1, 2, 1], days: [0, 8, null], startedAt: "2026-12-01T00:00:00.000Z" });
const SECOND = compose({ count: 5, level: [10, 30, 30, 0, 30], profession: [1, 3, 3, 1, 3], days: [1, 31, 31, 0, 31], startedAt: "2026-12-13T00:00:00.000Z" });

describe("what a world's level file holds", () => {
  test("a row outside the counted rule is in no cell and no level; >30 and never online share a class", () => {
    const levels = foldWorldLevels([{ id: "b", filters: SECOND, charIds: null }, { id: "a", filters: FIRST, charIds: null }]);
    expect(levels.id).toEqual(["a", "b"]);
    expect(levels.level).toEqual([10, 20, 30]);
    // profession 1, class 3 (never online), level 20, in the first snapshot only
    expect(levels.byProfessionClass[0]![3]![1]).toEqual([1, 0]);
    // profession 3, class 3 (>30 days), level 30
    expect(levels.byProfessionClass[2]![3]![2]).toEqual([0, 3]);
    // a zero is a count where nobody stood: level 10, profession 1, class 0 in the second snapshot
    expect(levels.byProfessionClass[0]![0]![0]).toEqual([1, 0]);
  });

  test("new characters: null in the first snapshot and where a side has no charId, 0 where nobody is new", () => {
    const withIds = foldWorldLevels([
      { id: "a", filters: FIRST, charIds: [1, 2, 3] },
      { id: "b", filters: SECOND, charIds: [1, 4, 4, 5, 2] },
    ]);
    // charId 4 is new, twice in the file (a walk before stitching), once counted, at level 30, profession 3
    expect(withIds.newCharacters[2]![2]).toEqual([null, 1]);
    // charId 5 is new but its row has level 0: not counted
    expect(withIds.newCharacters[0]![0]).toEqual([null, 0]);
    // charId 2 was there before, at a different level: not new
    expect(withIds.newCharacters[1]![0]).toEqual([null, 0]);

    const withoutIds = foldWorldLevels([
      { id: "a", filters: FIRST, charIds: null },
      { id: "b", filters: SECOND, charIds: [1, 4, 4, 5, 2] },
    ]);
    expect(withoutIds.newCharacters.flat().flat()).toEqual(new Array(6 * 3 * 2).fill(null));
  });

  test("a level only an uncounted row stood on is no level of the world", () => {
    const levels = foldWorldLevels([
      { id: "a", filters: compose({ count: 3, level: [10, 40, 50], profession: [1, 7, 0], days: [0, 0, 0] }), charIds: null },
    ]);
    expect(levels.level).toEqual([10]);
  });

  test("an undated snapshot is left out, as in the aggregate", () => {
    const levels = foldWorldLevels([
      { id: "a", filters: FIRST, charIds: null },
      { id: "x", filters: compose({ count: 1, level: [99], profession: [1], days: [0], startedAt: null }), charIds: null },
    ]);
    expect(levels.id).toEqual(["a"]);
    expect(levels.level).toEqual([10, 20]);
  });

  test("levels.json's world is its world file summed: over professions, and over levels", () => {
    const classes = foldLevelClasses(foldWorldLevels([{ id: "a", filters: FIRST, charIds: null }, { id: "b", filters: SECOND, charIds: null }]));
    expect(classes.byClass).toEqual([
      [[1, 0], [0, 0], [0, 0]],
      [[0, 1], [0, 0], [0, 0]],
      [[1, 0], [0, 0], [0, 0]],
      [[0, 0], [1, 0], [0, 3]],
    ]);
    expect(classes.byProfession[0]).toEqual([[1, 0], [0, 1], [0, 0], [1, 0]]);
    expect(classes.byProfession[2]).toEqual([[0, 0], [0, 0], [0, 0], [0, 3]]);
  });
});

describe("verifyLevelsAgainstTrend", () => {
  const snapshots = [{ id: "a", filters: FIRST, charIds: null }, { id: "b", filters: SECOND, charIds: null }];
  const classes = foldLevelClasses(foldWorldLevels(snapshots));
  const trend = foldWorldTrend(snapshots, 0);

  test("holds over the trend folded from the same snapshots", () => {
    expect(trend.byProf).toEqual([[2, 1], [1, 0], [0, 3], [0, 0], [0, 0], [0, 0]]);
    expect(trend.total).toEqual([3, 4]);
    expect(() => verifyLevelsAgainstTrend(classes, trend)).not.toThrow();
  });

  test.each([
    ["a snapshot missing", { ...trend, id: ["a"] }],
    ["the snapshots in another order", { ...trend, id: ["b", "a"] }],
    ["a bucket one off", { ...trend, act: [[1, 0], [0, 2], [1, 0], [0, 3], [1, 0]] }],
    ["a total one off", { ...trend, total: [3, 5] }],
    ["a profession one off", { ...trend, byProf: [[2, 2], [1, 0], [0, 3], [0, 0], [0, 0], [0, 0]] }],
  ])("refuses %s", (_, broken) => {
    expect(() => verifyLevelsAgainstTrend(classes, broken)).toThrow(AssertionFailure);
  });
});

describe("the files' text", () => {
  const levels = foldWorldLevels([{ id: "a", filters: FIRST, charIds: null }]);

  test("levels.json: schema, kind, builtAt, then the worlds in the order given", () => {
    const text = encodeLevels("2026-12-13T12:00:00.000Z", new Map([["zorza", { ...foldLevelClasses(levels), bytes: 120 }], ["aether", { ...foldLevelClasses(levels), bytes: 130 }]]));
    expect(text).toStartWith('{"schema":1,"kind":"levels","builtAt":"2026-12-13T12:00:00.000Z","worlds":{"zorza":{"id":["a"],"level":[10,20],"byClass":');
    // Each world carries the price of its own file, last, as trends.json carries `bytes`.
    expect(text).toContain(',"bytes":120},"aether":');
    expect(text).toEndWith(',"bytes":130}}}');
  });

  test("levels.json refuses a price no gzip has", () => {
    for (const bytes of [0, -1, 1.5]) {
      expect(() => encodeLevels("2026-12-13T12:00:00.000Z", new Map([["aether", { ...foldLevelClasses(levels), bytes }]]))).toThrow(AssertionFailure);
    }
  });

  test("a world's file names its world, and new characters stay null, never 0", () => {
    const text = encodeWorldLevels("aether", "2026-12-13T12:00:00.000Z", levels);
    expect(text).toStartWith('{"schema":1,"kind":"world-levels","world":"aether","builtAt":"2026-12-13T12:00:00.000Z","id":["a"],"level":[10,20],"byProfessionClass":');
    expect(JSON.parse(text).newCharacters[0]).toEqual([[null], [null]]);
  });
});
