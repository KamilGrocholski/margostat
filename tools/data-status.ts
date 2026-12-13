/**
 * `data:status` (AGENTS.md V3, D8): what is in `public/` right now: the worlds, the snapshots, the
 * artefact against the Pages limit, what a filtering visitor downloads, and the rows walks fetched
 * twice. Every figure here once sat in prose and went stale on the next round. Reads and prints;
 * it writes nothing, so it is safe to run at any point in a round.
 */

import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { Caught } from "@/libs/errors.ts";
import { compareText } from "@/libs/text-order.ts";
import { SNAPSHOT_FILE_KIND, parseSnapshotFileName } from "@/src/core/encode-snapshot-files.ts";
import { formatDataStatus, type OverlapStatus, type WorldStatus } from "@/src/core/format-data-status.ts";
import { MargoStatToolError } from "@/src/core/margostat-tool-error.ts";
import { parseFilterFile, PublishedFileUnreadable } from "@/src/core/parse-filter-file.ts";
import { CommandUnreadable } from "@/src/core/parse-scrape-command.ts";
import { parseTrends } from "@/src/core/parse-trends.ts";
import { WORLDS_MAXIMUM } from "@/src/core/tracked-worlds.ts";
import { STREAM, type Console } from "@/src/ports/console.ts";
import { DirectoryOverBound, StoreFailed } from "@/src/ports/file-system.ts";
import { initDiskPublicDirectory, type PublicDirectory } from "@/src/ports/public-directory.ts";
import { settle } from "@/src/ports/settle.ts";
import { FILES_PER_WORLD_MAXIMUM } from "@/src/ports/snapshot-store.ts";

export type DataStatusIo = {
  readonly console: Console;
  readonly publicDirectoryName: string;
  readonly publicDirectory: PublicDirectory;
  readPublicBytes(relativePath: string): Promise<Uint8Array<ArrayBuffer> | StoreFailed>;
  /** The bytes of every file under `public/`, what Pages is handed. */
  measureArtefactBytes(): Promise<number | StoreFailed | DirectoryOverBound>;
};

export const EXIT_CODE = { done: 0, failed: 1, unreadable: 2 } as const;

export const DATA_STATUS_USAGE = `usage: bun tools/data-status.ts [--help]
  prints what is in public/ now: worlds, snapshots, the artefact, a filtered history's price`;

const TRENDS_FILE_NAME = "trends.json";

export async function runDataStatus(argumentTexts: readonly string[], io: DataStatusIo): Promise<number> {
  // The command line: nothing, or --help
  if (argumentTexts.length > 0) {
    if (argumentTexts.length === 1) {
      if (argumentTexts[0] === "--help") {
        io.console.write(STREAM.out, `${DATA_STATUS_USAGE}\n`);
        return EXIT_CODE.done;
      }
    }
    const refusal = new CommandUnreadable(`it takes no arguments but --help: ${argumentTexts.join(" ")}\n${DATA_STATUS_USAGE}`);
    io.console.write(STREAM.error, `${refusal.name}: ${refusal.message}\n`);
    return EXIT_CODE.unreadable;
  }

  // trends.json: the worlds, each one's newest price and its snapshot count
  const trendsBytes = await io.readPublicBytes(TRENDS_FILE_NAME);
  if (trendsBytes instanceof MargoStatToolError) {
    return reportStop(io, trendsBytes);
  }
  const trends = parseTrends(new TextDecoder().decode(trendsBytes));
  if (trends === null) {
    return reportStop(io, new PublishedFileUnreadable(`${io.publicDirectoryName}/${TRENDS_FILE_NAME}`, "not trends.json as data:rebuild writes it"));
  }
  const worldNames = [...trends.worlds.keys()].sort(compareText);

  // One pass over every .f.json: what a world's whole history costs a filtering visitor, and what
  // the ranking moving under a walk cost that walk. The gzip is measured, not multiplied out of
  // trends.json's `bytes`, which prices the newest snapshot only (D8).
  const worlds: WorldStatus[] = [];
  const overlaps: OverlapStatus[] = [];
  let snapshotFileCount = 0;
  let countedCount = 0;
  for (const world of worldNames) {
    const trend = trends.worlds.get(world);
    if (trend === undefined) {
      continue;
    }
    const fileNames = await io.publicDirectory.listWorldFiles(world);
    if (fileNames instanceof MargoStatToolError) {
      return reportStop(io, fileNames);
    }
    let historyGzipBytes = 0;
    for (const fileName of fileNames) {
      const parsedName = parseSnapshotFileName(fileName);
      if (parsedName === null) {
        continue;
      }
      if (parsedName.kind !== SNAPSHOT_FILE_KIND.filter) {
        continue;
      }
      snapshotFileCount += 1;
      const bytes = await io.readPublicBytes(`worlds/${world}/${fileName}`);
      if (bytes instanceof MargoStatToolError) {
        return reportStop(io, bytes);
      }
      historyGzipBytes += Bun.gzipSync(bytes).length;
      const filters = parseFilterFile(new TextDecoder().decode(bytes));
      // Absent is not zero: a file written before anything counted repeats is left out of the count.
      if (filters !== null) {
        if (filters.overlapRows !== null) {
          countedCount += 1;
          if (filters.overlapRows > 0) {
            overlaps.push({ world, id: parsedName.id, overlapRows: filters.overlapRows });
          }
        }
      }
    }
    worlds.push({ world, snapshotGzipBytes: trend.bytes, snapshotCount: trend.id.length, historyGzipBytes });
  }

  const artefactBytes = await io.measureArtefactBytes();
  if (artefactBytes instanceof MargoStatToolError) {
    return reportStop(io, artefactBytes);
  }
  io.console.write(
    STREAM.out,
    formatDataStatus({
      publicDirectory: io.publicDirectoryName,
      worlds,
      snapshotFileCount,
      artefactBytes,
      trendsGzipBytes: Bun.gzipSync(trendsBytes).length,
      countedCount,
      overlaps,
    }),
  );
  return EXIT_CODE.done;
}

function reportStop(io: DataStatusIo, failure: MargoStatToolError): number {
  io.console.write(STREAM.error, `${failure.name}: ${failure.message}\n`);
  return EXIT_CODE.failed;
}

// Everything under public/: the worlds' snapshot pairs, the aggregates, the level files, the page.
const PUBLIC_ENTRIES_MAXIMUM = WORLDS_MAXIMUM * (FILES_PER_WORLD_MAXIMUM + 2) + 1_000;

export function initDataStatusIo(publicDirectoryName: string, console: Console): DataStatusIo {
  return {
    console,
    publicDirectoryName,
    publicDirectory: initDiskPublicDirectory(publicDirectoryName),
    readPublicBytes: async (relativePath) => {
      const filePath = path.join(publicDirectoryName, relativePath);
      const bytes = await settle(() => Bun.file(filePath).bytes());
      return bytes instanceof Caught ? new StoreFailed(`could not be read: ${filePath}`, bytes) : bytes;
    },
    measureArtefactBytes: async () => {
      // One listing of the whole tree, not a walk that calls itself (S1).
      const entries = await settle(() => readdir(publicDirectoryName, { withFileTypes: true, recursive: true }));
      if (entries instanceof Caught) {
        return new StoreFailed(`could not be listed: ${publicDirectoryName}`, entries);
      }
      if (entries.length > PUBLIC_ENTRIES_MAXIMUM) {
        return new DirectoryOverBound(publicDirectoryName, PUBLIC_ENTRIES_MAXIMUM);
      }
      let total = 0;
      for (const entry of entries) {
        if (entry.isFile()) {
          const filePath = path.join(entry.parentPath, entry.name);
          const measured = await settle(() => stat(filePath));
          if (measured instanceof Caught) {
            return new StoreFailed(`could not be measured: ${filePath}`, measured);
          }
          total += measured.size;
        }
      }
      return total;
    },
  };
}

if (import.meta.main) {
  process.exitCode = await runDataStatus(
    process.argv.slice(2),
    initDataStatusIo("public", {
      write: (stream, text) => {
        if (stream === STREAM.out) {
          process.stdout.write(text);
        } else {
          process.stderr.write(text);
        }
      },
    }),
  );
}
