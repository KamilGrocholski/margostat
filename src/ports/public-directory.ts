/**
 * `public/` on disk, for the rebuild (design §6.3): the worlds and their files, found by reading
 * the directories and never from a list (AGENTS.md D3), and the aggregates written beside them and
 * under `levels/`, each atomically (D4). Read-only over `worlds/`: the rebuild reads every
 * snapshot and writes none, so `worlds/` holds snapshot pairs and nothing derived from them.
 */

import { readdir } from "node:fs/promises";
import path from "node:path";
import { assert } from "@/libs/assert.ts";
import { Caught } from "@/libs/errors.ts";
import { compareText } from "@/libs/text-order.ts";
import { WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { isWorldName } from "@/src/core/world-name.ts";
import { DirectoryOverBound, isMissingFile, StoreFailed, writeTextAtomically } from "@/src/ports/file-system.ts";
import { settle } from "@/src/ports/settle.ts";
import { FILES_PER_WORLD_MAXIMUM } from "@/src/ports/snapshot-store.ts";

export type PublicDirectory = {
  /** Every directory under `worlds/`, in code-unit order; none where `worlds/` is not there yet. */
  listWorlds(): Promise<readonly string[] | StoreFailed | DirectoryOverBound>;
  /** Every file of one world, in code-unit order. */
  listWorldFiles(world: string): Promise<readonly string[] | StoreFailed | DirectoryOverBound>;
  readWorldFile(world: string, fileName: string): Promise<string | StoreFailed>;
  /** Beside `worlds/` (`manifest.json`, `trends.json`, `levels.json`), or a world's `levels/<world>.json`. */
  writeFile(relativePath: string, text: string): Promise<null | StoreFailed>;
};

const WORLDS_DIRECTORY_NAME = "worlds";

// A file of ours beside worlds/, or one under levels/; never anything under worlds/.
const WRITTEN_PATH_TEXT = /^(levels\/)?[a-z0-9-]+\.json$/;

export function initDiskPublicDirectory(publicDirectory: string): PublicDirectory {
  const worldsDirectory = path.join(publicDirectory, WORLDS_DIRECTORY_NAME);
  return {
    listWorlds: async () => {
      const entries = await settle(() => readdir(worldsDirectory, { withFileTypes: true }));
      if (entries instanceof Caught) {
        if (isMissingFile(entries.cause)) {
          return [];
        }
        return new StoreFailed(`the worlds could not be listed: ${worldsDirectory}`, entries);
      }
      const worlds = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
      if (worlds.length > WORLDS_MAXIMUM) {
        return new DirectoryOverBound(worldsDirectory, WORLDS_MAXIMUM);
      }
      return worlds.sort(compareText);
    },

    listWorldFiles: async (world) => {
      assert(isWorldName(world), "a world is checked before it reaches a path");
      const directory = path.join(worldsDirectory, world);
      const entries = await settle(() => readdir(directory, { withFileTypes: true }));
      if (entries instanceof Caught) {
        return new StoreFailed(`the files of ${world} could not be listed: ${directory}`, entries);
      }
      if (entries.length > FILES_PER_WORLD_MAXIMUM) {
        return new DirectoryOverBound(directory, FILES_PER_WORLD_MAXIMUM);
      }
      return entries
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name)
        .sort(compareText);
    },

    readWorldFile: async (world, fileName) => {
      assert(isWorldName(world), "a world is checked before it reaches a path");
      assert(!fileName.includes("/"), "a file of a world is named, never a path");
      const filePath = path.join(worldsDirectory, world, fileName);
      const text = await settle(() => Bun.file(filePath).text());
      if (text instanceof Caught) {
        return new StoreFailed(`could not be read: ${filePath}`, text);
      }
      return text;
    },

    writeFile: async (relativePath, text) => {
      assert(WRITTEN_PATH_TEXT.test(relativePath), "the rebuild writes beside worlds/ or under levels/, and nowhere else");
      return writeTextAtomically(path.join(publicDirectory, relativePath), text);
    },
  };
}
