/**
 * The level files read by the page (design §4.2): `levels.json`, every world by level and class,
 * and `levels/<world>.json`, one world by level, profession and class with its new characters.
 * Every table has the shape the fold writes, every level is one the game has, and a snapshot's new
 * characters are stated for all its cells or for none. Read whole or not at all.
 */

import { Caught } from "@/libs/errors.ts";
import { isJsonRecord, parseJson, type JsonRecord } from "@/libs/json-text.ts";
import { parseIntegerValue } from "@/libs/number-text.ts";
import { parseTimestamp } from "@/libs/timestamp.ts";
import { ACTIVITY_CLASS_COUNT, PROFESSIONS } from "@/libs/vocabulary.ts";
import { LEVEL_FILE_KIND, LEVELS_SCHEMA, type PublishedLevelClasses, type WorldLevels } from "@/src/core/fold-levels.ts";
import { parseCountSeries, parseNullableCountSeries, parseSeriesTable } from "@/src/core/parse-count-series.ts";
import { parseSnapshotIds } from "@/src/core/parse-trends.ts";
import { WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { isWorldName } from "@/src/core/world-name.ts";

export type Levels = {
  readonly builtAt: string;
  /** In the file's order. */
  readonly worlds: ReadonlyMap<string, PublishedLevelClasses>;
};

export type WorldLevelsFile = {
  readonly world: string;
  readonly builtAt: string;
  readonly levels: WorldLevels;
};

/**
 * The highest level in the data is 500 (design §9.3, measured 2026-12-13), the game's cap. A file
 * past it is refused rather than drawn: if the game raises the cap, the page says so loudly, and
 * this is the number to move. The walk does not hold it, because a world it fails is that world's
 * round lost, and the ranking has no history to fetch it from later.
 */
export const LEVEL_MAXIMUM = 500;

export function parseLevels(text: string): Levels | null {
  const value = parseLevelFile(text, LEVEL_FILE_KIND.levels);
  if (value === null) {
    return null;
  }
  const worldValues = value.record["worlds"];
  if (worldValues === undefined) {
    return null;
  }
  if (!isJsonRecord(worldValues)) {
    return null;
  }
  const entries = Object.entries(worldValues);
  if (entries.length > WORLDS_MAXIMUM) {
    return null;
  }

  const worlds = new Map<string, PublishedLevelClasses>();
  for (const [world, worldValue] of entries) {
    if (!isWorldName(world)) {
      return null;
    }
    if (!isJsonRecord(worldValue)) {
      return null;
    }
    const axes = parseAxes(worldValue);
    if (axes === null) {
      return null;
    }
    const { id, level } = axes;
    const byClass = parseSeriesTable(worldValue["byClass"], ACTIVITY_CLASS_COUNT, (classCells) =>
      parseSeriesTable(classCells, level.length, (series) => parseCountSeries(series, id.length)),
    );
    const byProfession = parseSeriesTable(worldValue["byProfession"], PROFESSIONS.length, (professionCells) =>
      parseSeriesTable(professionCells, ACTIVITY_CLASS_COUNT, (series) => parseCountSeries(series, id.length)),
    );
    if (byClass === null) {
      return null;
    }
    if (byProfession === null) {
      return null;
    }
    const bytes = parseIntegerValue(worldValue["bytes"]);
    if (bytes === null) {
      return null;
    }
    if (bytes < 1) {
      return null;
    }
    worlds.set(world, { id, level, byClass, byProfession, bytes });
  }
  return { builtAt: value.builtAt, worlds };
}

export function parseWorldLevels(text: string): WorldLevelsFile | null {
  const value = parseLevelFile(text, LEVEL_FILE_KIND.worldLevels);
  if (value === null) {
    return null;
  }
  const world = value.record["world"];
  if (typeof world !== "string") {
    return null;
  }
  if (!isWorldName(world)) {
    return null;
  }
  const axes = parseAxes(value.record);
  if (axes === null) {
    return null;
  }
  const { id, level } = axes;
  const byProfessionClass = parseSeriesTable(value.record["byProfessionClass"], PROFESSIONS.length, (professionCells) =>
    parseSeriesTable(professionCells, ACTIVITY_CLASS_COUNT, (classCells) =>
      parseSeriesTable(classCells, level.length, (series) => parseCountSeries(series, id.length)),
    ),
  );
  const newCharacters = parseSeriesTable(value.record["newCharacters"], PROFESSIONS.length, (professionCells) =>
    parseSeriesTable(professionCells, level.length, (series) => parseNullableCountSeries(series, id.length)),
  );
  if (byProfessionClass === null) {
    return null;
  }
  if (newCharacters === null) {
    return null;
  }
  // A snapshot's new characters are counted for the whole pair or not at all (design §4.2).
  for (let snapshot = 0; snapshot < id.length; snapshot += 1) {
    const cells = newCharacters.flatMap((professionCells) => professionCells.map((series) => series[snapshot]));
    const isStated = cells[0] !== null;
    if (cells.some((cell) => (cell !== null) !== isStated)) {
      return null;
    }
  }
  return { world, builtAt: value.builtAt, levels: { id, level, byProfessionClass, newCharacters } };
}

function parseLevelFile(text: string, kind: string): { record: JsonRecord; builtAt: string } | null {
  const value = parseJson(text);
  if (value instanceof Caught) {
    return null;
  }
  if (!isJsonRecord(value)) {
    return null;
  }
  if (value["schema"] !== LEVELS_SCHEMA) {
    return null;
  }
  if (value["kind"] !== kind) {
    return null;
  }
  const builtAt = value["builtAt"];
  if (typeof builtAt !== "string") {
    return null;
  }
  if (parseTimestamp(builtAt) === null) {
    return null;
  }
  return { record: value, builtAt };
}

/** A world's snapshot ids and its levels: ascending, none twice, from 1 to the game's cap. */
function parseAxes(record: JsonRecord): { id: readonly string[]; level: readonly number[] } | null {
  const id = parseSnapshotIds(record["id"]);
  if (id === null) {
    return null;
  }
  const levelValues = record["level"];
  if (!Array.isArray(levelValues)) {
    return null;
  }
  if (levelValues.length > LEVEL_MAXIMUM) {
    return null;
  }
  const level: number[] = [];
  for (const cell of levelValues) {
    const value = parseIntegerValue(cell);
    if (value === null) {
      return null;
    }
    if (value < 1) {
      return null;
    }
    if (value > LEVEL_MAXIMUM) {
      return null;
    }
    const previous = level.at(-1);
    if (previous !== undefined) {
      if (value <= previous) {
        return null;
      }
    }
    level.push(value);
  }
  return { id, level };
}
