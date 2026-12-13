/**
 * The rebuild (design §6.3): every filter file under `public/worlds/`, found by reading the
 * directories, folded into `manifest.json` and `trends.json`, byte for byte what the reference
 * tree's `bun run rebuild` writes, `builtAt` aside. A file it cannot read, or one that is no
 * snapshot file at all, stops it with the file named, and nothing is written: the data cannot be
 * fetched again, so nothing is substituted for it. It reports what it left out, and why.
 */

import { formatInteger } from "@/libs/number-text.ts";
import { encodeIsoTime } from "@/libs/timestamp.ts";
import { composeManifestWorld, encodeManifest, type ManifestWorld } from "@/src/core/encode-manifest.ts";
import { parseSnapshotFileName, SNAPSHOT_FILE_KIND, SNAPSHOT_FILE_SUFFIX } from "@/src/core/encode-snapshot-files.ts";
import { encodeTrends, foldWorldTrend, type DatedSnapshot, type WorldTrend } from "@/src/core/fold-trends.ts";
import { MargoStatToolError } from "@/src/core/margostat-tool-error.ts";
import { CommandUnreadable } from "@/src/core/parse-scrape-command.ts";
import { parseFilterFile, PublishedFileUnreadable } from "@/src/core/parse-filter-file.ts";
import { initSystemClock, type Clock } from "@/src/ports/clock.ts";
import { STREAM, type Console } from "@/src/ports/console.ts";
import { initDiskPublicDirectory, type PublicDirectory } from "@/src/ports/public-directory.ts";

export type DataRebuildIo = {
  readonly publicDirectory: PublicDirectory;
  readonly clock: Clock;
  readonly console: Console;
};

export const EXIT_CODE = { done: 0, failed: 1, unreadable: 2 } as const;

export const DATA_REBUILD_USAGE = `usage: bun tools/data-rebuild.ts [--help]
  folds every snapshot under public/worlds/ into public/manifest.json and public/trends.json`;

export const MANIFEST_FILE_NAME = "manifest.json";

export const TRENDS_FILE_NAME = "trends.json";

export async function runDataRebuild(argumentTexts: readonly string[], io: DataRebuildIo): Promise<number> {
  // The command line: nothing, or --help
  if (argumentTexts.length > 0) {
    if (argumentTexts.length === 1) {
      if (argumentTexts[0] === "--help") {
        io.console.write(STREAM.out, `${DATA_REBUILD_USAGE}\n`);
        return EXIT_CODE.done;
      }
    }
    const refusal = new CommandUnreadable(`it takes no arguments but --help: ${argumentTexts.join(" ")}\n${DATA_REBUILD_USAGE}`);
    io.console.write(STREAM.error, `${refusal.name}: ${refusal.message}\n`);
    return EXIT_CODE.unreadable;
  }

  const worlds = await io.publicDirectory.listWorlds();
  if (worlds instanceof MargoStatToolError) {
    return reportStop(io, worlds);
  }

  const manifestWorlds: ManifestWorld[] = [];
  const trendByWorld = new Map<string, WorldTrend>();
  let snapshotCount = 0;
  let undatedCount = 0;
  const namesAlone: string[] = [];

  for (const world of worlds) {
    const fileNames = await io.publicDirectory.listWorldFiles(world);
    if (fileNames instanceof MargoStatToolError) {
      return reportStop(io, fileNames);
    }

    // Every file is one half of a snapshot pair, or the rebuild stops on it
    const filterIds: string[] = [];
    const namesIds = new Set<string>();
    for (const fileName of fileNames) {
      const snapshotFile = parseSnapshotFileName(fileName);
      if (snapshotFile === null) {
        // A leftover temp file would ship to Pages; a file nobody can name is not folded past.
        return reportStop(io, new PublishedFileUnreadable(`worlds/${world}/${fileName}`, "not a snapshot file"));
      }
      if (snapshotFile.kind === SNAPSHOT_FILE_KIND.filter) {
        filterIds.push(snapshotFile.id);
      } else {
        namesIds.add(snapshotFile.id);
      }
    }
    for (const id of namesIds) {
      if (!filterIds.includes(id)) {
        namesAlone.push(`worlds/${world}/${id}${SNAPSHOT_FILE_SUFFIX.names}`);
      }
    }

    // Every filter file, read whole
    const snapshots: DatedSnapshot[] = [];
    const startedAtById = new Map<string, string | null>();
    for (const id of filterIds) {
      const fileName = `${id}${SNAPSHOT_FILE_SUFFIX.filter}`;
      const text = await io.publicDirectory.readWorldFile(world, fileName);
      if (text instanceof MargoStatToolError) {
        return reportStop(io, text);
      }
      const filters = parseFilterFile(text);
      if (filters === null) {
        return reportStop(io, new PublishedFileUnreadable(`worlds/${world}/${fileName}`, "not a filter file of schema 3, or cut off"));
      }
      snapshots.push({ id, filters });
      startedAtById.set(id, filters.startedAt);
    }
    snapshotCount += snapshots.length;
    manifestWorlds.push(composeManifestWorld(world, filterIds, namesIds, startedAtById));

    // The world's history, folded; a world with no dated snapshot has nothing to draw on a time axis
    const trend = foldWorldTrend(snapshots, 0);
    undatedCount += snapshots.length - trend.id.length;
    const newestId = trend.id.at(-1);
    if (newestId === undefined) {
      continue;
    }
    // What the page pays for one more snapshot: the gzip of the newest file, as Pages serves it.
    const newestText = await io.publicDirectory.readWorldFile(world, `${newestId}${SNAPSHOT_FILE_SUFFIX.filter}`);
    if (newestText instanceof MargoStatToolError) {
      return reportStop(io, newestText);
    }
    trendByWorld.set(world, { ...trend, bytes: Bun.gzipSync(new TextEncoder().encode(newestText)).length });
  }

  // Both aggregates, each atomically
  const manifestWritten = await io.publicDirectory.writeFile(MANIFEST_FILE_NAME, encodeManifest(manifestWorlds));
  if (manifestWritten !== null) {
    return reportStop(io, manifestWritten);
  }
  const builtAt = encodeIsoTime(io.clock.readNowMilliseconds());
  const trendsWritten = await io.publicDirectory.writeFile(TRENDS_FILE_NAME, encodeTrends(builtAt, trendByWorld));
  if (trendsWritten !== null) {
    return reportStop(io, trendsWritten, `${MANIFEST_FILE_NAME} was written, and ${TRENDS_FILE_NAME} still holds the previous rebuild.`);
  }

  io.console.write(
    STREAM.out,
    `${MANIFEST_FILE_NAME}: ${formatInteger(manifestWorlds.length)} worlds, ${formatInteger(snapshotCount)} snapshots\n${TRENDS_FILE_NAME}: ${formatInteger(trendByWorld.size)} worlds\n`,
  );
  if (undatedCount > 0) {
    io.console.write(STREAM.out, `left out of ${TRENDS_FILE_NAME}: ${formatInteger(undatedCount)} snapshots with no startedAt, which have no place on a time axis\n`);
  }
  if (namesAlone.length > 0) {
    io.console.write(STREAM.out, `left out of ${MANIFEST_FILE_NAME}: ${formatInteger(namesAlone.length)} names files with no filter file:\n`);
    for (const filePath of namesAlone) {
      io.console.write(STREAM.out, `  ${filePath}\n`);
    }
  }
  return EXIT_CODE.done;
}

function reportStop(io: DataRebuildIo, failure: MargoStatToolError, written = "Nothing was written."): number {
  io.console.write(STREAM.error, `${failure.name}: ${failure.message}\n${written}\n`);
  return EXIT_CODE.failed;
}

if (import.meta.main) {
  process.exitCode = await runDataRebuild(process.argv.slice(2), {
    publicDirectory: initDiskPublicDirectory("public"),
    clock: initSystemClock(),
    console: {
      write: (stream, text) => {
        if (stream === STREAM.out) {
          process.stdout.write(text);
        } else {
          process.stderr.write(text);
        }
      },
    },
  });
}
