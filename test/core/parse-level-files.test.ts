import { beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import path from "node:path";
import { encodeLevels, encodeWorldLevels, foldLevelClasses, foldWorldLevels, type WorldLevels } from "@/src/core/fold-levels.ts";
import { LEVEL_MAXIMUM, parseLevels, parseWorldLevels } from "@/src/core/parse-level-files.ts";
import { parseFilterFile } from "@/src/core/parse-filter-file.ts";
import { parseNamesFile } from "@/src/core/parse-names-file.ts";

const BUILT_AT = "2026-12-13T12:00:00.000Z";
const levelsByWorld = new Map<string, WorldLevels>();

beforeAll(async () => {
  for (const world of ["brutal", "perkun"]) {
    const directory = path.join("public/worlds", world);
    const snapshots = [];
    for (const fileName of readdirSync(directory).filter((name) => name.endsWith(".f.json"))) {
      const id = fileName.slice(0, -".f.json".length);
      snapshots.push({
        id,
        filters: parseFilterFile(await Bun.file(path.join(directory, fileName)).text())!,
        charIds: parseNamesFile(await Bun.file(path.join(directory, `${id}.n.json`)).text())!.charIds,
      });
    }
    levelsByWorld.set(world, foldWorldLevels(snapshots));
  }
});

describe("level files folded from published snapshots", () => {
  test("levels.json is read back as it was folded, and written again it is the same bytes", () => {
    const classes = new Map([...levelsByWorld].map(([world, levels]) => [world, foldLevelClasses(levels)]));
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
  ])("levels.json with %s is null", (_, text) => {
    expect(parseLevels(text)).toBeNull();
  });
});
