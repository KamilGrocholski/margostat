import { readdirSync } from "node:fs";
import { beforeAll, describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/lib/assert.ts";
import { PROFESSIONS, THRESHOLD } from "@/shared/vocabulary.ts";
import { foldHistoryBoard, HISTORY_BOARD, HISTORY_GAP, HISTORY_PATH, pickHistoryPath, type HistoryBoard } from "@/web/fold-history-board.ts";
import { foldFilteredHistory, foldLevelsHistory, foldTrendHistory } from "@/web/fold-history.ts";
import { parseTrends, type Trends } from "@/shared/parse-trends.ts";
import { VIEW_STATE_DEFAULT, type ViewState } from "@/web/view-state.ts";
import { readPublishedWorld, type PublishedWorld } from "@/test/web/published-world.ts";

const view = (patch: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, tab: "swiat", world: "aether", section: "historia", ...patch });
const drawn = (board: HistoryBoard) => {
  if (board.kind !== HISTORY_BOARD.drawn) throw new Error(`a gap: ${board.gap}`);
  return board.reading;
};

let trends: Trends;
let aether: PublishedWorld;

beforeAll(async () => {
  trends = parseTrends(await Bun.file("public/trends.json").text())!;
  aether = await readPublishedWorld("aether");
});

describe("the path the bar's filter takes", () => {
  test("everyone unfiltered is the aggregate, a preset the world file, a dni between the presets the filter files", () => {
    expect(pickHistoryPath(view({ days: null }))).toBe(HISTORY_PATH.aggregate);
    expect(pickHistoryPath(view({ days: null, range: { from: 1, to: 50 } }))).toBe(HISTORY_PATH.worldFile);
    expect(pickHistoryPath(view({ days: null, professions: [1] }))).toBe(HISTORY_PATH.worldFile);
    expect([0, 7, 30].map((days) => pickHistoryPath(view({ days })))).toEqual([HISTORY_PATH.worldFile, HISTORY_PATH.worldFile, HISTORY_PATH.worldFile]);
    expect([1, 2, 14, 31].map((days) => pickHistoryPath(view({ days })))).toEqual([HISTORY_PATH.filterFiles, HISTORY_PATH.filterFiles, HISTORY_PATH.filterFiles, HISTORY_PATH.filterFiles]);
  });

  test("a source of another path is a bug of ours", () => {
    expect(() => foldHistoryBoard(trends.worlds.get("aether")!, { path: HISTORY_PATH.aggregate }, view())).toThrow(AssertionFailure);
  });
});

describe("the default path", () => {
  test("is trends.json as it stands, every snapshot a point, the axis its snapshots", () => {
    const trend = trends.worlds.get("aether")!;
    const reading = drawn(foldHistoryBoard(trend, { path: HISTORY_PATH.aggregate }, view({ days: null })));
    expect(reading.points.map(({ total }) => total)).toEqual([...trend.total]);
    expect(reading.active!.counts.map(({ count }) => count)).toEqual([...foldTrendHistory(trend).active[1]!]);
    expect(reading.active!.counts.map(({ startedAt }) => startedAt)).toEqual(reading.points.map(({ startedAt }) => startedAt));
    expect(reading.professionLines.map(({ id, counts }) => [id, counts.map(({ count }) => count)])).toEqual(
      PROFESSIONS.map(({ id }, index) => [id, [...foldTrendHistory(trend).byProfession[index]!]]),
    );
    expect(reading.axis).toEqual(trend.startedAt.map((text) => Date.parse(text)));
    expect([reading.axisMinimum, reading.axisMaximum]).toEqual([Date.parse(trend.startedAt[0]!), Date.parse(trend.startedAt.at(-1)!)]);
    expect(reading.points.map(({ isSuspect }) => isSuspect)).toEqual(trend.suspect.map((flag) => flag === 1));
    expect(reading.active!.threshold).toBe(THRESHOLD.lastWeek);
    expect(reading.points[0]!.change.change).toBeNull();
    expect(reading.summary!.figures.total).toBe(trend.total.at(-1)!);
    expect(reading.summary!.firstStartedAt).toBe(reading.points[0]!.startedAt);
    expect([reading.waitingCount, reading.priceBytes, reading.failedCount]).toEqual([0, 0, 0]);
  });

  test("a world trends.json does not hold is said, not drawn", () => {
    expect(foldHistoryBoard(null, { path: HISTORY_PATH.aggregate }, view({ days: null }))).toEqual({ kind: HISTORY_BOARD.gap, gap: HISTORY_GAP.notInTrends });
  });
});

describe("the world file", () => {
  test("a preset, each point on the aggregate's snapshot of its id", () => {
    const trend = trends.worlds.get("aether")!;
    const reading = drawn(foldHistoryBoard(trend, { path: HISTORY_PATH.worldFile, levels: aether.levels }, view({ range: { from: 22, to: 61 } })));
    const expected = foldLevelsHistory(aether.levels, view({ range: { from: 22, to: 61 } }));
    expect(reading.points.map(({ total }) => total)).toEqual([...expected.total]);
    expect(reading.points.map(({ snapshot }) => trend.id[snapshot])).toEqual([...aether.levels.id]);
  });

  test("a snapshot the aggregate does not name: the two files out of step", () => {
    const levels = { ...aether.levels, id: [...aether.levels.id.slice(0, -1), "2099-01-01T00-00-00"] };
    expect(foldHistoryBoard(trends.worlds.get("aether")!, { path: HISTORY_PATH.worldFile, levels }, view())).toEqual({
      kind: HISTORY_BOARD.gap,
      gap: HISTORY_GAP.filesOutOfStep,
    });
  });

  test("a threshold as wide as the filter or wider is never drawn, and the widest left stands in (U11)", () => {
    const trend = trends.worlds.get("aether")!;
    const reading = drawn(foldHistoryBoard(trend, { path: HISTORY_PATH.worldFile, levels: aether.levels }, view({ days: 7, threshold: THRESHOLD.lastMonth })));
    expect(reading.usableThresholds).toEqual([THRESHOLD.lastDay]);
    expect(reading.active!.threshold).toBe(THRESHOLD.lastDay);
    const none = drawn(foldHistoryBoard(trend, { path: HISTORY_PATH.worldFile, levels: aether.levels }, view({ days: 0 })));
    expect(none.active).toBeNull();
  });
});

describe("the filter files", () => {
  test("a file not read is a hole, not a point; those on their way are priced, those failed counted", () => {
    const trend = trends.worlds.get("aether")!;
    const files = aether.filters.map((file, index) => (index % 3 === 1 ? null : file));
    const holes = files.filter((file) => file === null).length;
    const reading = drawn(foldHistoryBoard(trend, { path: HISTORY_PATH.filterFiles, files, waitingCount: 2 }, view({ days: 14 })));
    expect(reading.points).toHaveLength(files.length - holes);
    expect(reading.points.map(({ snapshot }) => snapshot)).toEqual(files.flatMap((file, index) => (file === null ? [] : [index])));
    expect([reading.waitingCount, reading.failedCount, reading.priceBytes]).toEqual([2, holes - 2, 2 * trend.bytes]);
    // A change runs over the real time to the point before it, across a hole.
    expect(reading.points[1]!.change.days).toBeCloseTo((reading.points[1]!.startedAt - reading.points[0]!.startedAt) / 86_400_000, 9);
    expect(reading.axis).toHaveLength(trend.id.length);
  });

  test("none read is no summary, and more on their way than unread is a bug of ours", () => {
    const trend = trends.worlds.get("aether")!;
    const files = aether.filters.map(() => null);
    expect(drawn(foldHistoryBoard(trend, { path: HISTORY_PATH.filterFiles, files, waitingCount: files.length }, view({ days: 14 }))).summary).toBeNull();
    expect(() => foldHistoryBoard(trend, { path: HISTORY_PATH.filterFiles, files: aether.filters, waitingCount: 1 }, view({ days: 14 }))).toThrow(AssertionFailure);
  });
});

// Design §11's condition for replacing main: the world file and the filter files answer the same
// history wherever both can, over every snapshot of every world (AGENTS.md C14).
describe("the two spellings of a filtered history agree over every snapshot of every world", () => {
  const worlds = readdirSync("public/worlds").sort();
  const filters = [
    { range: null, days: 30, professions: [1, 2, 3, 4, 5, 6] as const },
    { range: { from: 22, to: 61 }, days: 7, professions: [2, 5] as const },
    { range: { from: 100, to: 500 }, days: 0, professions: [1, 3, 4, 6] as const },
    { range: { from: 1, to: 50 }, days: null, professions: [4] as const },
  ];
  for (const world of worlds) {
    test(world, async () => {
      const published = await readPublishedWorld(world);
      for (const filter of filters) {
        const shaped = { ...filter, professions: [...filter.professions] };
        expect(foldFilteredHistory(published.filters, shaped)).toEqual(foldLevelsHistory(published.levels, shaped));
      }
    });
  }
});
