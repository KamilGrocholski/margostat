/**
 * `public/worlds/`, kept in memory (design §7). It answers as the disk store answers, through the
 * same reader of a count, and it can cut a write off after a given number of files, as a Ctrl-C
 * or a full disk would between the two renames of a pair (AGENTS.md D4).
 */

import { Caught } from "@/libs/errors.ts";
import { parseSnapshotCount } from "@/src/core/parse-snapshot-count.ts";
import { StoreFailed } from "@/src/ports/file-system.ts";
import { SnapshotUnreadable, type SnapshotStore } from "@/src/ports/snapshot-store.ts";

export type SimulatedSnapshotStore = SnapshotStore & {
  /** Every file, keyed `<world>/<file name>`. A copy. */
  readFiles(): ReadonlyMap<string, string>;
};

/**
 * @param files what stands on the disk before the round, keyed `<world>/<file name>`
 * @param filesBeforeCut how many files a write puts down before it is cut off, or `null`
 */
export function initSimulatedSnapshotStore(
  files: ReadonlyMap<string, string>,
  filesBeforeCut: number | null,
): SimulatedSnapshotStore {
  const state = { files: new Map(files), filesWritten: 0 };
  return {
    readLatestCount: async (world) => {
      const latest = [...state.files.keys()]
        .filter((key) => key.startsWith(`${world}/`))
        .filter((key) => key.endsWith(".f.json"))
        .sort()
        .at(-1);
      if (latest === undefined) {
        return null;
      }
      const count = parseSnapshotCount(state.files.get(latest) ?? "");
      if (count === null) {
        return new SnapshotUnreadable(latest);
      }
      return count;
    },
    writeSnapshot: async (world, id, texts) => {
      for (const [suffix, text] of [
        [".f.json", texts.filters],
        [".n.json", texts.names],
      ] as const) {
        if (state.filesWritten === filesBeforeCut) {
          return new StoreFailed(`${world}/${id}${suffix} could not be written`, new Caught("the write was cut off"));
        }
        state.files.set(`${world}/${id}${suffix}`, text);
        state.filesWritten += 1;
      }
      return null;
    },
    readFiles: () => new Map(state.files),
  };
}
