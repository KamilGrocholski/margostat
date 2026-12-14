import { beforeAll, describe, expect, test } from "bun:test";
import { encodeIsoDay } from "@/libs/timestamp.ts";
import { foldAllWorlds } from "@/src/core/fold-all-worlds.ts";
import { foldAllWorldsLevelBar, foldSnapshotDays, foldWorldLevelBar, LEVEL_BAR_GAP } from "@/src/core/fold-level-bar.ts";
import { foldLevelClasses, type WorldLevelClasses } from "@/src/core/fold-levels.ts";
import { parseManifest, type Manifest } from "@/src/core/parse-manifest.ts";
import { tallyLevelClasses, tallyWorldLevels } from "@/src/core/tally-levels.ts";
import { BASE_KIND, VIEW_STATE_DEFAULT, type ViewState } from "@/src/core/view-state.ts";
import { readPublishedWorld, type PublishedWorld } from "@/test/core/published-world.ts";

let manifest: Manifest;
let brutal: PublishedWorld;
let perkun: PublishedWorld;
let classes: Map<string, WorldLevelClasses>;

beforeAll(async () => {
  manifest = parseManifest(await Bun.file("public/manifest.json").text())!;
  brutal = await readPublishedWorld("brutal");
  perkun = await readPublishedWorld("perkun");
  classes = new Map([
    ["brutal", foldLevelClasses(brutal.levels)],
    ["perkun", foldLevelClasses(perkun.levels)],
  ]);
});

const view = (patch: Partial<ViewState>): ViewState => ({ ...VIEW_STATE_DEFAULT, ...patch });
const sum = (counts: readonly number[] | null) => counts!.reduce((total, count) => total + count, 0);

describe("the days a snapshot stands on", () => {
  test("a world's are its snapshots' startedAt days, ascending, none twice", () => {
    expect(foldSnapshotDays(manifest, "brutal")).toEqual([...new Set(brutal.startedAt.map(encodeIsoDay))]);
  });

  test("every world's are all of them together", () => {
    const days = foldSnapshotDays(manifest, null);
    expect(days).toEqual([...days].sort());
    expect(new Set(days).size).toBe(days.length);
    for (const day of [...brutal.startedAt, ...perkun.startedAt].map(encodeIsoDay)) expect(days).toContain(day);
  });
});

describe("one world's histogram, held against the tallies of its file", () => {
  test("at the newest day, seen within 30 days, every profession: the tally of every level", () => {
    const bar = foldWorldLevelBar(manifest, brutal.levels, "brutal", view({}));
    const last = brutal.levels.id.length - 1;
    expect(bar.gap).toBeNull();
    expect(bar.top).toBe(brutal.levels.level.at(-1)!);
    expect(bar.counts!.length).toBe(bar.top);
    expect(sum(bar.counts)).toBe(tallyWorldLevels(brutal.levels, null, 3, [1, 2, 3, 4, 5, 6]).counts[last]!);
    expect(bar.atDay).toBe(encodeIsoDay(brutal.startedAt[last]!));
    expect(bar.baseDay).toBe(encodeIsoDay(brutal.startedAt[last - 1]!));
    expect(bar.worldCount).toBe(1);
  });

  test("a level the file does not hold is a measured zero, and the levels it holds carry its counts", () => {
    const bar = foldWorldLevelBar(manifest, brutal.levels, "brutal", view({ days: null }));
    const last = brutal.levels.id.length - 1;
    const held = new Set(brutal.levels.level);
    for (let level = 1; level <= bar.top; level += 1) {
      if (!held.has(level)) expect(bar.counts![level - 1]).toBe(0);
    }
    const range = { from: 22, to: 61 };
    const inRange = bar.counts!.slice(range.from - 1, range.to);
    expect(sum(inRange)).toBe(tallyWorldLevels(brutal.levels, range, 4, [1, 2, 3, 4, 5, 6]).counts[last]!);
  });

  test("the professions the bar keeps, and an earlier day with its comparison", () => {
    const day = encodeIsoDay(brutal.startedAt[5]!);
    const bar = foldWorldLevelBar(manifest, brutal.levels, "brutal", view({ day, days: 7, professions: [2, 6], base: { kind: BASE_KIND.first } }));
    const tally = tallyWorldLevels(brutal.levels, null, 2, [2, 6]);
    expect(sum(bar.counts)).toBe(tally.counts[5]!);
    expect(sum(bar.counts)).toBe(tally.professionCounts[1]![5]! + tally.professionCounts[5]![5]!);
    expect([bar.atDay, bar.baseDay]).toEqual([day, encodeIsoDay(brutal.startedAt[0]!)]);
  });

  test("by profession, all six whatever the bar keeps, each level summing the kept ones to its count", () => {
    const day = encodeIsoDay(brutal.startedAt[5]!);
    const bar = foldWorldLevelBar(manifest, brutal.levels, "brutal", view({ day, days: 7, professions: [2, 6] }));
    const every = tallyWorldLevels(brutal.levels, null, 2, [1, 2, 3, 4, 5, 6]);
    expect(bar.professionCounts!.length).toBe(bar.top);
    for (let profession = 0; profession < 6; profession += 1) {
      expect(sum(bar.professionCounts!.map((atLevel) => atLevel[profession]!))).toBe(every.professionCounts[profession]![5]!);
    }
    expect(bar.professionCounts!.map((atLevel) => atLevel[1]! + atLevel[5]!)).toEqual([...bar.counts!]);
    // Something stands outside the kept two, or the test would hold nothing
    expect(sum(bar.professionCounts!.map((atLevel) => atLevel[0]!))).toBeGreaterThan(0);
  });

  test("the first snapshot has no comparison", () => {
    const bar = foldWorldLevelBar(manifest, brutal.levels, "brutal", view({ day: encodeIsoDay(brutal.startedAt[0]!) }));
    expect(bar.counts).not.toBeNull();
    expect(bar.baseDay).toBeNull();
  });

  test("a `dni` between the presets, a day before the world, and a file the manifest does not know have no counts, each saying why", () => {
    expect(foldWorldLevelBar(manifest, brutal.levels, "brutal", view({ days: 14 })).gap).toBe(LEVEL_BAR_GAP.daysBetweenPresets);
    expect(foldWorldLevelBar(manifest, brutal.levels, "brutal", view({ day: "2020-01-01" })).gap).toBe(LEVEL_BAR_GAP.notTrackedYet);
    const outOfStep = foldWorldLevelBar(manifest, brutal.levels, "perkun", view({}));
    expect([outOfStep.gap, outOfStep.counts, outOfStep.top]).toEqual([LEVEL_BAR_GAP.filesOutOfStep, null, brutal.levels.level.at(-1)!]);
  });
});

describe("every world's histogram, held against the board's sums", () => {
  test("its counts sum to the total of the worlds on the common day, and it says how many", () => {
    const day = "2026-12-13";
    const bar = foldAllWorldsLevelBar(manifest, classes, view({ day }));
    const series = [brutal, perkun].map((world, index) => ({
      world: ["brutal", "perkun"][index]!,
      startedAt: world.startedAt,
      counts: tallyLevelClasses(foldLevelClasses(world.levels), null, 3),
    }));
    const reading = foldAllWorlds(series, day, VIEW_STATE_DEFAULT.base);
    expect(bar.atDay).toBe(reading.commonDay);
    expect(bar.worldCount).toBe(reading.total.worldCount);
    expect(sum(bar.counts)).toBe(reading.total.count);
    expect(bar.top).toBe(Math.max(brutal.levels.level.at(-1)!, perkun.levels.level.at(-1)!));
    expect(bar.isProfessionSplit).toBe(true);
    expect(bar.baseDay).toBeNull();
    // levels.json sums the professions by level, so nothing splits a level by profession here
    expect(bar.professionCounts).toBeNull();
  });

  test("a world standing on another day is left out of the sum", () => {
    // perkun without its newest snapshot stands on 2026-12-02 while brutal stands on 2026-12-13.
    const full = classes.get("perkun")!;
    const cut = (series: readonly number[]) => series.slice(0, -1);
    const behind: WorldLevelClasses = {
      id: full.id.slice(0, -1),
      level: full.level,
      byClass: full.byClass.map((byLevel) => byLevel.map(cut)),
      byProfession: full.byProfession.map((byClass) => byClass.map(cut)),
    };
    const bar = foldAllWorldsLevelBar(manifest, new Map([["brutal", classes.get("brutal")!], ["perkun", behind]]), view({}));
    const alone = foldAllWorldsLevelBar(manifest, new Map([["brutal", classes.get("brutal")!]]), view({}));
    expect([bar.atDay, bar.worldCount]).toEqual(["2026-12-13", 1]);
    // The top is still both worlds', since the file holds both; perkun counts nowhere under it.
    expect(bar.counts!.slice(0, alone.top)).toEqual([...alone.counts!]);
    expect(bar.counts!.slice(alone.top).every((count) => count === 0)).toBe(true);
  });

  test("levels.json cannot split a level by profession, and says so", () => {
    expect(foldAllWorldsLevelBar(manifest, classes, view({ professions: [1] })).isProfessionSplit).toBe(false);
  });

  test("before every world, and between the presets, there are no counts", () => {
    expect(foldAllWorldsLevelBar(manifest, classes, view({ day: "2020-01-01" })).gap).toBe(LEVEL_BAR_GAP.notTrackedYet);
    expect(foldAllWorldsLevelBar(manifest, classes, view({ days: 3 })).gap).toBe(LEVEL_BAR_GAP.daysBetweenPresets);
  });
});
