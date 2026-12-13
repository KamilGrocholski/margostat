/**
 * `trends.json` read by the page (design §4.1): every world's history folded to a few numbers per
 * snapshot, and the page's time axis (AGENTS.md U8). Every column of a world is exactly as long as
 * its `id`, every count is one a walk can produce, and every `startedAt` is a time. Read whole or
 * not at all: a column one short once drew a chart that skipped a snapshot nobody saw go.
 */

import { Caught } from "@/libs/errors.ts";
import { isJsonRecord, parseJson, type JsonValue } from "@/libs/json-text.ts";
import { parseIntegerValue } from "@/libs/number-text.ts";
import { parseTimestamp } from "@/libs/timestamp.ts";
import { ACTIVITY_BUCKET_COUNT, PROFESSIONS } from "@/libs/vocabulary.ts";
import { isSnapshotId, SNAPSHOTS_MAXIMUM } from "@/src/core/encode-snapshot-files.ts";
import { TRENDS_SCHEMA, type WorldTrend } from "@/src/core/fold-trends.ts";
import { parseCountSeries, parseSeriesTable } from "@/src/core/parse-count-series.ts";
import { WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { isWorldName } from "@/src/core/world-name.ts";

export type Trends = {
  readonly builtAt: string;
  /** In the file's order. */
  readonly worlds: ReadonlyMap<string, WorldTrend>;
};

export function parseTrends(text: string): Trends | null {
  const value = parseJson(text);
  if (value instanceof Caught) {
    return null;
  }
  if (!isJsonRecord(value)) {
    return null;
  }
  if (value["schema"] !== TRENDS_SCHEMA) {
    return null;
  }
  const builtAt = value["builtAt"];
  if (typeof builtAt !== "string") {
    return null;
  }
  if (parseTimestamp(builtAt) === null) {
    return null;
  }
  const worldValues = value["worlds"];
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

  const worlds = new Map<string, WorldTrend>();
  for (const [world, trendValue] of entries) {
    if (!isWorldName(world)) {
      return null;
    }
    const trend = parseWorldTrend(trendValue);
    if (trend === null) {
      return null;
    }
    worlds.set(world, trend);
  }
  return { builtAt, worlds };
}

function parseWorldTrend(value: JsonValue): WorldTrend | null {
  if (!isJsonRecord(value)) {
    return null;
  }
  const id = parseSnapshotIds(value["id"]);
  if (id === null) {
    return null;
  }
  const length = id.length;
  const startedAt = parseTimes(value["startedAt"], length);
  const total = parseCountSeries(value["total"], length);
  const act = parseSeriesTable(value["act"], ACTIVITY_BUCKET_COUNT, (cell) => parseCountSeries(cell, length));
  const byProf = parseSeriesTable(value["byProf"], PROFESSIONS.length, (cell) => parseCountSeries(cell, length));
  const suspect = parseFlags(value["suspect"], length);
  const bytes = parseIntegerValue(value["bytes"]);
  if (startedAt === null) {
    return null;
  }
  if (total === null) {
    return null;
  }
  if (act === null) {
    return null;
  }
  if (byProf === null) {
    return null;
  }
  if (suspect === null) {
    return null;
  }
  if (bytes === null) {
    return null;
  }
  if (bytes < 0) {
    return null;
  }
  return { id, startedAt, total, act, byProf, suspect, bytes };
}

/** A world's snapshot ids, each as a walk writes it, none twice. Shared with the level files. */
export function parseSnapshotIds(value: JsonValue | undefined): readonly string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  if (value.length > SNAPSHOTS_MAXIMUM) {
    return null;
  }
  const ids: string[] = [];
  for (const cell of value) {
    if (typeof cell !== "string") {
      return null;
    }
    if (!isSnapshotId(cell)) {
      return null;
    }
    if (ids.includes(cell)) {
      return null;
    }
    ids.push(cell);
  }
  return ids;
}

function parseTimes(value: JsonValue | undefined, length: number): readonly string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  if (value.length !== length) {
    return null;
  }
  const times: string[] = [];
  for (const cell of value) {
    if (typeof cell !== "string") {
      return null;
    }
    if (parseTimestamp(cell) === null) {
      return null;
    }
    times.push(cell);
  }
  return times;
}

/** `suspect` is 1 for a snapshot the population guard marked and 0 for one it did not. */
function parseFlags(value: JsonValue | undefined, length: number): readonly number[] | null {
  const flags = parseCountSeries(value, length);
  if (flags === null) {
    return null;
  }
  if (flags.some((flag) => flag > 1)) {
    return null;
  }
  return flags;
}
