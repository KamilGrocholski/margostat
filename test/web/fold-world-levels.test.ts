import { beforeAll, describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/lib/assert.ts";
import { PROFESSIONS } from "@/shared/vocabulary.ts";
import { LEVEL_BAR_GAP } from "@/web/fold-level-bar.ts";
import { calculateAbyssRange, foldWorldLevelsBoard, LEVEL_SMALL_COUNT, WORLD_LEVELS_BOARD, type WorldLevelsBoard } from "@/web/fold-world-levels.ts";
import { parseManifest, type Manifest } from "@/shared/parse-manifest.ts";
import { tallyWorldLevels } from "@/web/tally-levels.ts";
import { BASE_KIND, VIEW_STATE_DEFAULT, type ViewState } from "@/web/view-state.ts";
import { readPublishedWorld, type PublishedWorld } from "@/test/web/published-world.ts";

const view = (patch: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, tab: "swiat", world: "aether", section: "poziomy", ...patch });
const drawn = (board: WorldLevelsBoard) => {
  if (board.kind !== WORLD_LEVELS_BOARD.drawn) throw new Error(`a gap: ${board.gap}`);
  return board.reading;
};
const percent = (count: number, before: number) => Math.round((1000 * (count - before)) / before) / 10;

let manifest: Manifest;
let aether: PublishedWorld;

beforeAll(async () => {
  manifest = parseManifest(await Bun.file("public/manifest.json").text())!;
  aether = await readPublishedWorld("aether");
});

describe("aether as the redesign README reads it: 2026-12-13 against its first snapshot, seen within 30 days", () => {
  // design/2026-12-13-redesign/README.md: Regulus 49–88 −37.2%, Tanroth 287+ +8.6%, Thuzal 70–85 −42%, Tuzmer 215–245 +3.6%.
  test("each named range against the first snapshot", () => {
    const ranges = [{ from: 49, to: 88 }, { from: 287, to: null }, { from: 70, to: 85 }, { from: 215, to: 245 }];
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13" }), null, ranges));
    expect(reading.firstDay).toBe("2026-04-17");
    expect(reading.ranges.map(({ count, firstCount }) => percent(count, firstCount))).toEqual([-37.2, 8.6, -42, 3.6]);
    // Each count comes back with the very range it was asked for, in the order asked.
    expect(reading.ranges.every(({ range }, index) => range === ranges[index])).toBe(true);
  });

  test("a range is the kept professions summed, the same as tallyWorldLevels over the snapshots", () => {
    const range = { from: 49, to: 88 };
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13", range }), null, [range]));
    const counts = tallyWorldLevels(aether.levels, range, 3, VIEW_STATE_DEFAULT.professions).counts;
    expect(reading.series).toEqual(counts);
    expect([reading.count, reading.firstCount]).toEqual([counts.at(-1)!, counts[0]!]);
    expect(reading.ranges[0]!.count).toBe(reading.count);
    expect([reading.atDay, reading.comparison]).toEqual(["2026-12-13", { day: "2026-12-02", elapsedDays: 11, count: counts.at(-2)! }]);
  });
});

describe("the levels of the range", () => {
  test("every level from the range's first to its last stands, one nobody stood on included", () => {
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ range: { from: 1, to: 10 } }), null, []));
    expect(reading.levels.map(({ level }) => level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(reading.levels.every(({ professions }) => professions.map(({ id }) => id).join() === PROFESSIONS.map(({ id }) => id).join())).toBe(true);
    expect(reading.levels.every(({ professions }) => professions.every(({ baseCount }) => baseCount !== null))).toBe(true);
    expect(reading.levels.every(({ total, professions }) => total === professions.reduce((sum, { count }) => sum + count, 0))).toBe(true);
    expect(reading.levels.every(({ baseTotal, professions }) => baseTotal === professions.reduce((sum, { baseCount }) => sum + baseCount!, 0))).toBe(true);
    expect(reading.levels.reduce((sum, { total }) => sum + total, 0)).toBe(reading.count);
  });

  test("a range past the data's top is cut to it, and an open asked range runs to it", () => {
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ range: { from: 300, to: 500 } }), null, [{ from: 300, to: null }, { from: 300, to: 500 }]));
    expect(reading.to).toBe(reading.top);
    expect(reading.top).toBe(Math.max(...aether.levels.level));
    expect([reading.ranges[0]!.count, reading.ranges[0]!.baseCount, reading.ranges[0]!.firstCount]).toEqual([reading.ranges[1]!.count, reading.ranges[1]!.baseCount, reading.ranges[1]!.firstCount]);
    expect(reading.ranges[0]!.count).toBe(reading.count);
  });

  test("a range wholly above the data's top counts nobody, and still comes back as asked", () => {
    const above = { from: 499, to: null };
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view(), null, [{ from: 1, to: 10 }, above]));
    expect(reading.top).toBeLessThan(above.from);
    expect(reading.ranges[1]!.range).toBe(above);
    expect([reading.ranges[1]!.count, reading.ranges[1]!.baseCount, reading.ranges[1]!.firstCount]).toEqual([0, 0, 0]);
  });

  test("the peak is the level with the most players, the lowest of a tie", () => {
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ range: { from: 100, to: 200 } }), null, []));
    const totals = reading.levels.map(({ total }) => total);
    expect(reading.peakLevel).toBe(100 + totals.indexOf(Math.max(...totals)));
  });
});

describe("the professions of the range or of one level", () => {
  test("a focused level in the range shows that level alone", () => {
    const range = { from: 60, to: 70 };
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ range }), 64, []));
    expect(reading.focus).toBe(64);
    expect(reading.professions.map(({ count }) => count)).toEqual(reading.levels.find(({ level }) => level === 64)!.professions.map(({ count }) => count));
  });

  test("a focused level outside the range is let go", () => {
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ range: { from: 60, to: 70 } }), 71, []));
    expect(reading.focus).toBeNull();
    expect(reading.professions.reduce((sum, { count }) => sum + count, 0)).toBe(reading.count);
  });

  test("a share is of all six whatever the bar keeps, and the range's count is the kept ones'", () => {
    const all = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view(), null, []));
    const two = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ professions: [2, 5] }), null, []));
    expect(two.professions).toEqual(all.professions);
    expect(two.count).toBe(all.professions[1]!.count + all.professions[4]!.count);
    // A level's total is the kept professions', and its rows stay all six.
    expect(two.levels.map(({ total, professions }) => total - professions[1]!.count - professions[4]!.count).every((rest) => rest === 0)).toBe(true);
    expect(two.levels.map(({ professions }) => professions)).toEqual(all.levels.map(({ professions }) => professions));
  });

  test("small is fewer than the bound, counted over all six", () => {
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ range: { from: 395, to: 395 } }), null, []));
    const six = reading.professions.reduce((sum, { count }) => sum + count, 0);
    expect(reading.isSmall).toBe(six < LEVEL_SMALL_COUNT);
    expect(drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view(), null, [])).isSmall).toBe(false);
  });
});

describe("the comparison", () => {
  test("the world's first snapshot has none: no compared count, no compared levels", () => {
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ day: "2026-04-17" }), null, [{ from: 1, to: 50 }]));
    expect(reading.comparison).toBeNull();
    expect(reading.levels.every(({ baseTotal, professions }) => baseTotal === null && professions.every(({ baseCount }) => baseCount === null))).toBe(true);
    expect(reading.ranges[0]!.baseCount).toBeNull();
    expect(reading.ranges[0]!.firstCount).toBe(reading.ranges[0]!.count);
    expect(reading.series).toHaveLength(1);
  });

  test("against the first, the compared count is the first count", () => {
    const reading = drawn(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ base: { kind: BASE_KIND.first } }), null, []));
    expect(reading.comparison!.day).toBe(reading.firstDay);
    expect(reading.comparison!.count).toBe(reading.firstCount);
  });
});

describe("gaps", () => {
  test("a number of days between the presets, a day before the world, files out of step", () => {
    expect(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ days: 14 }), null, [])).toEqual({ kind: WORLD_LEVELS_BOARD.gap, gap: LEVEL_BAR_GAP.daysBetweenPresets });
    expect(foldWorldLevelsBoard(manifest, aether.levels, "aether", view({ day: "2026-01-01" }), null, [])).toEqual({ kind: WORLD_LEVELS_BOARD.gap, gap: LEVEL_BAR_GAP.notTrackedYet });
    expect(foldWorldLevelsBoard(manifest, aether.levels, "brutal", view(), null, [])).toEqual({ kind: WORLD_LEVELS_BOARD.gap, gap: LEVEL_BAR_GAP.filesOutOfStep });
  });
});

describe("Otchłań", () => {
  test("its upper side matches the four examples of the game's help", () => {
    expect([40, 75, 100, 250].map((level) => calculateAbyssRange(level).to)).toEqual([45, 83, 110, 265]);
  });

  test("its lower side is every level whose own upper side reaches this one", () => {
    expect(calculateAbyssRange(100)).toEqual({ from: 91, to: 110, isOpen: false });
    expect(calculateAbyssRange(40).from).toBe(40);
    expect(calculateAbyssRange(41).from).toBe(40);
    // 90's upper side is 99, one short of 100; 91's is 100.
    expect(calculateAbyssRange(90).to).toBe(99);
  });

  test("an upper side reaching 300 is open, and above 300 counts as 300", () => {
    expect(calculateAbyssRange(300)).toEqual(calculateAbyssRange(395));
    expect(calculateAbyssRange(300).isOpen).toBe(true);
    expect(calculateAbyssRange(284).isOpen).toBe(false);
    expect(calculateAbyssRange(285).isOpen).toBe(true);
  });

  test("below its minimum or past the game's cap is a bug of ours", () => {
    expect(() => calculateAbyssRange(39)).toThrow(AssertionFailure);
    expect(() => calculateAbyssRange(501)).toThrow(AssertionFailure);
    expect(() => calculateAbyssRange(100.5)).toThrow(AssertionFailure);
  });
});
