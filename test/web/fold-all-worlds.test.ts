import { beforeAll, describe, expect, test } from "bun:test";
import { parseTimestamp } from "@/lib/timestamp.ts";
import { ALL_WORLDS_BOARD, foldAllWorlds, foldAllWorldsBoard, foldIndexChart, MISSING_REASON, SMALL_COUNT, type AllWorldsBoard, type WorldSeries, foldIndexRounds, ROUND_SPAN_MILLISECONDS } from "@/web/fold-all-worlds.ts";
import { LEVEL_BAR_GAP } from "@/web/fold-level-bar.ts";
import { foldLevelClasses, type PublishedLevelClasses, type WorldLevels } from "@/shared/fold-levels.ts";
import { parseManifest, type Manifest } from "@/shared/parse-manifest.ts";
import { parseTrends, type Trends } from "@/shared/parse-trends.ts";
import { tallyWorldLevels } from "@/web/tally-levels.ts";
import { BASE_KIND, VIEW_STATE_DEFAULT, type ViewState } from "@/web/view-state.ts";
import { readPublishedWorld } from "@/test/web/published-world.ts";

const DAY = 24 * 60 * 60 * 1000;
const time = (day: string, hour = 8) => parseTimestamp(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`)!;
const series = (world: string, days: string[], counts: number[], professionCounts: number[][] | null = null): WorldSeries => ({
  world,
  startedAt: days.map((day) => time(day)),
  counts: { counts, professionCounts },
});

let trends: Trends;

beforeAll(async () => {
  trends = parseTrends(await Bun.file("public/trends.json").text())!;
});

describe("every world, from the published trends", () => {
  test("the mockups' figures: 2026-12-13, seen within 30 days, every level, against the previous snapshot", () => {
    // Seen within 30 days is the first three buckets; summed over every level, levels.json is trends.json (design §4.2).
    const worlds = [...trends.worlds].map(([world, trend]) => ({
      world,
      startedAt: trend.startedAt.map((startedAt) => parseTimestamp(startedAt)!),
      counts: { counts: trend.id.map((_, snapshot) => [0, 1, 2].reduce((sum, bucket) => sum + trend.act[bucket]![snapshot]!, 0)), professionCounts: null },
    }));
    const reading = foldAllWorlds(worlds, "2026-12-13", { kind: BASE_KIND.previous });
    expect(reading.commonDay).toBe("2026-12-13");
    expect(reading.total).toEqual({ count: 180_009, worldCount: 21, comparedCount: 180_009, baseCount: 180_009 + 3206, comparedWorldCount: 21 });
    expect(reading.missing).toEqual([]);
    expect(reading.professions).toBeNull();
    const aether = reading.rows.find(({ world }) => world === "aether")!;
    expect([aether.count, aether.change, aether.atDay, aether.baseDay]).toEqual([8291, -308, "2026-12-13", "2026-12-02"]);
    const weeks = reading.rows.map(({ percentPerWeek }) => percentPerWeek!);
    expect(weeks).toEqual([...weeks].sort((left, right) => right - left));
  });
});

describe("the summed change takes only the worlds compared with the common day", () => {
  const split = (counts: number[]) => [counts, ...Array.from({ length: 5 }, () => counts.map(() => 0))];
  const old = [
    series("aether", ["2026-04-17", "2026-08-04", "2026-12-13"], [100, 105, 110], split([100, 105, 110])),
    series("brutal", ["2026-04-17", "2026-08-04", "2026-12-13"], [200, 195, 190], split([200, 195, 190])),
  ];

  test("a world tracked since later is counted, and its change is in no sum", () => {
    const worlds = [...old, series("luvia", ["2026-08-04", "2026-12-13"], [300, 700], split([300, 700]))];
    const reading = foldAllWorlds(worlds, "2026-12-13", { kind: BASE_KIND.first });
    expect([reading.commonDay, reading.commonBaseDay]).toEqual(["2026-12-13", "2026-04-17"]);
    expect(reading.total).toEqual({ count: 1000, worldCount: 3, comparedCount: 300, baseCount: 300, comparedWorldCount: 2 });
    expect([reading.professions![0]!.count, reading.professions![0]!.baseCount]).toEqual([300, 300]);
    expect(reading.rows.filter(({ isOtherPeriod }) => isOtherPeriod).map(({ world }) => world)).toEqual(["luvia"]);
    expect(foldIndexChart(worlds, reading.rows)!.gainer).toBe("aether");
  });

  test("the same world compared with the same day as the rest is in every sum", () => {
    const worlds = [...old, series("luvia", ["2026-08-04", "2026-12-13"], [300, 700], split([300, 700]))];
    const reading = foldAllWorlds(worlds, "2026-12-13", { kind: BASE_KIND.previous });
    expect(reading.total).toEqual({ count: 1000, worldCount: 3, comparedCount: 1000, baseCount: 600, comparedWorldCount: 3 });
    expect(reading.rows.some(({ isOtherPeriod }) => isOtherPeriod)).toBe(false);
    expect(foldIndexChart(worlds, reading.rows)!.gainer).toBe("luvia");
  });

  test("the published worlds on 2026-12-25 against their first snapshots: luvia, tracked since 2026-08-04, does not turn the fall into a rise", () => {
    const worlds = [...trends.worlds].map(([world, trend]) => ({
      world,
      startedAt: trend.startedAt.map((startedAt) => parseTimestamp(startedAt)!),
      counts: { counts: trend.total, professionCounts: null },
    }));
    const { total, rows } = foldAllWorlds(worlds, "2026-12-25", { kind: BASE_KIND.first });
    expect([total.count, total.worldCount, total.comparedWorldCount]).toEqual([624_392, 21, 20]);
    expect(total.comparedCount - total.baseCount).toBe(-7000);
    expect(rows.filter(({ isOtherPeriod }) => isOtherPeriod).map(({ world, baseDay }) => [world, baseDay])).toEqual([["luvia", "2026-08-04"]]);
  });
});

describe("the sums take only the worlds on the common day", () => {
  const worlds = [
    series("aether", ["2026-12-02", "2026-12-13"], [100, 110], [[60, 66], [40, 44], [0, 0], [0, 0], [0, 0], [0, 0]]),
    series("brutal", ["2026-12-02", "2026-12-13"], [200, 190], [[100, 100], [100, 90], [0, 0], [0, 0], [0, 0], [0, 0]]),
    series("cyber", ["2026-11-20", "2026-12-02"], [300, 330], [[300, 330], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]),
    series("dream", ["2026-12-13"], [400]),
    series("eden", ["2026-12-14"], [500]),
  ];
  const reading = foldAllWorlds(worlds, "2026-12-13", { kind: BASE_KIND.previous });

  test("a world on another day is in the table, marked, and in no sum", () => {
    expect(reading.commonDay).toBe("2026-12-13");
    expect(reading.total).toEqual({ count: 300, worldCount: 2, comparedCount: 300, baseCount: 300, comparedWorldCount: 2 });
    // aether +10% in 11 days, cyber +10% in 12, brutal −5% in 11.
    expect(reading.rows.map(({ world, isOtherPeriod }) => [world, isOtherPeriod])).toEqual([
      ["aether", false],
      ["cyber", true],
      ["brutal", false],
    ]);
    expect(reading.professions!.map(({ count, baseCount }) => [count, baseCount])).toEqual([[166, 160], [134, 140], [0, 0], [0, 0], [0, 0], [0, 0]]);
  });

  test("the chart names the world that gained the most players and the one that lost the most, and a world over another period is no peer", () => {
    // cyber gained the most, +30, but over 2026-11-20 → 2026-12-02; aether +10 and brutal −10 stand on the common day.
    const chart = foldIndexChart(worlds, reading.rows)!;
    expect([chart.gainer, chart.loser]).toEqual(["aether", "brutal"]);
    expect([chart.riser, chart.faller]).toEqual(["aether", "brutal"]);
  });

  test("a world with no snapshot yet, and one with nothing to compare with, are named apart", () => {
    expect(reading.missing).toEqual([
      { world: "dream", reason: MISSING_REASON.noBase },
      { world: "eden", reason: MISSING_REASON.notTracked },
    ]);
  });

  test("one world on the common day that cannot split by profession leaves the professions unknown", () => {
    const unsplit = foldAllWorlds([...worlds.slice(0, 2), series("fable", ["2026-12-02", "2026-12-13"], [1, 1])], "2026-12-13", { kind: BASE_KIND.previous });
    expect(unsplit.professions).toBeNull();
    const elsewhere = foldAllWorlds([...worlds.slice(0, 2), series("fable", ["2026-11-02", "2026-11-13"], [1, 1])], "2026-12-13", { kind: BASE_KIND.previous });
    expect(elsewhere.professions).not.toBeNull();
  });
});

describe("the ranking and its marks", () => {
  test("by change per week over the real time, a world with no percentage last, then by count, then by name", () => {
    const worlds = [
      { world: "slow", startedAt: [0, 14 * DAY], counts: { counts: [100, 110], professionCounts: null } },
      { world: "fast", startedAt: [0, 7 * DAY], counts: { counts: [100, 110], professionCounts: null } },
      { world: "empty", startedAt: [0, 7 * DAY], counts: { counts: [0, 500], professionCounts: null } },
      { world: "flat-big", startedAt: [0, 7 * DAY], counts: { counts: [90, 90], professionCounts: null } },
      { world: "flat-b", startedAt: [0, 7 * DAY], counts: { counts: [10, 10], professionCounts: null } },
      { world: "flat-a", startedAt: [0, 7 * DAY], counts: { counts: [10, 10], professionCounts: null } },
    ];
    const reading = foldAllWorlds(worlds, "2026-12-31", { kind: BASE_KIND.previous });
    expect(reading.rows.map(({ world }) => world)).toEqual(["fast", "slow", "flat-big", "flat-a", "flat-b", "empty"]);
    expect(reading.rows.map(({ percentPerWeek }) => percentPerWeek)).toEqual([10, 5, 0, 0, 0, null]);
  });

  test(`a world is small under ${SMALL_COUNT} on both sides`, () => {
    const small = (counts: number[]) => foldAllWorlds([series("aether", ["2026-12-02", "2026-12-13"], counts)], "2026-12-13", { kind: BASE_KIND.previous }).rows[0]!.isSmall;
    expect(small([SMALL_COUNT - 1, SMALL_COUNT - 1])).toBe(true);
    expect(small([SMALL_COUNT - 1, SMALL_COUNT])).toBe(false);
    expect(small([SMALL_COUNT, 0])).toBe(false);
    expect(small([0, 0])).toBe(true);
  });
});

describe("the board, from levels.json or from every world's own file", () => {
  let manifest: Manifest;
  let files: Map<string, WorldLevels>;
  let levels: Map<string, PublishedLevelClasses>;
  const view = (changes: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, ...changes });
  const drawn = (board: AllWorldsBoard) => {
    if (board.kind !== ALL_WORLDS_BOARD.drawn) throw new Error(`the board is ${board.kind}`);
    return board;
  };
  const figures = (board: AllWorldsBoard) => drawn(board).reading.rows.map(({ world, count, baseCount, atDay, baseDay }) => [world, count, baseCount, atDay, baseDay]);

  beforeAll(async () => {
    manifest = parseManifest(await Bun.file("public/manifest.json").text())!;
    files = new Map([
      ["brutal", (await readPublishedWorld("brutal")).levels],
      ["perkun", (await readPublishedWorld("perkun")).levels],
    ]);
    // The prices are made up: what the board does with them is the subject, not what they measure.
    levels = new Map([...files].map(([world, file]) => [world, { ...foldLevelClasses(file), bytes: world === "brutal" ? 30_000 : 40_000 }]));
  });

  test("every level: levels.json counts what trends.json counts, and reads no world's file", () => {
    const board = drawn(foldAllWorldsBoard(manifest, levels, new Map(), view()));
    const act = (world: string, fromEnd: number) => {
      const trend = trends.worlds.get(world)!;
      return [0, 1, 2].reduce((sum, bucket) => sum + trend.act[bucket]![trend.id.length - fromEnd]!, 0);
    };
    expect(board.reading.rows.map(({ world, count, baseCount }) => [world, count, baseCount]).sort()).toEqual([
      ["brutal", act("brutal", 1), act("brutal", 2)],
      ["perkun", act("perkun", 1), act("perkun", 2)],
    ]);
    expect(board.files).toEqual({ needed: 0, read: 0, unread: [], remainingBytes: 0 });
    expect(board.reading.professions!.reduce((sum, { count }) => sum + count, 0)).toBe(board.reading.total.count);
  });

  test("a narrowed range: levels.json's table at once, and the same table split by profession once every file is in", () => {
    const range = { from: 20, to: 60 };
    const waiting = drawn(foldAllWorldsBoard(manifest, levels, new Map([["brutal", files.get("brutal")!]]), view({ range })));
    // Only perkun's file is still to come, so only its price is.
    expect(waiting.files).toEqual({ needed: 2, read: 1, unread: [], remainingBytes: 40_000 });
    expect(drawn(foldAllWorldsBoard(manifest, levels, new Map(), view({ range }))).files.remainingBytes).toBe(70_000);
    expect(waiting.reading.professions).toBeNull();
    const split = drawn(foldAllWorldsBoard(manifest, levels, files, view({ range })));
    // The two spellings of one count agree (AGENTS.md C14).
    expect(figures(split)).toEqual(figures(waiting));
    expect(split.reading.professions!.reduce((sum, { count }) => sum + count, 0)).toBe(split.reading.total.count);
    expect(split.reading.total.count).toBeLessThan(drawn(foldAllWorldsBoard(manifest, levels, files, view())).reading.total.count);
  });

  test("a narrowed range with a file that failed keeps levels.json's table, and the professions stay unknown", () => {
    const board = drawn(foldAllWorldsBoard(manifest, levels, new Map([["brutal", files.get("brutal")!], ["perkun", null]]), view({ range: { from: 20, to: 60 } })));
    expect(board.reading.rows).toHaveLength(2);
    expect(board.reading.professions).toBeNull();
    // A file that failed is no longer coming, and costs nothing more.
    expect(board.files).toEqual({ needed: 2, read: 1, unread: ["perkun"], remainingBytes: 0 });
  });

  test("narrowed professions wait for every file, then count only those kept, and name a world whose file failed", () => {
    const mages = view({ professions: [2] });
    expect(foldAllWorldsBoard(manifest, levels, new Map([["brutal", files.get("brutal")!]]), mages)).toEqual({
      kind: ALL_WORLDS_BOARD.waiting,
      files: { needed: 2, read: 1, unread: [], remainingBytes: 40_000 },
    });
    const board = drawn(foldAllWorldsBoard(manifest, levels, new Map([["brutal", files.get("brutal")!], ["perkun", null]]), mages));
    const brutal = tallyWorldLevels(files.get("brutal")!, null, 3, [2]).counts;
    const [baseDay, atDay] = manifest.worlds.find(({ name }) => name === "brutal")!.entries.slice(-2).map(({ startedAt }) => startedAt!.slice(0, 10));
    expect(figures(board)).toEqual([["brutal", brutal.at(-1)!, brutal.at(-2)!, atDay!, baseDay!]]);
    expect(board.reading.missing).toEqual([{ world: "perkun", reason: MISSING_REASON.unread }]);
    // Shares are of all six professions, whatever the bar keeps (AGENTS.md U10).
    expect(board.reading.professions!.reduce((sum, { count }) => sum + count, 0)).toBeGreaterThan(board.reading.total.count);
  });

  test("what the board cannot count is a gap with its reason", () => {
    expect(foldAllWorldsBoard(manifest, levels, files, view({ days: 14 }))).toEqual({ kind: ALL_WORLDS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets });
    const stale = { worlds: manifest.worlds.map((world) => (world.name === "perkun" ? { ...world, entries: world.entries.slice(0, -1) } : world)) };
    expect(foldAllWorldsBoard(stale, levels, files, view())).toEqual({ kind: ALL_WORLDS_BOARD.gap, gap: LEVEL_BAR_GAP.filesOutOfStep });
    expect(foldAllWorldsBoard({ worlds: [] }, new Map(), new Map(), view())).toEqual({ kind: ALL_WORLDS_BOARD.gap, gap: LEVEL_BAR_GAP.notTrackedYet });
  });

  test("the index chart: every figure from each world's first snapshot, on one axis from the first walk to the newest picked", () => {
    const board = drawn(foldAllWorldsBoard(manifest, levels, files, view({ day: "2026-12-02" })));
    const chart = board.chart!;
    for (const line of chart.lines) {
      const first = line.sizes.points[0]!.count;
      // Each figure stands on the same snapshots, with the same counts, and ends on its last point
      for (const series of [line.sizes, line.changes, line.percents!]) {
        expect(series.points.map(({ startedAt, count }) => [startedAt, count])).toEqual(line.sizes.points.map(({ startedAt, count }) => [startedAt, count]));
        expect(series.last).toBe(series.points.at(-1)!);
      }
      expect(line.sizes.points.map(({ count, value }) => value - count)).toEqual(line.sizes.points.map(() => 0));
      expect(line.changes.points.map(({ value }) => value)).toEqual(line.sizes.points.map(({ count }) => count - first));
      expect(line.percents!.points[0]!.value).toBe(0);
      expect(line.percents!.last.value).toBeCloseTo((100 * line.sizes.last.count) / first - 100, 9);
      expect(line.sizes.last.startedAt <= chart.end).toBe(true);
    }
    const startedAt = (world: string) => manifest.worlds.find(({ name }) => name === world)!.entries.map(({ startedAt }) => parseTimestamp(startedAt!)!);
    expect(chart.start).toBe(Math.min(startedAt("brutal")[0]!, startedAt("perkun")[0]!));
    expect(chart.end).toBe(Math.max(...chart.lines.map(({ sizes }) => sizes.last.startedAt)));
    expect(chart.end).toBeLessThan(parseTimestamp("2026-12-03T00:00:00.000Z")!);
    const [first, last] = [board.reading.rows[0]!, board.reading.rows.at(-1)!];
    expect(chart.riser).toBe(first.percentPerWeek! > 0 ? first.world : null);
    expect(chart.faller).toBe(last.percentPerWeek! < 0 ? last.world : null);
    // Read 2026-12-14 over the published snapshots: on 2026-12-02 perkun lost 192 and brutal 249, and neither gained.
    expect(board.reading.rows.map(({ world, change }) => [world, change])).toEqual([
      ["perkun", -192],
      ["brutal", -249],
    ]);
    expect([chart.gainer, chart.loser]).toEqual([null, "brutal"]);
  });

  test("a range of a few players names no riser and no faller, and a first snapshot of nobody draws no line", () => {
    // Read 2026-12-13 over the published snapshots: at level 200 alone perkun went 7 → 6 and brutal 1 → 1 on 2026-12-13,
    // so a small world moves and still names nothing.
    const few = drawn(foldAllWorldsBoard(manifest, levels, files, view({ day: "2026-12-13", range: { from: 200, to: 200 } })));
    expect(few.reading.rows.map(({ world, isSmall, change }) => [world, isSmall, change])).toEqual([
      ["brutal", true, 0],
      ["perkun", true, -1],
    ]);
    expect(few.chart!.riser).toBeNull();
    expect(few.chart!.faller).toBeNull();
    // A change of nobody is no gain, and one player lost is the most anyone lost
    expect([few.chart!.gainer, few.chart!.loser]).toEqual([null, "perkun"]);
    // At 499–500 brutal holds nobody in any snapshot, and perkun two at first.
    const top = drawn(foldAllWorldsBoard(manifest, levels, files, view({ range: { from: 499, to: 500 } })));
    expect(top.chart!.lines.map(({ world, percents }) => [world, percents === null])).toEqual([
      ["perkun", false],
      ["brutal", true],
    ]);
  });
});

describe("the rounds under the hand", () => {
  const HOUR = 3_600_000;
  const series = (points: [number, number, number][]) => {
    const all = points.map(([startedAt, count, value]) => ({ startedAt, count, value }));
    return { points: all, last: all.at(-1)! };
  };

  test("snapshots closer than a round's span are one round, the later of a world's two told, the highest value first", () => {
    const rounds = foldIndexRounds([
      { world: "aether", series: series([[0, 50, 0], [2 * HOUR, 55, 10], [3 * 24 * HOUR, 60, 20]]) },
      { world: "brutal", series: series([[3 * HOUR, 50, 0], [3 * 24 * HOUR + 11 * HOUR, 40, -20]]) },
    ]);
    expect(rounds).toEqual([
      { startedAt: 0, points: [{ world: "aether", count: 55, value: 10 }, { world: "brutal", count: 50, value: 0 }] },
      { startedAt: 3 * 24 * HOUR, points: [{ world: "aether", count: 60, value: 20 }, { world: "brutal", count: 40, value: -20 }] },
    ]);
  });

  test("a gap of exactly the span stays one round, and one a millisecond longer starts the next", () => {
    const at = (gap: number) => foldIndexRounds([{ world: "aether", series: series([[0, 1, 1], [gap, 2, 2]]) }]).map(({ startedAt }) => startedAt);
    expect(at(ROUND_SPAN_MILLISECONDS)).toEqual([0]);
    expect(at(ROUND_SPAN_MILLISECONDS + 1)).toEqual([0, ROUND_SPAN_MILLISECONDS + 1]);
    expect(foldIndexRounds([])).toEqual([]);
  });
});
