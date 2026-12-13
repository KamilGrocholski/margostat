import { beforeAll, describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { parseTimestamp } from "@/libs/timestamp.ts";
import { ACTIVITY_THRESHOLDS, THRESHOLD, type ProfessionId, type Threshold } from "@/libs/vocabulary.ts";
import {
  foldChangeRows,
  foldFilteredHistory,
  foldHistorySummary,
  foldLevelsHistory,
  foldTrendHistory,
  isMatch,
  isUnfiltered,
  pickThreshold,
  pickUsableThresholds,
  type Filter,
} from "@/src/core/fold-history.ts";
import { parseTrends, type Trends } from "@/src/core/parse-trends.ts";
import type { LevelRange } from "@/src/core/view-state.ts";
import * as referenceFilters from "@/web/filters.ts";
import * as referenceHistory from "@/web/history.ts";
import type { WorldTrend as ReferenceTrend } from "@/src/shared.ts";
import { readPublishedWorld, type PublishedWorld } from "@/test/core/published-world.ts";

let trends: Trends;
let referenceTrends: Record<string, ReferenceTrend>;
let aether: PublishedWorld;

beforeAll(async () => {
  const text = await Bun.file("public/trends.json").text();
  trends = parseTrends(text)!;
  referenceTrends = JSON.parse(text).worlds;
  aether = await readPublishedWorld("aether");
});

const ALL: ProfessionId[] = [1, 2, 3, 4, 5, 6];
const referenceFilter = (filter: Filter) => ({
  minLevel: filter.range?.from ?? -Infinity,
  maxLevel: filter.range?.to ?? Infinity,
  minHonor: -Infinity,
  maxHonor: Infinity,
  maxDays: filter.days ?? Infinity,
  professions: new Set<number>(filter.professions),
});
const referenceSnapshot = (file: PublishedWorld["filters"][number]) => ({
  count: file.count,
  level: [...file.level],
  profession: [...file.profession],
  honor: file.level.map(() => 0),
  days: [...file.days],
});

describe("the thresholds, against the reference's", () => {
  test("which still say something, and which is drawn, for every dni from none to 40", () => {
    for (const days of [null, ...Array.from({ length: 41 }, (_, index) => index), 100]) {
      const maximum = days ?? Infinity;
      expect<unknown[]>([days, pickUsableThresholds(days)]).toEqual([days, referenceHistory.getUsableThresholds(maximum).map(({ key }) => key)]);
      for (const { key } of ACTIVITY_THRESHOLDS) {
        expect<unknown[]>([days, key, pickThreshold(key, days)]).toEqual([days, key, referenceHistory.getThresholdByKey(key, maximum)?.key ?? null]);
      }
    }
  });
});

describe("the default path is the aggregate", () => {
  test("every world's total, thresholds and professions, as the reference reads trends.json", () => {
    for (const [world, trend] of trends.worlds) {
      const history = foldTrendHistory(trend);
      const reference = referenceTrends[world]!;
      expect(history.total).toEqual(reference.total);
      expect(history.byProfession).toEqual(reference.byProf);
      expect(history.snapshots).toEqual(reference.id.map((_, index) => index));
      for (const [threshold, { key }] of ACTIVITY_THRESHOLDS.entries()) {
        expect([world, key, history.active[threshold]]).toEqual([world, key, referenceHistory.getActiveCounts(reference, key)]);
      }
    }
  });

  test.each<[Filter, boolean]>([
    [{ range: null, days: null, professions: ALL }, true],
    [{ range: { from: 1, to: 2 }, days: null, professions: ALL }, false],
    [{ range: null, days: 30, professions: ALL }, false],
    [{ range: null, days: null, professions: [1, 2, 3, 4, 5] }, false],
  ])("%p is unfiltered: %p", (filter, expected) => {
    expect(isUnfiltered(filter)).toBe(expected);
  });
});

describe("the filtered paths, against the reference's filtered trend over aether", () => {
  const RANGES: (LevelRange | null)[] = [null, { from: 49, to: 88 }, { from: 265, to: 500 }];
  const PROFESSION_SETS: ProfessionId[][] = [ALL, [1], [2, 5]];

  const compare = (label: unknown, history: ReturnType<typeof foldFilteredHistory>, filter: Filter, loaded: Set<string>) => {
    const store = new Map(aether.levels.id.flatMap((id, index) => (loaded.has(id) ? [[id, referenceSnapshot(aether.filters[index]!)]] : [])));
    // Tests keep the cast: the reference's store is typed for its typed arrays, and reads plain ones alike.
    const reference = referenceHistory.buildFilteredTrend(referenceTrends["aether"]!, store as never, referenceFilter(filter)).trend;
    expect([label, history.snapshots.map((index) => aether.levels.id[index])]).toEqual([label, reference.id]);
    expect([label, history.total]).toEqual([label, reference.total]);
    expect([label, filter.professions.map((id) => history.byProfession[id - 1])]).toEqual([label, filter.professions.map((id) => reference.byProf[id - 1])]);
    for (const [threshold, { key }] of ACTIVITY_THRESHOLDS.entries()) {
      const expected = pickUsableThresholds(filter.days).includes(key)
        ? referenceHistory.getActiveCounts(reference, key, filter.days ?? Infinity)
        : reference.total;
      expect([label, key, history.active[threshold]]).toEqual([label, key, expected]);
    }
  };

  test("a preset, out of the world file", () => {
    const loaded = new Set(aether.levels.id);
    for (const range of RANGES) {
      for (const professions of PROFESSION_SETS) {
        for (const days of [0, 7, 30, null]) {
          const filter = { range, days, professions };
          compare([range, professions, days], foldLevelsHistory(aether.levels, filter), filter, loaded);
        }
      }
    }
  });

  test("a dni between the presets, out of the filter files, a snapshot not read leaving a hole", () => {
    const files = aether.filters.map((file, index) => (index % 3 === 1 ? null : file));
    const loaded = new Set(aether.levels.id.filter((_, index) => index % 3 !== 1));
    for (const range of RANGES) {
      for (const professions of PROFESSION_SETS) {
        for (const days of [1, 14, 31, 9999]) {
          const filter = { range, days, professions };
          compare([range, professions, days], foldFilteredHistory(files, filter), filter, loaded);
        }
      }
    }
  });

  test("the two spellings agree wherever both can answer (AGENTS.md C14)", () => {
    for (const range of RANGES) {
      for (const professions of PROFESSION_SETS) {
        for (const days of [0, 7, 30, null]) {
          const filter = { range, days, professions };
          expect([filter, foldFilteredHistory(aether.filters, filter)]).toEqual([filter, foldLevelsHistory(aether.levels, filter)]);
        }
      }
    }
  });

  test("a dni between the presets is not the world file's to answer", () => {
    expect(() => foldLevelsHistory(aether.levels, { range: null, days: 14, professions: ALL })).toThrow(AssertionFailure);
  });

  test("isMatch is the reference's, row by row, in aether's newest snapshot", () => {
    const file = aether.filters[aether.filters.length - 1]!;
    const snapshot = referenceSnapshot(file);
    for (const range of [...RANGES, { from: 1, to: 1 }]) {
      for (const professions of PROFESSION_SETS) {
        for (const days of [null, 0, 1, 7, 14, 30, 9999]) {
          const filter = { range, days, professions };
          const ours = Array.from({ length: file.count }, (_, index) => isMatch(file, index, filter));
          const theirs = Array.from({ length: file.count }, (_, index) => referenceFilters.isMatch(snapshot, index, referenceFilter(filter)));
          expect([filter, ours]).toEqual([filter, theirs]);
        }
      }
    }
  });

  test("never online is out under every limit of days, and in where there is none (AGENTS.md U9)", () => {
    const file = { count: 2, level: [10, 10], profession: [1, 1], days: [null, 0], startedAt: null, isSuspect: false, overlapRows: null };
    expect([0, 1].map((index) => isMatch(file, index, { range: null, days: 0, professions: ALL }))).toEqual([false, true]);
    expect([0, 1].map((index) => isMatch(file, index, { range: null, days: null, professions: ALL }))).toEqual([true, true]);
  });

  test("a row with no level, or no profession of the six, is never counted, as trends.json counts", () => {
    const file = { count: 4, level: [0, 10, 10, 1], profession: [1, 0, 7, 1], days: [0, 0, 0, 0], startedAt: null, isSuspect: false, overlapRows: null };
    expect([0, 1, 2, 3].map((index) => isMatch(file, index, { range: null, days: null, professions: ALL }))).toEqual([false, false, false, true]);
    expect(foldFilteredHistory([file], { range: null, days: 14, professions: ALL }).total).toEqual([1]);
  });
});

describe("the change table and the summary, against the reference's, for every world", () => {
  test("row by row, the oldest with no change", () => {
    for (const [world, trend] of trends.worlds) {
      const startedAt = trend.startedAt.map((time) => parseTimestamp(time)!);
      const rows = foldChangeRows(trend.total, startedAt);
      const reference = referenceHistory.getChangeRows(referenceTrends[world]!);
      expect([world, rows]).toEqual([world, reference.map(({ total, delta, days, perDay }) => ({ total, change: delta, days, perDay }))]);
    }
  });

  test("first to last, where the reference wrote 0% from a first point of nobody and this answers null", () => {
    for (const [world, trend] of trends.worlds) {
      const startedAt = trend.startedAt.map((time) => parseTimestamp(time)!);
      const summary = foldHistorySummary(trend.total, startedAt)!;
      const reference = referenceHistory.summarize(referenceTrends[world]!)!;
      expect<unknown[]>([world, summary]).toEqual([world, { points: reference.snapshots, total: reference.total, change: reference.delta, percent: reference.percent, days: reference.days }]);
    }
    expect(foldHistorySummary([0, 5], [0, 86_400_000])).toEqual({ points: 2, total: 5, change: 5, percent: null, days: 1 });
    expect(foldHistorySummary([], [])).toBeNull();
    expect(foldHistorySummary([7], [0])).toEqual({ points: 1, total: 7, change: 0, percent: 0, days: 0 });
  });

  test("points out of order are a bug of ours", () => {
    expect(() => foldChangeRows([1, 2], [86_400_000, 0])).toThrow(AssertionFailure);
    expect(() => foldChangeRows([1, 2], [0])).toThrow(AssertionFailure);
  });
});

test("the thresholds' words are the address's", () => {
  expect<readonly Threshold[]>(pickUsableThresholds(null)).toEqual([THRESHOLD.lastDay, THRESHOLD.lastWeek, THRESHOLD.lastMonth]);
});
