import { beforeAll, describe, expect, test } from "bun:test";
import { AssertionFailure } from "@/libs/assert.ts";
import { LEVEL_BAR_GAP } from "@/src/core/fold-level-bar.ts";
import type { WorldLevels } from "@/src/core/fold-levels.ts";
import { foldWorldProfessionsBoard, SHARE_SMALL_COUNT, WORLD_PROFESSIONS_BOARD, type WorldProfessionsBoard } from "@/src/core/fold-world-professions.ts";
import { parseManifest, type Manifest } from "@/src/core/parse-manifest.ts";
import { BASE_KIND, VIEW_STATE_DEFAULT, type ViewState } from "@/src/core/view-state.ts";
import { readPublishedWorld, type PublishedWorld } from "@/test/core/published-world.ts";

const view = (patch: Partial<ViewState> = {}): ViewState => ({ ...VIEW_STATE_DEFAULT, tab: "swiat", world: "aether", ...patch });
const drawn = (board: WorldProfessionsBoard) => {
  if (board.kind !== WORLD_PROFESSIONS_BOARD.drawn) throw new Error(`a gap: ${board.gap}`);
  return board.reading;
};

let manifest: Manifest;
let aether: PublishedWorld;

beforeAll(async () => {
  manifest = parseManifest(await Bun.file("public/manifest.json").text())!;
  aether = await readPublishedWorld("aether");
});

describe("aether as the mockup draws it: 2026-12-13 against 2026-12-02, seen within 30 days", () => {
  // The mockup's own data, Swiat-profesje.dc.html's readData, summed by its sumRange.
  test("every level", () => {
    const reading = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13" })));
    expect([reading.atDay, reading.baseDay, reading.elapsedDays]).toEqual(["2026-12-13", "2026-12-02", 11]);
    expect(reading.professions.map(({ count }) => count)).toEqual([2209, 1641, 1279, 1254, 692, 1216]);
    expect(reading.professions.map(({ baseCount }) => baseCount)).toEqual([2223, 1734, 1331, 1281, 757, 1273]);
    expect([reading.total, reading.baseTotal]).toEqual([8291, 8599]);
    expect(reading.newCharacters).toEqual({ sinceDay: "2026-12-02", counts: [151, 37, 44, 33, 12, 24], firstStatedDay: "2026-08-16" });
    // Every snapshot up to the picked one, the first on the mockup's first day.
    expect(reading.shares.startedAt).toHaveLength(22);
    expect(new Date(reading.shares.startedAt[0]!).toISOString().slice(0, 10)).toBe("2026-04-17");
    expect(reading.shares.shares.at(-1)).toEqual(reading.professions.map(({ share }) => share!));
    expect(reading.isSmall).toBe(false);
  });

  test("a colossus's range, Mamlambo's 22–61", () => {
    const reading = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13", range: { from: 22, to: 61 } })));
    expect(reading.professions.map(({ count }) => count)).toEqual([679, 525, 365, 302, 204, 304]);
    expect(reading.professions.map(({ baseCount }) => baseCount)).toEqual([642, 542, 369, 301, 215, 319]);
    expect(reading.newCharacters.counts).toEqual([43, 16, 10, 16, 6, 10]);
  });
});

describe("the new characters", () => {
  test("are since the previous snapshot whatever the comparison", () => {
    const previous = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13" })));
    for (const kind of [BASE_KIND.first, BASE_KIND.month] as const) {
      const reading = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13", base: { kind } })));
      expect(reading.baseDay).not.toBe("2026-12-02");
      expect(reading.newCharacters).toEqual(previous.newCharacters);
    }
  });

  test("are unknown, not 0, before the first snapshot that tells characters apart, which is named", () => {
    const reading = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-08-15" })));
    expect(reading.newCharacters.sinceDay).not.toBeNull();
    expect(reading.newCharacters.counts).toBeNull();
    expect(reading.newCharacters.firstStatedDay).toBe("2026-08-16");
    expect(drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-08-16" }))).newCharacters.counts).not.toBeNull();
  });

  test("the world's first snapshot has nothing before it, to compare or to be new against", () => {
    const reading = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-04-17" })));
    expect([reading.baseDay, reading.baseTotal, reading.elapsedDays]).toEqual([null, null, null]);
    expect(reading.professions.every(({ baseCount, sharePoints }) => baseCount === null && sharePoints === null)).toBe(true);
    expect(reading.newCharacters).toEqual({ sinceDay: null, counts: null, firstStatedDay: "2026-08-16" });
    expect(reading.shares.startedAt).toHaveLength(1);
  });
});

describe("what the bar keeps", () => {
  test("narrowed professions narrow the total, never the shares, which stay of all six (U10)", () => {
    const every = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13" })));
    const mages = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13", professions: [2, 5] })));
    expect([mages.total, mages.baseTotal]).toEqual([1641 + 692, 1734 + 757]);
    expect(mages.professions).toEqual(every.professions);
    expect(mages.shares).toEqual(every.shares);
  });

  test("a range nobody stood in draws no share for that snapshot, and every other snapshot's shares sum to 100", () => {
    const reading = drawn(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view({ day: "2026-12-13", range: { from: 392, to: 500 } })));
    const shares = reading.shares.shares;
    // Nobody stood at 392 or above in aether before its 20th snapshot, measured over public/worlds at 0ae5535.
    expect(shares.map((six) => six !== null)).toEqual([...Array(19).fill(false), true, true, true]);
    for (const six of shares) {
      if (six !== null) expect(six.reduce((sum, share) => sum + share, 0)).toBeCloseTo(100, 9);
    }
  });

  test.each([
    [{ days: 14 }, LEVEL_BAR_GAP.daysBetweenPresets],
    [{ day: "2026-04-16" }, LEVEL_BAR_GAP.notTrackedYet],
  ] as const)("%p is a gap: %p", (patch, gap) => {
    expect(foldWorldProfessionsBoard(manifest, aether.levels, "aether", view(patch))).toEqual({ kind: WORLD_PROFESSIONS_BOARD.gap, gap });
  });

  test("a world file naming a snapshot the manifest does not is out of step", () => {
    const later = { ...aether.levels, id: [...aether.levels.id.slice(0, -1), "2099-01-01T00-00-00"] };
    expect(foldWorldProfessionsBoard(manifest, later, "aether", view())).toEqual({ kind: WORLD_PROFESSIONS_BOARD.gap, gap: LEVEL_BAR_GAP.filesOutOfStep });
  });
});

describe("a world of a few players", () => {
  // One level, two snapshots; every player of profession 1 in the first class.
  const ids = ["2026-12-02T06-00-00", "2026-12-13T06-00-00"];
  const few = (counts: number[], newCharacters: (number | null)[]): WorldLevels => ({
    id: ids,
    level: [1],
    byProfessionClass: [1, 2, 3, 4, 5, 6].map((profession) => [0, 1, 2, 3].map((activity) => [profession === 1 && activity === 0 ? counts : [0, 0]])),
    newCharacters: [1, 2, 3, 4, 5, 6].map(() => [newCharacters]),
  });
  const fewManifest = parseManifest(
    JSON.stringify({
      worlds: [{ name: "tiny", files: ids.map((id) => ({ id, filters: `worlds/tiny/${id}.f.json`, startedAt: `${id.slice(0, 10)}T06:00:00.000Z` })) }],
    }),
  )!;

  test("one under the bound is small, and the bound itself is not", () => {
    const fold = (count: number) => drawn(foldWorldProfessionsBoard(fewManifest, few([1, count], [null, 0]), "tiny", view({ world: "tiny" })));
    expect(fold(SHARE_SMALL_COUNT - 1).isSmall).toBe(true);
    expect(fold(SHARE_SMALL_COUNT).isSmall).toBe(false);
    expect(fold(0).isSmall).toBe(true);
    expect(fold(0).shares.shares).toEqual([[100, 0, 0, 0, 0, 0], null]);
  });

  test("0 new characters is a count, told apart from none told", () => {
    expect(drawn(foldWorldProfessionsBoard(fewManifest, few([1, 1], [null, 0]), "tiny", view({ world: "tiny" }))).newCharacters.counts).toEqual([0, 0, 0, 0, 0, 0]);
    expect(drawn(foldWorldProfessionsBoard(fewManifest, few([1, 1], [null, null]), "tiny", view({ world: "tiny" }))).newCharacters.counts).toBeNull();
  });

  test("a first snapshot telling new characters is a bug of ours", () => {
    expect(() => foldWorldProfessionsBoard(fewManifest, few([1, 1], [0, 0]), "tiny", view({ world: "tiny" }))).toThrow(AssertionFailure);
  });
});
