/**
 * `public/worlds/` on disk, for the walk (design §7): the count of a world's latest snapshot, which
 * the population guard compares against, and the writing of a new pair, each file atomically
 * (AGENTS.md D4). Snapshots are found by reading the directory, never from a list (D3).
 */

import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { assert } from "@/libs/assert.ts";
import { Caught } from "@/libs/errors.ts";
import { isSnapshotId, SNAPSHOT_FILE_SUFFIX, type SnapshotFileTexts } from "@/src/core/encode-snapshot-files.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";
import { parseSnapshotCount } from "@/src/core/parse-snapshot-count.ts";
import { isWorldName } from "@/src/core/world-name.ts";
import { DirectoryOverBound, isMissingFile, StoreFailed, writeTextAtomically } from "@/src/ports/file-system.ts";
import { settle } from "@/src/ports/settle.ts";

export interface SnapshotStore {
  /** `null`: the world has no snapshot yet. A file that is there and unreadable is a failure. */
  readLatestCount(world: string): Promise<number | null | StoreFailure>;
  writeSnapshot(world: string, id: string, texts: SnapshotFileTexts): Promise<null | StoreFailure>;
}

export type StoreFailure = StoreFailed | SnapshotUnreadable | DirectoryOverBound;

/** The latest snapshot is there and holds no count: a write cut off, or a file not ours. */
export class SnapshotUnreadable extends MargoStatToolError {
  constructor(filePath: string) {
    super(TOOL_FAILURE_CODE.snapshotUnreadable, `the latest snapshot holds no readable count: ${filePath}`, {});
  }
}

// The most snapshots one world has on record is 23 (design §9.3, measured 2026-12-13).
export const SNAPSHOTS_MAXIMUM = 1000;

// A snapshot is a pair of files, and nothing else belongs beside them.
export const FILES_PER_WORLD_MAXIMUM = SNAPSHOTS_MAXIMUM * 2;

export function initDiskSnapshotStore(worldsDirectory: string): SnapshotStore {
  return {
    readLatestCount: async (world) => {
      assert(isWorldName(world), "a world is checked before it reaches a path");
      const directory = path.join(worldsDirectory, world);

      const fileNames = await settle(() => readdir(directory));
      if (fileNames instanceof Caught) {
        // A world walked for the first time has no directory yet: the one failure that means
        // "no snapshot". Anything else is the file system's, and must not read as a new world.
        if (isMissingFile(fileNames.cause)) {
          return null;
        }
        return new StoreFailed(`the snapshots of ${world} could not be listed: ${directory}`, fileNames);
      }
      if (fileNames.length > FILES_PER_WORLD_MAXIMUM) {
        return new DirectoryOverBound(directory, FILES_PER_WORLD_MAXIMUM);
      }

      const latest = fileNames
        .filter((fileName) => fileName.endsWith(SNAPSHOT_FILE_SUFFIX.filter))
        .sort()
        .at(-1);
      if (latest === undefined) {
        return null;
      }

      const filePath = path.join(directory, latest);
      const text = await settle(() => Bun.file(filePath).text());
      if (text instanceof Caught) {
        return new StoreFailed(`the latest snapshot could not be read: ${filePath}`, text);
      }
      const count = parseSnapshotCount(text);
      if (count === null) {
        return new SnapshotUnreadable(filePath);
      }
      return count;
    },

    writeSnapshot: async (world, id, texts) => {
      assert(isWorldName(world), "a world is checked before it reaches a path");
      assert(isSnapshotId(id), "a snapshot id is a walk's start, as a walk writes it");
      const directory = path.join(worldsDirectory, world);

      const made = await settle(() => mkdir(directory, { recursive: true }));
      if (made instanceof Caught) {
        return new StoreFailed(`the directory of ${world} could not be made: ${directory}`, made);
      }

      // The filter file first: a pair cut off after it is a snapshot whose names are missing,
      // which the rebuild reports, never one whose numbers are.
      const files = [
        { filePath: path.join(directory, `${id}${SNAPSHOT_FILE_SUFFIX.filter}`), text: texts.filters },
        { filePath: path.join(directory, `${id}${SNAPSHOT_FILE_SUFFIX.names}`), text: texts.names },
      ];
      for (const { filePath, text } of files) {
        const written = await writeTextAtomically(filePath, text);
        if (written !== null) {
          return written;
        }
      }
      return null;
    },
  };
}

