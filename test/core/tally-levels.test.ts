import { beforeAll, describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import type { ProfessionId } from "@/libs/vocabulary.ts";
import { foldProfessionShares } from "@/src/core/fold-comparison.ts";
import { foldLevelClasses } from "@/src/core/fold-levels.ts";
import { pickClassCount, tallyLevelClasses, tallyLevelRows, tallyWorldLevels } from "@/src/core/tally-levels.ts";
import type { LevelRange } from "@/src/core/view-state.ts";
import { summarizeFiltered } from "@/web/filters.ts";
import { readPublishedWorld, type PublishedWorld } from "@/test/core/published-world.ts";

let aether: PublishedWorld;

beforeAll(async () => {
  aether = await readPublishedWorld("aether");
});

describe("a preset of Ostatnio online is a number of classes", () => {
  test.each([
    [0, 1],
    [7, 2],
    [30, 3],
    [null, 4],
    [1, null],
    [6, null],
    [8, null],
    [14, null],
    [29, null],
    [31, null],
    [9999, null],
  ])("dni %p counts %p", (days, classCount) => {
    expect(pickClassCount(days)).toBe(classCount);
  });
});

describe("the tallies give what the reference's filter counts, over every snapshot of aether", () => {
  const RANGES: (LevelRange | null)[] = [null, { from: 49, to: 88 }, { from: 1, to: 1 }, { from: 265, to: 500 }, { from: 300, to: 300 }];
  const PROFESSION_SETS: ProfessionId[][] = [[1, 2, 3, 4, 5, 6], [1], [2, 5]];
  const DAYS = [0, 7, 30, null];

  test("count and professions, for each range, profession set and preset", () => {
    let compared = 0;
    for (const range of RANGES) {
      for (const professions of PROFESSION_SETS) {
        for (const days of DAYS) {
          const classCount = pickClassCount(days)!;
          const tally = tallyWorldLevels(aether.levels, range, classCount, professions);
          const everyProfession = tallyWorldLevels(aether.levels, range, classCount, [1, 2, 3, 4, 5, 6]);
          for (const [snapshot, file] of aether.filters.entries()) {
            const filters = {
              minLevel: range?.from ?? -Infinity,
              maxLevel: range?.to ?? Infinity,
              minHonor: -Infinity,
              maxHonor: Infinity,
              maxDays: days ?? Infinity,
              professions: new Set<number>(professions),
            };
            const summary = summarizeFiltered({ ...file, level: [...file.level], profession: [...file.profession], days: [...file.days], honor: file.level.map(() => 0) }, filters);
            const label = [range, professions, days, snapshot];
            expect([label, tally.counts[snapshot]]).toEqual([label, summary.total]);
            expect([label, professions.map((id) => tally.professionCounts[id - 1]![snapshot])]).toEqual([label, professions.map((id) => summary.byProf[id - 1])]);
            expect([label, tally.professionCounts.map((series) => series[snapshot])]).toEqual([label, everyProfession.professionCounts.map((series) => series[snapshot])]);
            compared += 1;
          }
        }
      }
    }
    expect(compared).toBe(RANGES.length * PROFESSION_SETS.length * DAYS.length * aether.filters.length);
  });

  test("levels.json gives the world file's count in any range, and its professions over every level only", () => {
    const classes = foldLevelClasses(aether.levels);
    for (const range of RANGES) {
      for (const days of DAYS) {
        const classCount = pickClassCount(days)!;
        const fromClasses = tallyLevelClasses(classes, range, classCount);
        const fromWorld = tallyWorldLevels(aether.levels, range, classCount, [1, 2, 3, 4, 5, 6]);
        expect(fromClasses.counts).toEqual(fromWorld.counts);
        expect(fromClasses.professionCounts).toEqual(range === null ? fromWorld.professionCounts : null);
      }
    }
  });

  test("the mockups' figures: aether on 2026-12-13, seen within 30 days, every level, and its Wojownik", () => {
    const index = aether.levels.id.findIndex((id) => id.startsWith("2026-12-13"));
    const { counts, professionCounts } = tallyLevelClasses(foldLevelClasses(aether.levels), null, pickClassCount(30)!);
    expect([counts[index], counts[index]! - counts[index - 1]!]).toEqual([8291, -308]);
    expect(professionCounts![0]![index]).toBe(2209);
    const shares = foldProfessionShares(professionCounts!.map((series) => series[index]!), professionCounts!.map((series) => series[index - 1]!));
    expect(shares[0]!.count - shares[0]!.baseCount!).toBe(-14);
    expect(shares[0]!.sharePoints).toBeCloseTo(0.79, 2);
  });
});

describe("new characters in a range are summed out of the world file, and unknown stays unknown", () => {
  test("against the names files of each pair, at levels 49–88", () => {
    const range = { from: 49, to: 88 };
    const { newCharacters } = tallyWorldLevels(aether.levels, range, 4, [1, 2, 3, 4, 5, 6]);
    let stated = 0;
    for (const [snapshot, charIds] of aether.charIds.entries()) {
      const before = snapshot > 0 ? aether.charIds[snapshot - 1]! : null;
      if (charIds === null || before === null) {
        expect(newCharacters.map((series) => series[snapshot])).toEqual([null, null, null, null, null, null]);
        continue;
      }
      const known = new Set(before);
      const seen = new Set<number>();
      const expected = [0, 0, 0, 0, 0, 0];
      const file = aether.filters[snapshot]!;
      for (const [row, charId] of charIds.entries()) {
        const level = file.level[row]!;
        const profession = file.profession[row]!;
        if (known.has(charId) || seen.has(charId)) continue;
        seen.add(charId);
        if (level >= range.from && level <= range.to && profession >= 1 && profession <= 6) expected[profession - 1]! += 1;
      }
      expect([snapshot, newCharacters.map((series) => series[snapshot])]).toEqual([snapshot, expected]);
      stated += 1;
    }
    expect(stated).toBeGreaterThan(0);
  });
});

describe("Poziomy's rows", () => {
  test("each level of the range the file holds, its professions summing to the range's count", () => {
    const last = aether.levels.id.length - 1;
    const rows = tallyLevelRows(aether.levels, { from: 49, to: 88 }, 3, last);
    expect(rows.map(({ level }) => level)).toEqual(aether.levels.level.filter((level) => level >= 49 && level <= 88));
    const total = rows.reduce((sum, { counts }) => sum + counts.reduce((left, right) => left + right, 0), 0);
    expect(total).toBe(tallyWorldLevels(aether.levels, { from: 49, to: 88 }, 3, [1, 2, 3, 4, 5, 6]).counts[last]!);
  });

  test("a snapshot or a class count out of bounds is a bug of ours", () => {
    expect(() => tallyLevelRows(aether.levels, null, 3, aether.levels.id.length)).toThrow(AssertionFailure);
    expect(() => tallyLevelRows(aether.levels, null, 0, 0)).toThrow(AssertionFailure);
    expect(() => tallyLevelRows(aether.levels, null, 5, 0)).toThrow(AssertionFailure);
    expect(() => tallyWorldLevels(aether.levels, null, 3, [])).toThrow(AssertionFailure);
  });
});
