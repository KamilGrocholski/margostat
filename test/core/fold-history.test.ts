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
import { readPublishedWorld, type PublishedWorld } from "@/test/core/published-world.ts";
import { composeRowsDigest } from "@/test/core/rows-digest.ts";
import activity from "@/test/transcripts/activity.json";
import transcript from "@/test/transcripts/history.json";

// What web/history.ts and web/filters.ts answered over trends.json and aether's snapshots,
// transcribed on 2026-12-14 before the reference tree was deleted (W8), by snapshot id so that
// later snapshots leave it standing.
type WorldTranscript = (typeof transcript.worlds)[keyof typeof transcript.worlds];
const transcribedWorlds: Record<string, WorldTranscript> = transcript.worlds;

let trends: Trends;
let aether: PublishedWorld;

beforeAll(async () => {
  trends = parseTrends(await Bun.file("public/trends.json").text())!;
  aether = await readPublishedWorld("aether");
});

const ALL: ProfessionId[] = [1, 2, 3, 4, 5, 6];
const isSameFilter = (entry: { range: unknown; professions: unknown; days: unknown }, filter: Filter) =>
  JSON.stringify([entry.range, entry.professions, entry.days]) === JSON.stringify([filter.range, filter.professions, filter.days]);

describe("the thresholds, as the reference's were", () => {
  test("which still say something, and which is drawn, for every dni from none to 40", () => {
    for (const [days, usable, drawn] of activity.usable) {
      expect<unknown[]>([days, pickUsableThresholds(days as number | null)]).toEqual([days, usable]);
      for (const [index, { key }] of ACTIVITY_THRESHOLDS.entries()) {
        expect<unknown[]>([days, key, pickThreshold(key, days as number | null)]).toEqual([days, key, (drawn as (string | null)[])[index]]);
      }
    }
  });
});

describe("the default path is the aggregate", () => {
  test("every world's total, thresholds and professions, as the reference read trends.json", async () => {
    const committed = (await Bun.file("public/trends.json").json()).worlds;
    for (const [world, trend] of trends.worlds) {
      const history = foldTrendHistory(trend);
      expect(history.total).toEqual(committed[world].total);
      expect(history.byProfession).toEqual(committed[world].byProf);
      expect(history.snapshots).toEqual(trend.id.map((_, index) => index));
      const expected = transcribedWorlds[world]!;
      for (const [threshold, { key }] of ACTIVITY_THRESHOLDS.entries()) {
        const active = expected.activeByThreshold[key as keyof WorldTranscript["activeByThreshold"]];
        expect([world, key, history.active[threshold]!.slice(0, expected.id.length)]).toEqual([world, key, active]);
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

describe("the filtered paths, as the reference's filtered trend over aether was", () => {
  const RANGES: (LevelRange | null)[] = [null, { from: 49, to: 88 }, { from: 265, to: 500 }];
  const PROFESSION_SETS: ProfessionId[][] = [ALL, [1], [2, 5]];

  const compare = (label: unknown, history: ReturnType<typeof foldFilteredHistory>, filter: Filter, path: string) => {
    const reference = transcript.aether.filtered.find((entry) => entry.path === path && isSameFilter(entry, filter))!;
    // Only the snapshots the transcript knows: a later one is not the reference's to answer.
    const known = history.snapshots.flatMap((index, point) => (aether.levels.id[index]! <= reference.id.at(-1)! ? [point] : []));
    expect([label, known.map((point) => aether.levels.id[history.snapshots[point]!])]).toEqual([label, reference.id]);
    expect([label, known.map((point) => history.total[point])]).toEqual([label, reference.total]);
    expect([label, filter.professions.map((id) => known.map((point) => history.byProfession[id - 1]![point]))]).toEqual([label, reference.byProfession]);
    for (const [threshold, { key }] of ACTIVITY_THRESHOLDS.entries()) {
      const expected = reference.activeByThreshold[key as keyof typeof reference.activeByThreshold];
      expect([label, key, known.map((point) => history.active[threshold]![point])]).toEqual([label, key, expected]);
    }
  };

  test("a preset, out of the world file", () => {
    for (const range of RANGES) {
      for (const professions of PROFESSION_SETS) {
        for (const days of [0, 7, 30, null]) {
          const filter = { range, days, professions };
          compare([range, professions, days], foldLevelsHistory(aether.levels, filter), filter, "preset");
        }
      }
    }
  });

  test("a dni between the presets, out of the filter files, a snapshot not read leaving a hole", () => {
    const files = aether.filters.map((file, index) => (index % 3 === 1 ? null : file));
    for (const range of RANGES) {
      for (const professions of PROFESSION_SETS) {
        for (const days of [1, 14, 31, 9999]) {
          const filter = { range, days, professions };
          compare([range, professions, days], foldFilteredHistory(files, filter), filter, "files");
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

  test("isMatch is the reference's, row by row, in the newest snapshot of aether it read", () => {
    const file = aether.filters[aether.levels.id.indexOf(transcript.aether.newestId)]!;
    for (const range of [...RANGES, { from: 1, to: 1 }]) {
      for (const professions of PROFESSION_SETS) {
        for (const days of [null, 0, 1, 7, 14, 30, 9999]) {
          const filter = { range, days, professions };
          const ours = Array.from({ length: file.count }, (_, index) => isMatch(file, index, filter));
          const theirs = transcript.aether.matches.find((entry) => isSameFilter(entry, filter))!.rows;
          expect([filter, composeRowsDigest(ours)]).toEqual([filter, theirs]);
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

describe("the change table and the summary, as the reference's were, for every world", () => {
  test("row by row, the oldest with no change", () => {
    for (const [world, trend] of trends.worlds) {
      const known = transcribedWorlds[world]!.id.length;
      const startedAt = trend.startedAt.slice(0, known).map((time) => parseTimestamp(time)!);
      const rows = foldChangeRows(trend.total.slice(0, known), startedAt);
      expect([world, rows]).toEqual([world, transcribedWorlds[world]!.changes]);
    }
  });

  test("first to last, where the reference wrote 0% from a first point of nobody and this answers null", () => {
    for (const [world, trend] of trends.worlds) {
      const known = transcribedWorlds[world]!.id.length;
      const startedAt = trend.startedAt.slice(0, known).map((time) => parseTimestamp(time)!);
      const summary = foldHistorySummary(trend.total.slice(0, known), startedAt)!;
      expect<unknown[]>([world, summary]).toEqual([world, transcribedWorlds[world]!.summary]);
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
