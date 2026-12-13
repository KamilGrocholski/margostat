import { beforeAll, describe, expect, test } from "bun:test";
import { parseTimestamp } from "@/libs/timestamp.ts";
import { foldAllWorlds, MISSING_REASON, SMALL_COUNT, type WorldSeries } from "@/src/core/fold-all-worlds.ts";
import { parseTrends, type Trends } from "@/src/core/parse-trends.ts";
import { BASE_KIND } from "@/src/core/view-state.ts";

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
    expect(reading.total).toEqual({ count: 180_009, baseCount: 180_009 + 3206, worldCount: 21 });
    expect(reading.missing).toEqual([]);
    expect(reading.professions).toBeNull();
    const aether = reading.rows.find(({ world }) => world === "aether")!;
    expect([aether.count, aether.change, aether.atDay, aether.baseDay]).toEqual([8291, -308, "2026-12-13", "2026-12-02"]);
    const weeks = reading.rows.map(({ percentPerWeek }) => percentPerWeek!);
    expect(weeks).toEqual([...weeks].sort((left, right) => right - left));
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
    expect(reading.total).toEqual({ count: 300, baseCount: 300, worldCount: 2 });
    // aether +10% in 11 days, cyber +10% in 12, brutal −5% in 11.
    expect(reading.rows.map(({ world, isOtherPeriod }) => [world, isOtherPeriod])).toEqual([
      ["aether", false],
      ["cyber", true],
      ["brutal", false],
    ]);
    expect(reading.professions!.map(({ count, baseCount }) => [count, baseCount])).toEqual([[166, 160], [134, 140], [0, 0], [0, 0], [0, 0], [0, 0]]);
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
