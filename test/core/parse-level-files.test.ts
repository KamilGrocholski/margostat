import { beforeAll, describe, expect, test } from "bun:test";
import { encodeLevels, encodeWorldLevels, foldLevelClasses, type WorldLevels } from "@/src/core/fold-levels.ts";
import { LEVEL_MAXIMUM, parseLevels, parseWorldLevels } from "@/src/core/parse-level-files.ts";
import { readPublishedWorld } from "@/test/core/published-world.ts";

const BUILT_AT = "2026-12-13T12:00:00.000Z";
const levelsByWorld = new Map<string, WorldLevels>();

beforeAll(async () => {
  for (const world of ["brutal", "perkun"]) {
    levelsByWorld.set(world, (await readPublishedWorld(world)).levels);
  }
});

describe("level files folded from published snapshots", () => {
  test("levels.json is read back as it was folded, and written again it is the same bytes", () => {
    const classes = new Map([...levelsByWorld].map(([world, levels], index) => [world, { ...foldLevelClasses(levels), bytes: 1000 + index }]));
    const text = encodeLevels(BUILT_AT, classes);
    const levels = parseLevels(text);
    expect(levels).not.toBeNull();
    expect(levels!.builtAt).toBe(BUILT_AT);
    expect(levels!.worlds).toEqual(classes);
    expect(encodeLevels(levels!.builtAt, levels!.worlds)).toBe(text);
  });

  test("a world's file is read back as it was folded, null new characters included", () => {
    for (const [world, levels] of levelsByWorld) {
      const text = encodeWorldLevels(world, BUILT_AT, levels);
      const file = parseWorldLevels(text);
      expect(file).not.toBeNull();
      expect(file!.world).toBe(world);
      expect(file!.levels).toEqual(levels);
      expect(encodeWorldLevels(file!.world, file!.builtAt, file!.levels)).toBe(text);
      expect(file!.levels.newCharacters[0]![0]![0]).toBeNull();
    }
  });
});

const WORLD_FILE = {
  schema: 1,
  kind: "world-levels",
  world: "aether",
  builtAt: BUILT_AT,
  id: ["2026-12-02T06-37-19", "2026-12-13T08-29-29"],
  level: [1, 500],
  byProfessionClass: Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => [[1, 2], [0, 0]])),
  newCharacters: Array.from({ length: 6 }, () => [[null, 1], [null, 0]]),
};
const encodeWorld = (fields: Record<string, unknown>) => JSON.stringify({ ...WORLD_FILE, ...fields });

const LEVELS_FILE = {
  schema: 1,
  kind: "levels",
  builtAt: BUILT_AT,
  worlds: {
    aether: {
      id: ["2026-12-13T08-29-29"],
      level: [1, 2],
      byClass: Array.from({ length: 4 }, () => [[1], [0]]),
      byProfession: Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => [1])),
      bytes: 1,
    },
  },
};
const encodeAll = (world: Record<string, unknown>, fields: Record<string, unknown> = {}) =>
  JSON.stringify({ ...LEVELS_FILE, worlds: { aether: { ...LEVELS_FILE.worlds.aether, ...world } }, ...fields });

describe("a level file is read whole or not at all", () => {
  test("the crafted files are valid as they stand", () => {
    expect(parseWorldLevels(encodeWorld({}))?.levels.level).toEqual([1, 500]);
    expect(parseLevels(encodeAll({}))?.worlds.get("aether")?.level).toEqual([1, 2]);
  });

  test.each([
    ["cut off", encodeWorld({}).slice(0, 50)],
    ["the kind of levels.json", encodeWorld({ kind: "levels" })],
    ["another schema", encodeWorld({ schema: 2 })],
    ["a world that is no world's name", encodeWorld({ world: "Aether" })],
    ["a level of none", encodeWorld({ level: [0, 500] })],
    [`a level past ${LEVEL_MAXIMUM}`, encodeWorld({ level: [1, 501] })],
    ["levels out of order", encodeWorld({ level: [500, 1] })],
    ["a level twice", encodeWorld({ level: [1, 1] })],
    ["five professions", encodeWorld({ byProfessionClass: WORLD_FILE.byProfessionClass.slice(1) })],
    ["a series one short", encodeWorld({ byProfessionClass: Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => [[1], [0, 0]])) })],
    ["a snapshot whose new characters are stated in part", encodeWorld({ newCharacters: Array.from({ length: 6 }, (_, index) => [[index === 0 ? 0 : null, 1], [null, 0]]) })],
    ["a new character count below none", encodeWorld({ newCharacters: Array.from({ length: 6 }, () => [[null, -1], [null, 0]]) })],
  ])("a world file with %s is null", (_, text) => {
    expect(parseWorldLevels(text)).toBeNull();
  });

  test.each([
    ["the kind of a world file", encodeAll({}, { kind: "world-levels" })],
    ["three classes", encodeAll({ byClass: Array.from({ length: 3 }, () => [[1], [0]]) })],
    ["a class one level short", encodeAll({ byClass: Array.from({ length: 4 }, () => [[1]]) })],
    ["a profession one class short", encodeAll({ byProfession: Array.from({ length: 6 }, () => Array.from({ length: 3 }, () => [1])) })],
    ["a null count, which only new characters hold", encodeAll({ byClass: Array.from({ length: 4 }, () => [[null], [0]]) })],
    ["no price for the world's file", encodeAll({ bytes: undefined })],
    ["a price of nothing, which no gzip is", encodeAll({ bytes: 0 })],
    ["a price that is text", encodeAll({ bytes: "1000" })],
    ["a price in part of a byte", encodeAll({ bytes: 1.5 })],
  ])("levels.json with %s is null", (_, text) => {
    expect(parseLevels(text)).toBeNull();
  });
});
