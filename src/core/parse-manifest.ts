/**
 * `manifest.json` read by the page (design §5.1): every world and its snapshots, the first file
 * the page reads. The page fetches what a path here names, so a path is taken only in the one form
 * the rebuild writes, `worlds/<world>/<id>.f.json`: a manifest is never a way to point the page at
 * another address (AGENTS.md, _Never_). Read whole or not at all.
 */

import { assert } from "@/libs/assert.ts";
import { Caught } from "@/libs/errors.ts";
import { isJsonRecord, parseJson, type JsonValue } from "@/libs/json-text.ts";
import { parseTimestamp } from "@/libs/timestamp.ts";
import type { ManifestEntry, ManifestWorld } from "@/src/core/encode-manifest.ts";
import { isSnapshotId, SNAPSHOT_FILE_SUFFIX, SNAPSHOTS_MAXIMUM } from "@/src/core/encode-snapshot-files.ts";
import { WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { isWorldName } from "@/src/core/world-name.ts";

export type Manifest = { readonly worlds: readonly ManifestWorld[] };

export function parseManifest(text: string): Manifest | null {
  const value = parseJson(text);
  if (value instanceof Caught) {
    return null;
  }
  if (!isJsonRecord(value)) {
    return null;
  }
  const worldValues = value["worlds"];
  if (!Array.isArray(worldValues)) {
    return null;
  }
  if (worldValues.length > WORLDS_MAXIMUM) {
    return null;
  }

  const worlds: ManifestWorld[] = [];
  for (const worldValue of worldValues) {
    const world = parseManifestWorld(worldValue);
    if (world === null) {
      return null;
    }
    if (worlds.some(({ name }) => name === world.name)) {
      return null;
    }
    worlds.push(world);
  }
  return { worlds };
}

/**
 * When the walk of each snapshot a level file names began, in the file's order; `null` where the
 * manifest does not know one: one of the two files was published after the other.
 */
export function pickStartedAt(manifest: Readonly<Manifest>, world: string, ids: readonly string[]): readonly number[] | null {
  assert(ids.length <= SNAPSHOTS_MAXIMUM, "a world holds no more snapshots than the bound");
  const entries = manifest.worlds.find(({ name }) => name === world)?.entries ?? [];
  const startedAt: number[] = [];
  for (const id of ids) {
    const text = entries.find((entry) => entry.id === id)?.startedAt ?? null;
    const milliseconds = text === null ? null : parseTimestamp(text);
    if (milliseconds === null) {
      return null;
    }
    startedAt.push(milliseconds);
  }
  return startedAt;
}

function parseManifestWorld(value: JsonValue): ManifestWorld | null {
  if (!isJsonRecord(value)) {
    return null;
  }
  const name = value["name"];
  if (typeof name !== "string") {
    return null;
  }
  if (!isWorldName(name)) {
    return null;
  }
  const files = value["files"];
  if (!Array.isArray(files)) {
    return null;
  }
  if (files.length > SNAPSHOTS_MAXIMUM) {
    return null;
  }

  const entries: ManifestEntry[] = [];
  for (const file of files) {
    if (!isJsonRecord(file)) {
      return null;
    }
    const id = file["id"];
    if (typeof id !== "string") {
      return null;
    }
    if (!isSnapshotId(id)) {
      return null;
    }
    const filters = `worlds/${name}/${id}${SNAPSHOT_FILE_SUFFIX.filter}`;
    if (file["filters"] !== filters) {
      return null;
    }
    const names = `worlds/${name}/${id}${SNAPSHOT_FILE_SUFFIX.names}`;
    const namesValue = file["names"];
    if (namesValue !== undefined) {
      if (namesValue !== names) {
        return null;
      }
    }
    const startedAt = file["startedAt"];
    if (startedAt !== undefined) {
      if (typeof startedAt !== "string") {
        return null;
      }
      if (parseTimestamp(startedAt) === null) {
        return null;
      }
    }
    entries.push({ id, startedAt: startedAt ?? null, filters, names: namesValue === undefined ? null : names });
  }
  return { name, entries };
}
